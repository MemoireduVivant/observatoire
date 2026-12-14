// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * RECONSTRUCTION des VMs portant `cd_ref_sp` — déploiement de la moitié DB de la story
 * `backlog-comptage-especes-rangs-supra`.
 *
 * ── Pourquoi un REFRESH ne suffit PAS ────────────────────────────────────────
 * `REFRESH MATERIALIZED VIEW` rejoue la définition **stockée** dans le catalogue Postgres,
 * pas le fichier `.sql` du dépôt. Les 6 VMs de base portent encore
 * `COALESCE(m.cd_ref_sp, tref.cd_nom)` — le repli qui baptise « espèce » tout genre ou
 * famille et produit le sur-comptage de +18,4 % (9 381 affichés pour ~7 921 réels).
 * Il faut donc DROP + CREATE.
 *
 * ── Pourquoi un ordre, et lequel ─────────────────────────────────────────────
 * 7 VMs d'agrégats LISENT les 6 VMs de base ; les scripts de création font un
 * `DROP MATERIALIZED VIEW IF EXISTS` **sans CASCADE**, qui échouerait donc. On drope
 * d'abord les dépendantes, on reconstruit les bases, puis on reconstruit les dépendantes.
 *
 * ⛔ **NE PAS exécuter tel quel sur une instance de PRODUCTION.** Ce script coupe les
 * routes qui lisent ces VMs pendant toute la durée du rebuild (plusieurs dizaines de
 * minutes sur une base réelle). En prod, suivre la bascule atomique du
 * `docs/runbooks/01-rollback-vm-geom-simplified.md` (CREATE `_new` + RENAME en transaction).
 * Ici la cible est une copie de DEV, où la coupure est sans conséquence.
 *
 * Usage : npx tsx scripts/rebuild_vms_cd_ref_sp.ts [--dry-run]
 */
import { Pool } from 'pg'
import fs from 'fs'
import path from 'path'

const envPath = path.join(__dirname, '..', '.env.local')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i === -1) continue
    const k = t.slice(0, i).trim()
    const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, '')
    if (k && !(k in process.env)) process.env[k] = v
  }
}
const S = process.env.DB_SCHEMA ?? 'web'
const DRY = process.argv.includes('--dry-run')
/**
 * Reprise ciblée sur l'étape 3. Les 6 VMs de base coûtent ~11 min à reconstruire ; quand
 * seule la phase des agrégats a échoué (méta-commande psql, dépendance manquante), les
 * refaire ne prouverait rien et coûterait le double. Les scripts d'agrégats sont
 * `DROP + CREATE`, donc re-jouables tels quels.
 */
const AGREGATS_SEULEMENT = process.argv.includes('--agregats-seulement')

const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: 1,
})

/**
 * ⚠️ **Le timeout se lève PAR SESSION, pas par option de pool.**
 *
 * Ce serveur impose `statement_timeout = 60000` au niveau du rôle ou de la base. Un
 * `statement_timeout: 0` passé à `new Pool()` ne l'a PAS écrasé, et le `CREATE` d'
 * `observatoire_commune` (2 M lignes, > 1 min) a été annulé à la 60ᵉ seconde. On lève donc
 * la borne sur la session elle-même, une fois le client acquis.
 *
 * ℹ️ L'échec était propre : chaque script est envoyé en UN seul `query()` multi-instructions,
 * donc Postgres l'enveloppe dans une transaction implicite et le `DROP` a été rollbacké avec
 * le `CREATE`. C'est aussi ce qui rend ce script re-jouable après interruption — ne pas
 * « optimiser » en découpant les scripts instruction par instruction, on perdrait l'atomicité.
 */
async function session() {
  const client = await pool.connect()
  await client.query('SET statement_timeout = 0')
  await client.query('SET idle_in_transaction_session_timeout = 0')
  // ⚠️ OPT-IN, défaut inchangé : `PG_NO_PARALLEL=1|true` désactive le parallélisme.
  // Sur une instance dont le conteneur Docker garde le /dev/shm par défaut
  // (64 Mo — cas de geonature-projets-postgres-1, mesuré le 2026-09-08), toute
  // requête parallèle échoue sur « could not resize shared memory segment ...
  // No space left on device » : un message qui accuse le disque alors que le
  // disque va bien.
  // ⛔ CORRECTION 2026-09-13 (revue adverse) — DEUX défauts fermés ici :
  //   1. `max_parallel_workers_per_gather` ne gouverne que les plans de REQUÊTE. La
  //      construction d'index d'un REFRESH/CREATE passe par `max_parallel_maintenance_workers`
  //      et alloue elle aussi des segments DSM dans /dev/shm : l'opérateur posait le flag,
  //      croyait le sujet clos, et retrouvait le MÊME message sur le CREATE INDEX.
  //   2. `=== '1'` seul rendait `PG_NO_PARALLEL=true` silencieusement inerte, alors que le
  //      dépôt accepte `1|true` partout ailleurs (BETA_*, SANDBOX_ADMIN_ENABLED).
  // ⚠️ La note d'origine affirmait que « node-pg ne lit PAS PGOPTIONS ». C'est FAUX
  // (`pg/lib/connection-parameters.js:9-20,83` : `val('options', config)` retombe sur
  // `process.env.PGOPTIONS` quand `config.options` est absent — ce qui est le cas de CE pool).
  // Le SET explicite reste néanmoins préférable : il est visible dans le script, et il survit
  // à un environnement qu'on ne contrôle pas.
  if (process.env.PG_NO_PARALLEL === '1' || process.env.PG_NO_PARALLEL === 'true') {
    await client.query('SET max_parallel_workers_per_gather = 0')
    await client.query('SET max_parallel_maintenance_workers = 0')
  }
  return client
}
let cx: Awaited<ReturnType<typeof session>>

