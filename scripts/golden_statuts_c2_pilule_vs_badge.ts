// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GOLDEN `backlog-statuts-c2` — la pilule de la CARTE et le badge de la FICHE, sur données
 * réelles (AC3 + AC5).
 *
 * Ce que la story a supprimé : la règle « quel statut Liste Rouge afficher » vivait en TROIS
 * exemplaires — un `ORDER BY … v.code_statut LIMIT 1` dans la VM matérialisée
 * `observatoire_especes_catalogue`, un second dans le fallback live de la route catalogue, et
 * `classifyStatuts` côté fiche. Les deux SQL départageaient deux codes de même portée par ordre
 * ALPHABÉTIQUE, le TypeScript par GRAVITÉ UICN. Mesuré sur une base régionale réelle : 256 espèces
 * portent plusieurs codes de même priorité, **111 voyaient la pilule contredire le badge**,
 * toujours en minorant la menace.
 *
 * ⚠️ **Ce script ne teste PAS la parité de deux implémentations** — il n'en reste qu'une. Il
 * vérifie, contre la vraie base, que la suppression du second site a bien l'effet annoncé :
 *   1. les 5 espèces du tableau de la story rendent le même code des deux côtés ;
 *   2. AUCUN cd_ref du catalogue ne diverge (parité exhaustive, pas un échantillon) ;
 *   3. le chemin VM et le chemin fallback live rendent le même code pour chaque cd_ref (AC3) ;
 *   4. et il RE-MESURE le bug : combien de cd_ref l'ancien tri alphabétique aurait fait
 *      diverger. Ce nombre doit être > 0 sur une base où le bug a été mesuré, sinon le golden
 *      est tautologique (il passerait au vert sur une base où le bug ne pouvait de toute façon
 *      pas se produire).
 *
 * ⚠️ NON DESTRUCTIF : `SELECT` seuls, aucun DDL, aucun REFRESH. À lancer APRÈS la
 * reconstruction de la VM (`scripts/create_web_mv_especes_catalogue.sql`, ou
 * `npx tsx scripts/rebuild_vms_cd_ref_sp.ts --agregats-seulement`). Si la VM n'a pas encore été
 * rebâtie, le script le DIT et bascule sur le seul chemin live plutôt que de mentir.
 *
 * Multi-tenant : le schéma applicatif vient de `DB_SCHEMA`, rejouable sur une instance `mdv`.
 *
 *   npx tsx scripts/golden_statuts_c2_pilule_vs_badge.ts        # depuis la racine du projet
 *
 * ⚠️ N'utilise PAS `scripts/db.sh` (cf. spike_statuts_inventaire.ts) : parser .env maison.
 */
import { readFileSync } from 'node:fs'
import { Client } from 'pg'
import { classifyStatuts, lrCategorieFromBdcRows } from '../src/lib/especeStatuts'
import type { LigneLrCandidate } from '../src/lib/especeStatuts'
import type { EspeceStatutBdc } from '../src/types/fiche-espece'

function loadEnv(path: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    out[key] = val
  }
  return out
}

const env = loadEnv('.env.local')
const S = env.DB_SCHEMA || 'web'

/**
 * Les 5 espèces du tableau de la story, désignées par leur **nom scientifique** (`lb_nom`).
 * ⚠️ Aucun `cd_ref` n'est écrit en dur ici : un cd_ref deviné est une source d'erreur muette
 * (8 sur 30 faux lors du seed `taxon_facts`). On les résout, et on IMPRIME ce qu'on a résolu.
 */
const ESPECES_STORY: Array<{ nom: string; lbNom: string; ancienneP: string; badge: string }> = [
  { nom: 'Butor étoilé', lbNom: 'Botaurus stellaris', ancienneP: 'NA', badge: 'VU' },
  { nom: 'Fuligule milouin', lbNom: 'Aythya ferina', ancienneP: 'LC', badge: 'VU' },
  { nom: "Sarcelle d'hiver", lbNom: 'Anas crecca', ancienneP: 'LC', badge: 'VU' },
  { nom: 'Grande Aigrette', lbNom: 'Ardea alba', ancienneP: 'LC', badge: 'NT' },
  { nom: 'Puffin yelkouan', lbNom: 'Puffinus yelkouan', ancienneP: 'DD', badge: 'EN' },
]