/** Agrégats à écarter d'abord — ils bloquent le DROP des bases. */
const DEPENDANTES = [
  'home_commune_stats',
  'home_global_stats',
  'territoire_stats_summary',
  'observatoire_especes_catalogue',
  'observatoire_taxon_rangs',
  'observatoire_taxon_especes',
  // Supprimée par le lot comptage (D9) ; gardée ici parce qu'une instance qui n'a pas encore
  // joué `scripts/migrate_2026-09_comptage.ts` la porte encore, et qu'elle bloquerait le DROP.
  'observatoire_taxon_temporel',
  // ⛔ `observatoire_espece_temporel` et `observatoire_taxon_temporel_distinct` n'y figurent
  // PAS : elles se construisent depuis `gn_synthese`, ne dépendent d'aucune VM de base, et
  // les trois agrégats ci-dessus se construisent désormais PAR JOINTURE sur la première (lot
  // comptage, D1). Les supprimer ici les ferait disparaître sans qu'aucune étape ne les recrée.
]

/** Étape 2 — les 6 VMs de base, celles qui portent le `COALESCE` à retirer. */
const BASES = [
  'create_web_mv.sql',
  'create_web_mv_znieff.sql',
  'create_web_mv_ens.sql',
  'create_web_mv_protection.sql',
  'create_web_mv_epci.sql',
  'create_web_mv_mailles.sql',
]

/** Étape 3 — reconstruction des agrégats, dans l'ordre de leurs propres dépendances. */
const AGREGATS = [
  'create_web_mv_home_aggregates.sql',
  'create_web_mv_home_commune_stats.sql',
  'create_web_mv_especes_catalogue.sql',
  'create_web_mv_taxon_rangs.sql',
  'create_web_mv_taxon_especes.sql',
]

const horoDebut = Date.now()
const t = () => `${String(Math.floor((Date.now() - horoDebut) / 60000)).padStart(2, '0')}m${String(Math.floor(((Date.now() - horoDebut) / 1000) % 60)).padStart(2, '0')}s`
const log = (s: string) => console.log(`[${t()}] ${s}`)

async function comptes(titre: string) {
  log(`── ${titre} ──`)
  try {
    const a = await cx.query(`SELECT count(*) FILTER (WHERE cd_ref_sp IS NULL) nuls, count(*) tot FROM ${S}.observatoire_especes_catalogue`)
    log(`   catalogue : ${a.rows[0].tot} lignes, dont ${a.rows[0].nuls} à cd_ref_sp NULL (= non-espèces)`)
  } catch { log('   catalogue : absent') }
  try {
    const b = await cx.query(`SELECT area_type, total_esp FROM ${S}.home_global_stats ORDER BY 1`)
    log(`   home_global_stats : ${b.rows.map((r: { area_type: string; total_esp: number }) => `${r.area_type}=${r.total_esp}`).join(' · ')}`)
  } catch { log('   home_global_stats : absent') }
}

/**
 * Neutralise les MÉTA-COMMANDES `psql` — `node-pg` ne les connaît pas et rend
 * `syntax error at or near "\"`.
 *
 * ⚠️ **Ce pré-traitement est devenu SANS OBJET pour le catalogue** (story
 * `backlog-statuts-c2`) : `create_web_mv_especes_catalogue.sql` ne porte plus ni bloc
 * `\if/\else/\set/\endif` ni interpolation `:'region_cd_sig'`. La région de référence du
 * tenant a quitté le DDL en même temps que la sélection Liste Rouge — la VM ne remonte
 * plus que des lignes candidates, et `classifyStatuts` tranche à la lecture. Une VM ne
 * peut donc PLUS se retrouver figée sur une région différente de celle que sert
 * l'application, ce qui était le vrai danger de ce réglage-là.
 *
 * La fonction est conservée telle quelle : elle est générique (tout script portant une
 * méta-commande psql), et la retirer maintenant obligerait le prochain script à la
 * réécrire. Sur les fichiers actuels, elle sort au premier `return` (aucun `\` en début
 * de ligne) — no-op mesurable, pas de dette cachée.
 */
async function preparerSql(sql: string): Promise<string> {
  if (!/^\s*\\/m.test(sql)) return sql
  const r = await cx.query(`SELECT value FROM ${S}.admin_config WHERE key='region_ref'`).catch(() => ({ rows: [] as { value?: { cd_sig?: string[] } }[] }))
  const cdSig = r.rows[0]?.value?.cd_sig
  const valeur = Array.isArray(cdSig) && cdSig.length > 0 ? `{${cdSig.map((s) => s.toUpperCase()).join(',')}}` : '{}'
  log(`  ℹ region_cd_sig = '${valeur}'${valeur === '{}' ? ' (neutre — aucune LRR régionale priorisée)' : ''}`)
  return sql
    .replace(/^\s*\\(if|else|set|endif|echo)\b.*$/gm, '')
    .replace(/:'region_cd_sig'/g, `'${valeur}'`)
    .replace(/:region_cd_sig\b/g, `'${valeur}'`)
}

async function jouerScript(fichier: string) {
  const p = path.join(__dirname, fichier)
  const sql = await preparerSql(fs.readFileSync(p, 'utf8'))
  log(`▶ ${fichier}`)
  if (DRY) return
  const t0 = Date.now()
  await cx.query(sql)
  log(`  ✔ ${fichier} — ${Math.round((Date.now() - t0) / 1000)}s`)
}

async function main() {
  cx = await session()
  log(`Reconstruction des VMs cd_ref_sp — schéma=${S} · base=${process.env.DB_NAME}`)
  if (DRY) log('MODE --dry-run : aucune écriture.')

  await comptes('AVANT')

  if (AGREGATS_SEULEMENT) {
    log('')
    log('--agregats-seulement : étapes 1 et 2 sautées (VMs de base conservées en l\'état).')
  } else {
    log('')
    log('Étape 1/3 — retrait des agrégats dépendants (ils bloquent le DROP des bases)')
    for (const vm of DEPENDANTES) {
      log(`▶ DROP ${vm}`)
      if (!DRY) await cx.query(`DROP MATERIALIZED VIEW IF EXISTS ${S}.${vm} CASCADE`)
    }

    log('')
    log('Étape 2/3 — reconstruction des 6 VMs de base (retrait du COALESCE)')
    for (const f of BASES) await jouerScript(f)
  }

  log('')
  log('Étape 3/3 — reconstruction des agrégats')
  for (const f of AGREGATS) await jouerScript(f)

  log('')
  await comptes('APRÈS')

  // Contrôle final : plus aucune définition ne doit porter le COALESCE.
  const r = await cx.query(`SELECT matviewname FROM pg_matviews WHERE schemaname=$1 ORDER BY 1`, [S])
  const restantes: string[] = []
  for (const { matviewname } of r.rows) {
    const d = await cx.query(`SELECT pg_get_viewdef($1::regclass) v`, [`${S}.${matviewname}`])
    if (/COALESCE\(\s*m\.cd_ref_sp/i.test(d.rows[0].v)) restantes.push(matviewname)
  }
  log('')
  if (restantes.length === 0) log('✅ Aucune VM ne porte plus le COALESCE.')
  else log(`❌ VMs encore périmées : ${restantes.join(', ')}`)

  // ⚠️ **DERNIÈRE ÉTAPE, ET LA PLUS FACILE À OUBLIER — le cache du catalogue.**
  //
  // Pendant l'étape 1, `observatoire_especes_catalogue` est DROPPÉE. Toute requête à
  // `/api/especes/catalogue` pendant la fenêtre de rebuild prend donc le fallback live
  // (`CATALOGUE_FALLBACK_SQL`) qui, par conception, **ne sélectionne PAS `cd_ref_sp`** — et
  // `unstable_cache` mémorise ce payload dégradé pour 24 h.
  //
  // Le symptôme est SILENCIEUX et trompeur : la colonne étant absente (et non `null`), le
  // client applique le repli gracieux d'INV-004 et compte CHAQUE ligne comme une espèce.
  // Le KPI de `/especes` affiche alors le nombre de lignes du catalogue — 9 549 au lieu de
  // 7 919 sur une base réelle — pendant que `/territoires`, qui lit `home_global_stats`, affiche le
  // bon chiffre. Deux mondes qui se contredisent, sans une erreur nulle part. Constaté en
  // revue le 2026-08-03.
  log('')
  log('⚠️  À FAIRE MAINTENANT — invalider le cache serveur du catalogue :')
  log('    · dev    : supprimer `.next/cache` puis redémarrer, OU recharger la page en forçant (⇧⌘R)')
  log('    · prod   : POST /api/admin/revalidate-catalogue (authentifié admin)')
  log('    Sans ça, `/especes` comptera les LIGNES du catalogue et non les espèces, pendant 24 h.')

  cx.release()
  await pool.end()
}

main().catch((e) => { console.error('ÉCHEC:', e.message); process.exit(1) })