/**
 * Fragment « lignes LR candidates » — MIROIR de `create_web_mv_especes_catalogue.sql` et de
 * `CATALOGUE_FALLBACK_SQL`. Corrélé à `c.cd_ref` ici (le catalogue est déjà la table de base).
 */
const LR_CANDIDATES = `(SELECT jsonb_agg(x)
       FROM (SELECT DISTINCT v.cd_type_statut, v.regroupement_type, v.cd_sig, v.code_statut, v.rq_statut, v.cd_doc
               FROM taxonomie.v_bdc_status v
              WHERE v.cd_ref = c.cd_ref
                AND (upper(v.cd_type_statut) LIKE 'LR%' OR v.regroupement_type ILIKE '%rouge%')) x)`

/**
 * Canonise un tableau jsonb de lignes candidates : éléments TRIÉS, `NULL` → `'[]'`. Rend la
 * comparaison VM ↔ live insensible à l'ordre d'agrégation (aucun des deux `jsonb_agg` n'en a
 * un de garanti), sans quoi le point ④ crie « VM périmée » sur des tableaux identiques.
 */
const CANON = (col: string) =>
  `COALESCE((SELECT jsonb_agg(e ORDER BY e::text) FROM jsonb_array_elements(${col}) e), '[]'::jsonb)`

/** Requête FICHE — reproduit `SELECT DISTINCT …` de /api/especes/[cd_ref]/identite. */
const SQL_FICHE = `SELECT DISTINCT
      COALESCE(cd_type_statut, '') AS cd_type_statut,
      COALESCE(code_statut,    '') AS code_statut,
      COALESCE(label_statut,   '') AS label_statut,
      cd_sig,
      COALESCE(lb_type_statut, '') AS lb_type_statut,
      regroupement_type
    FROM taxonomie.v_bdc_status
   WHERE cd_ref = $1`

/** Ancienne règle SQL (tri alphabétique) — reconstituée UNIQUEMENT pour re-mesurer le bug. */
function ancienneRegle(lignes: LigneLrCandidate[], regionRef: string[]): string | null {
  const portee = (l: LigneLrCandidate): number => {
    const t = (l.cd_type_statut ?? '').toUpperCase()
    if (t === 'LRN') return 0
    if (t.startsWith('LRR') && regionRef.includes((l.cd_sig ?? '').toUpperCase())) return 1
    if (t.startsWith('LRR')) return 2
    return 3
  }
  const candidats = lignes
    .filter((l) => (l.cd_type_statut ?? '').toUpperCase().startsWith('LR'))
    .filter((l) => (l.code_statut ?? '') !== '')
    .sort((a, b) => portee(a) - portee(b) || (a.code_statut ?? '').localeCompare(b.code_statut ?? ''))
  return candidats[0]?.code_statut ?? null
}

let echecs = 0
/** Le golden a-t-il tourné sur une base où le bug ne POUVAIT PAS se produire ? (cf. ③) */
let nonProbant = false
const ko = (msg: string) => { echecs++; console.log(`  ❌ ${msg}`) }
const ok = (msg: string) => console.log(`  ✅ ${msg}`)

async function main() {
  const cx = new Client({
    host: env.DB_HOST, port: Number(env.DB_PORT || 5432), database: env.DB_NAME,
    user: env.DB_USER, password: env.DB_PASSWORD,
  })
  await cx.connect()
  console.log(`GOLDEN backlog-statuts-c2 — schéma=${S} · base=${env.DB_NAME}\n`)

  // ── Région de référence du tenant, résolue EXACTEMENT comme l'application ────────────
  const rRegion = await cx
    .query(`SELECT value FROM ${S}.admin_config WHERE key='region_ref'`)
    .catch(() => ({ rows: [] as Array<{ value?: { cd_sig?: string[] } }> }))
  const regionRef = (rRegion.rows[0]?.value?.cd_sig ?? []).map((c: string) => c.toUpperCase())
  console.log(`Région de référence : ${regionRef.length ? regionRef.join(', ') : '(neutre — aucune LRR priorisée)'}\n`)

  // ── La VM porte-t-elle déjà `lr_statuts` ? (le dire, jamais le supposer) ─────────────
  // ⚠️ `information_schema.columns` NE LISTE PAS les vues MATÉRIALISÉES (limitation
  // PostgreSQL, elles ne sont pas dans le standard SQL). Une détection écrite là-dessus
  // répond « colonne absente » même quand elle est là — et ce golden aurait alors sauté
  // sans bruit le seul chemin qu'il est censé prouver, en affichant « ✅ GOLDEN VERT ».
  // Exactement la faute que la story corrige, reproduite dans son propre outil de preuve.
  // ⚠️ AUCUN `.catch()` ici, et c'est délibéré (attrapé en revue C2). Un catch avalait
  // droits insuffisants, schéma inexistant et coupure de tunnel en `vmPrete = false` : le
  // chemin VM et le point ④ étaient SAUTÉS, puis le script imprimait « ✅ GOLDEN VERT ».
  // Le commentaire ci-dessus explique longuement pourquoi `information_schema` mentirait —
  // et le catch d'à côté rejouait le même mensonge par une autre porte. Une erreur ici est
  // une PANNE D'OUTIL, pas une VM absente : elle doit remonter et tuer le script.
  const rCol = await cx.query(
    `SELECT 1 FROM pg_attribute a
       JOIN pg_class c     ON c.oid = a.attrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1 AND c.relname = 'observatoire_especes_catalogue'
        AND a.attname = 'lr_statuts' AND a.attnum > 0 AND NOT a.attisdropped`,
    [S]
  )
  const vmPrete = (rCol.rowCount ?? 0) > 0
  console.log(vmPrete
    ? '① VM `observatoire_especes_catalogue.lr_statuts` : PRÉSENTE (chemin nominal testé).'
    : '⚠️ ① VM sans colonne `lr_statuts` — elle n\'a pas été rebâtie. Le chemin VM n\'est PAS testé ;\n' +
      '   seul le chemin live l\'est. Relancer APRÈS create_web_mv_especes_catalogue.sql.')
  console.log('')

  // ── ② Les 5 espèces de la story ─────────────────────────────────────────────────────
  console.log('② Les 5 espèces du tableau de la story (AC5)')
  for (const e of ESPECES_STORY) {
    const rId = await cx.query<{ cd_ref: number; nom_vern: string | null }>(
      // ⚠️ `ORDER BY t.cd_ref` : sans lui, `LIMIT 1` rend un taxon ARBITRAIRE et non
      // reproductible sur un `lb_nom` homonyme inter-règne — l'en-tête promet pourtant de ne
      // jamais deviner un cd_ref. Le point ② pouvait passer au vert sur un autre taxon que
      // celui du tableau de la story, d'une exécution à l'autre. (Relevé en revue C2.)
      `SELECT t.cd_ref, t.nom_vern FROM taxonomie.taxref t
        WHERE t.lb_nom = $1 AND t.cd_nom = t.cd_ref ORDER BY t.cd_ref LIMIT 1`,
      [e.lbNom]
    )
    if (rId.rowCount === 0) { ko(`${e.nom} (${e.lbNom}) : taxon INTROUVABLE dans TaxRef`); continue }
    const { cd_ref, nom_vern } = rId.rows[0]

    const fiche = await cx.query<EspeceStatutBdc>(SQL_FICHE, [cd_ref])
    const badge = classifyStatuts(fiche.rows, regionRef).lr?.code ?? null

    const rCand = await cx.query<{ lr: LigneLrCandidate[] | null }>(
      `SELECT ${LR_CANDIDATES} AS lr FROM (SELECT $1::int AS cd_ref) c`, [cd_ref]
    )
    const lignes = rCand.rows[0]?.lr ?? []
    const pilule = lrCategorieFromBdcRows(lignes, regionRef)
    const ancien = ancienneRegle(lignes, regionRef)

    const detail = `cd_ref=${cd_ref} « ${nom_vern ?? e.lbNom} » · ${lignes.length} lignes LR`
    if (pilule !== badge) ko(`${e.nom} : pilule=${pilule} ≠ badge=${badge} — ${detail}`)
    else ok(`${e.nom} : ${pilule} des deux côtés (ancien tri : ${ancien}) — ${detail}`)
  }
  console.log('')

  // ── ③ Parité EXHAUSTIVE sur tout le catalogue ───────────────────────────────────────
  console.log('③ Parité pilule ↔ badge sur TOUT le catalogue (AC3 + AC5)')
  const source = vmPrete
    ? `SELECT cd_ref, lr_statuts AS lr FROM ${S}.observatoire_especes_catalogue`
    : `SELECT c.cd_ref, ${LR_CANDIDATES} AS lr
         FROM (SELECT DISTINCT cd_ref FROM ${S}.observatoire_commune) c`
  const rTout = await cx.query<{ cd_ref: number; lr: LigneLrCandidate[] | null }>(source)
  console.log(`   ${rTout.rowCount} cd_ref examinés (source : ${vmPrete ? 'VM' : 'live'}).`)

  // ⚠️ Le côté FICHE est chargé en UNE requête, pas une par cd_ref : sur un lien tunnelé
  // (~60 ms de RTT), 9 500 allers-retours coûtent ~10 minutes et personne ne relance un
  // golden qui prend 10 minutes — il meurt de sa lenteur avant de mourir de son inutilité.
  const rFiches = await cx.query<EspeceStatutBdc & { cd_ref: number }>(
    `SELECT DISTINCT v.cd_ref,
            COALESCE(v.cd_type_statut, '') AS cd_type_statut,
            COALESCE(v.code_statut,    '') AS code_statut,
            COALESCE(v.label_statut,   '') AS label_statut,
            v.cd_sig,
            COALESCE(v.lb_type_statut, '') AS lb_type_statut,
            v.regroupement_type
       FROM taxonomie.v_bdc_status v
       JOIN (${vmPrete
              ? `SELECT cd_ref FROM ${S}.observatoire_especes_catalogue`
              : `SELECT DISTINCT cd_ref FROM ${S}.observatoire_commune`}) c ON c.cd_ref = v.cd_ref`
  )
  const parCdRef = new Map<number, EspeceStatutBdc[]>()
  for (const r of rFiches.rows) {
    const l = parCdRef.get(r.cd_ref); if (l) l.push(r); else parCdRef.set(r.cd_ref, [r])
  }
  console.log(`   ${rFiches.rowCount} lignes de statut chargées pour le côté FICHE.`)

  let divergences = 0
  let auraitDiverge = 0
  const exemples: string[] = []
  for (const { cd_ref, lr } of rTout.rows) {
    const lignes = lr ?? []
    const pilule = lrCategorieFromBdcRows(lignes, regionRef)
    const badge = classifyStatuts(parCdRef.get(cd_ref) ?? [], regionRef).lr?.code ?? null
    if (pilule !== badge) {
      divergences++
      if (exemples.length < 10) exemples.push(`cd_ref=${cd_ref} pilule=${pilule} badge=${badge}`)
    }
    if (ancienneRegle(lignes, regionRef) !== badge) auraitDiverge++
  }

  if (divergences === 0) ok(`0 divergence sur ${rTout.rowCount} cd_ref.`)
  else ko(`${divergences} divergences :\n     ${exemples.join('\n     ')}`)

  // Contrôle ANTI-TAUTOLOGIE : sur une base où le bug ne pouvait pas se produire, « 0
  // divergence » ne prouve rien. On exige que l'ancienne règle, elle, ait divergé.
  // ⚠️ Non probant ≠ échec — mais ne DOIT PAS se lire « VERT » non plus. Le verdict final
  // porte la mention (cf. `nonProbant` ci-dessous) : un tenant flore peut légitimement
  // n'avoir aucune espèce à deux codes de même portée, alors qu'un « ✅ GOLDEN VERT » sec
  // sur une base où le bug ne POUVAIT PAS se produire est exactement l'auto-certification
  // que ce script existe pour refuser (attrapé en revue C2).
  if (auraitDiverge === 0) {
    nonProbant = true
    console.log(
      `  ⚠️ L'ancienne règle SQL n'aurait divergé sur AUCUN cd_ref de cette base : le point ③\n` +
      `     est VRAI mais NON PROBANT ici (aucune espèce ne porte deux codes de même portée).\n` +
      `     Rejouer sur une base où des divergences ont été mesurées (111 sur une base régionale réelle).`
    )
  } else {
    ok(`l'ancien tri alphabétique aurait fait diverger ${auraitDiverge} cd_ref — le golden mord.`)
  }

  // ── ④ VM ≡ live, cd_ref par cd_ref (AC3) ────────────────────────────────────────────
  if (vmPrete) {
    console.log('\n④ Chemin VM ≡ chemin live (AC3)')
    // ⚠️ Comparaison sur les jsonb CANONISÉS (éléments triés), jamais sur le tableau brut :
    // aucun des deux `jsonb_agg` n'a d'ordre garanti (la VM fige l'ordre du plan au REFRESH,
    // le live le recalcule), et `IS DISTINCT FROM` sur du jsonb est sensible à l'ordre des
    // éléments d'un tableau. Sans canonisation, ce point ④ signale des écarts FANTÔMES avec
    // le pire message possible — « VM périmée ? relancer le REFRESH » — alors qu'un REFRESH
    // les reproduit à l'identique. L'ordre n'a par ailleurs aucune incidence sur la pilule :
    // `classifyStatuts` prend un max, pas un premier. (Attrapé en revue C2.)
    const rEcart = await cx.query<{ n: string }>(
      `WITH live AS (SELECT c.cd_ref, ${LR_CANDIDATES} AS lr
                       FROM (SELECT DISTINCT cd_ref FROM ${S}.observatoire_commune) c)
       SELECT count(*) AS n
         FROM ${S}.observatoire_especes_catalogue v
         FULL JOIN live ON live.cd_ref = v.cd_ref
        WHERE ${CANON('v.lr_statuts')} IS DISTINCT FROM ${CANON('live.lr')}`
    )
    const n = Number(rEcart.rows[0].n)
    if (n === 0) ok('lignes candidates identiques VM ↔ live pour tous les cd_ref.')
    else ko(`${n} cd_ref dont les lignes candidates diffèrent entre la VM et le live ` +
            `(VM périmée ? relancer le REFRESH).`)
  } else {
    console.log('\n④ Chemin VM ≡ chemin live : SAUTÉ (VM sans `lr_statuts`).')
  }

  await cx.end()
  // ⚠️ « VERT » seul est interdit dès que le run n'a rien pu prouver : c'est l'auto-
  // certification que ce script existe pour refuser. Le sort reste 0 (un tenant flore sans
  // espèce à double code n'est pas en faute), mais le verdict le DIT.
  const verdict = echecs > 0
    ? `❌ GOLDEN ROUGE — ${echecs} échec(s)`
    : nonProbant
      ? '🟡 GOLDEN VERT mais NON PROBANT sur cette base (③ n\'a rien pu démontrer) : rejouer sur une base qui porte plusieurs codes de même portée'
      : vmPrete
        ? '✅ GOLDEN VERT'
        : '🟡 GOLDEN VERT — chemin VM NON TESTÉ (colonne `lr_statuts` absente, VM à rebâtir)'
  console.log(`\n${verdict}`)
  process.exit(echecs === 0 ? 0 : 1)
}

main().catch((e) => { console.error(e); process.exit(1) })
