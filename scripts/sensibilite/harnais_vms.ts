// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Harnais des VMs sur la fixture F-diff (story `backlog-sensibilite-4`).
 *
 *   npx tsx scripts/sensibilite/harnais_vms.ts
 *
 * Mêmes options, même base, même verrou et même garde-fou que `harnais_fixture.ts` (`--connexion`,
 * `--base`, `--env`). Il joue la fixture et la couche, puis :
 *   1. AC0, rouge d'abord : les VMs d'avant la couche (scripts du commit `COMMIT_VMS_SOURCE`, lus par
 *      `git show`, construites depuis la source) contre les valeurs écrites à la main
 *      (`fixture/attendus.json`, entrée `vms`). Elles DOIVENT différer : sinon F-diff n'a pas de cas
 *      sensible et rien de ce qui suit ne prouve quoi que ce soit.
 *   2. la bascule de `scripts/refresh_all_web_mv.sql`, jouée par `psql` comme sur une instance, et
 *      ses refus (voir la fin du fichier) ;
 *   3. le contrat zonage (story `backlog-territoires-1`) : les VMs basculées contre le zonage publié
 *      (AC3 c), puis `construire_couche.sql` joué par `psql`, refusé quand un type du registre
 *      n'est pas publié par la couche, accepté sinon (AC6) ;
 *   4. la VM générique (story `backlog-territoires-4`, `scripts/zonage/verificationsVmGenerique.ts`) :
 *      types construits, satellites, variante de contrôle par EPCI et PNR, refus de génération.
 *
 * `psql` est lancé avec le mot de passe en variable d'environnement (`PGPASSWORD`), jamais en
 * argument. Les schémas de la fixture sont supprimés dans `finally`, comme dans `harnais_fixture.ts`.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'
import {
  connecterHarnais,
  construireCouche,
  jouerCouche,
  jouerFichier,
  nettoyer,
  parametresHarnais,
  verifierTerrainVierge,
  type ParametresHarnais,
} from './harnais_fixture'
import { jouerPsql, type SortiePsql } from './psql'
import { comparerVm, formaterEcartVm, vmsDeLOracle, type EcartVm, type LectureVm, type OracleVms } from './comparaisonVms'
import { ENSEMBLE_BASCULE, VMS_BASCULEES } from '../vms/bascule'
import { codeConservation, evaluerConservation, mesurerConservation } from '../concordance/conservation'
import { verifierVmsContreZonage } from '../zonage/verificationsZonage'
import { verifierHomeEmprise } from '../zonage/verificationsEmprise'
import { verifierVmGenerique } from '../zonage/verificationsVmGenerique'

const RACINE = path.resolve(__dirname, '..', '..')

/** Commit des VMs construites depuis la source, juste avant la story 4 (`baseline_commit`). */
export const COMMIT_VMS_SOURCE = '30fbb217'

/** Le lanceur `psql` vit dans `./psql.ts` ; ré-exporté ici pour ses lecteurs (`harnais_routes.ts`). */
export { jouerPsql, type SortiePsql }

function scriptAuCommit(script: string): string | null {
  const r = spawnSync('git', ['show', `${COMMIT_VMS_SOURCE}:scripts/${script}`], { cwd: RACINE, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  // Un script né après ce commit (la VM générique, story backlog-territoires-4) n'a pas de version
  // construite depuis la source, donc pas d'oracle d'avant : il est sauté, et le harnais le dit.
  if (r.status !== 0 && /does not exist|exists on disk, but not in/.test(r.stderr)) return null
  if (r.status !== 0) throw new Error(`git show ${COMMIT_VMS_SOURCE}:scripts/${script} : ${r.stderr}`)
  return r.stdout
}

export function lireOracle(): OracleVms {
  return JSON.parse(readFileSync(path.join(__dirname, 'fixture', 'attendus.json'), 'utf8')).vms
}

export async function lireVm(client: Client, vm: string, colonnes: string[]): Promise<LectureVm> {
  const rel = `web.${vm}`
  const existe = (await client.query('SELECT to_regclass($1) IS NOT NULL AS e', [rel])).rows[0].e as boolean
  if (!existe) return { existe, colonnes: [], lignes: [] }
  const presentes = (
    await client.query(
      'SELECT attname FROM pg_attribute WHERE attrelid = to_regclass($1) AND attnum > 0 AND NOT attisdropped',
      [rel],
    )
  ).rows.map((r) => r.attname as string)
  const lues = colonnes.filter((c) => presentes.includes(c))
  if (lues.length === 0) return { existe, colonnes: presentes, lignes: [] }
  const lignes = (await client.query(`SELECT ${lues.map((c) => `${c}::text AS ${c}`).join(', ')} FROM ${rel}`)).rows
  return { existe, colonnes: presentes, lignes }
}

/** Toutes les VMs de l'oracle contre leurs lignes en base. */
export async function comparerAuxAttendus(client: Client, oracle: OracleVms): Promise<EcartVm[]> {
  const ecarts: EcartVm[] = []
  for (const [vm, o] of vmsDeLOracle(oracle)) ecarts.push(...comparerVm(vm, o, await lireVm(client, vm, o.colonnes)))
  return ecarts
}

/** AC0 : construit les VMs d'avant la couche, depuis la source, et les compare à l'oracle. */
async function rougeDAbord(client: Client, p: ParametresHarnais, oracle: OracleVms, etape: (ok: boolean, t: string) => void): Promise<boolean> {
  for (const e of ENSEMBLE_BASCULE) {
    const sql = scriptAuCommit(e.script)
    if (sql === null) {
      console.log(`  · AC0 ${e.script} absent au commit ${COMMIT_VMS_SOURCE} : sauté (VM sans version d'avant la couche)`)
      continue
    }
    const r = jouerPsql(p, sql)
    if (r.code !== 0) {
      etape(false, `AC0 ${e.script} au commit ${COMMIT_VMS_SOURCE} : échec\n${r.sortie}`)
      return false
    }
  }
  const ecarts = await comparerAuxAttendus(client, oracle)
  const parVm = new Map<string, number>()
  for (const e of ecarts) parVm.set(e.vm, (parVm.get(e.vm) ?? 0) + 1)
  for (const e of ecarts.filter((x) => x.quoi !== 'colonne_absente').slice(0, 12)) console.log(`  · ${formaterEcartVm(e)}`)
  const resume = [...parVm].map(([vm, n]) => `${vm} ${n}`).join(', ')
  const lignes = ecarts.filter((e) => e.quoi === 'ligne_manquante' || e.quoi === 'ligne_en_trop').length
  etape(
    lignes > 0,
    `AC0 rouge d'abord : VMs construites depuis la source (commit ${COMMIT_VMS_SOURCE}), ${lignes} ligne(s) en écart avec l'oracle, ${ecarts.length} écart(s) au total (${resume})`,
  )
  return lignes > 0
}

/**
 * AC4 par le chemin du provisioning (runbook 11, `scripts/import-gbif/vues.sh`) : les scripts de
 * création du dépôt, joués tels quels, sur la couche. Chaque VM contre ses valeurs écrites à la main.
 */
// ── La bascule de refresh_all_web_mv.sql (T3) ─────────────────────────────────────────────

const FICHIER_REFRESH = path.join(RACINE, 'scripts', 'refresh_all_web_mv.sql')
/** Sources déclarées `niveau_calcule` dont F-diff porte des observations en `defaut` (CAS-26, CAS-27). */
const SOURCES_EN_DEFAUT = '16'
const MARQUEUR_RENOMMAGE = '-- bascule:generation-avant-renommage'

export interface Passage {
  code: number
  sortie: string
  verdict: string | null
  controles: Record<string, { etat?: string; detail?: string } & Record<string, unknown>>
}

/** Empreinte des VMs servies (lignes, et VMs présentes hors `_new`) : une bascule refusée la laisse intacte. */
export async function empreinteVms(client: Client): Promise<string> {
  const parties: string[] = []
  const servies = (
    await client.query(`SELECT matviewname AS m FROM pg_matviews WHERE schemaname = 'web' AND matviewname NOT LIKE '%\\_new' ORDER BY 1`)
  ).rows.map((r) => r.m as string)
  parties.push(servies.join(','))
  for (const v of servies) {
    parties.push((await client.query(`SELECT md5(coalesce(string_agg(t::text, E'\\n' ORDER BY t::text), '')) AS h FROM web.${v} t`)).rows[0].h)
  }
  return parties.join('|')
}

/** Joue la bascule par psql, texte du fichier éventuellement modifié, et lit sa ligne de journal. */
async function jouerBascule(
  client: Client,
  p: ParametresHarnais,
  options: { accepter?: string; modifier?: (sql: string) => string } = {},
): Promise<Passage> {
  const avant = (await client.query(`SELECT coalesce(max(id), 0) AS m FROM web.journal_bascule_vms`).catch(() => ({ rows: [{ m: 0 }] }))).rows[0].m
  let sql = readFileSync(FICHIER_REFRESH, 'utf8')
  if (options.modifier) sql = options.modifier(sql)
  const r = jouerPsql(p, sql, options.accepter ? { accepter_defaut_sources: options.accepter } : {})
  const j = (
    await client.query(`SELECT verdict, controles FROM web.journal_bascule_vms WHERE id > $1 ORDER BY id DESC LIMIT 1`, [avant])
  ).rows[0]
  return { code: r.code, sortie: r.sortie, verdict: j?.verdict ?? null, controles: j?.controles ?? {} }
}

function echecs(passage: Passage): string {
  return Object.entries(passage.controles)
    .filter(([, c]) => c?.etat === 'echec')
    .map(([k, c]) => `${k}${c.detail ? ` (${c.detail})` : ''}`)
    .join(' ; ')
}

/** Remplace la première occurrence de `motif` qui suit `repere` dans le texte. */
function remplacerApres(sql: string, repere: string, motif: string, par: string): string {
  const i = sql.indexOf(repere)
  if (i < 0) throw new Error(`repère introuvable : ${repere}`)
  const j = sql.indexOf(motif, i)
  if (j < 0) throw new Error(`motif introuvable après ${repere} : ${motif}`)
  return sql.slice(0, j) + par + sql.slice(j + motif.length)
}

/** Les preuves de la bascule : refus, passage, première bascule, AC1, AC1b, et trois refus. */
async function bascule(client: Client, p: ParametresHarnais, oracle: OracleVms, etape: (ok: boolean, t: string) => void): Promise<void> {
  // A6 : sans l'option, les observations en `defaut` de F-diff refusent la bascule.
  let avant = await empreinteVms(client)
  let r = await jouerBascule(client, p)
  etape(
    r.code !== 0 && r.verdict === 'refusee' && r.controles.defaut?.etat === 'echec' && (await empreinteVms(client)) === avant,
    `A6 bascule refusée sur defaut sans option (${echecs(r) || r.sortie.trim().split('\n').pop()}), VMs servies intactes`,
  )

  // AC3 en négatif : une zone qu'aucune observation non servie au précis ne touche (l'ENS de CAS-29)
  // perd sa ligne dans la `_new`. La première bascule le voit et refuse.
  r = await jouerBascule(client, p, {
    accepter: SOURCES_EN_DEFAUT,
    modifier: (sql) =>
      remplacerApres(sql, 'CREATE MATERIALIZED VIEW web.observatoire_ens_new AS', "z.zone_type_code = 'ENS'", "z.zone_type_code = 'ENS' AND z.id_synthese <> 31"),
  })
  const horsEns = (r.controles.premiere_bascule as Record<string, { exemples?: string[] }> | undefined)?.observatoire_ens?.exemples ?? []
  etape(
    r.code !== 0 && r.controles.premiere_bascule?.etat === 'echec' && horsEns.includes('ENS:J-ENS-1') && (await empreinteVms(client)) === avant,
    `AC3 bascule refusée, une zone non touchée a changé (${horsEns.join(', ')}) ; VMs servies intactes`,
  )

  // Passage accepté, et première bascule vers la couche : AC2 et AC3 jouées contre les VMs d'avant.
  r = await jouerBascule(client, p, { accepter: SOURCES_EN_DEFAUT })
  const inconclusifs = Object.entries(r.controles).filter(([, c]) => c?.etat === 'inconclusive').map(([k]) => k)
  etape(
    r.code === 0 && (r.verdict === 'ok' || (r.verdict === 'inconclusive' && inconclusifs.every((k) => k === 'droits'))),
    `AC5 bascule jouée avec -v accepter_defaut_sources=${SOURCES_EN_DEFAUT} : verdict ${r.verdict}` +
      (inconclusifs.length ? ` (inconclusive : ${inconclusifs.map((k) => `${k}, ${r.controles[k].detail}`).join(' ; ')})` : '') +
      (r.code !== 0 ? `\n${r.sortie}` : ''),
  )
  const premiere = r.controles.premiere_bascule as Record<string, unknown> & { etat?: string }
  etape(
    premiere?.etat === 'ok',
    `AC2/AC3 première bascule : toute zone qui diffère est touchée par une observation non servie au précis (${JSON.stringify(
      Object.fromEntries(Object.entries(premiere ?? {}).filter(([k]) => k.startsWith('observatoire')).map(([k, v]) => [k, (v as { zones_differentes?: number }).zones_differentes])),
    )} zones différentes)`,
  )
  etape(r.controles.dependances?.etat === 'ok', `AC1 dépendances : aucune VM ne lit gn_synthese, ref_nomenclatures, sensi ni diffusion.unite_zone`)
  for (const k of ['structure_zonales', 'reconciliation_par_type', 'observations', 'sentinelles', 'defaut', 'generation_au_debut', 'generation_avant_renommage', 'renommage']) {
    etape(r.controles[k]?.etat === 'ok', `AC5 contrôle ${k} : ${r.controles[k]?.etat}`)
  }
  const ecarts = await comparerAuxAttendus(client, oracle)
  for (const e of ecarts.slice(0, 20)) console.log(`  ✗ ${formaterEcartVm(e)}`)
  etape(ecarts.length === 0, `AC4 VMs basculées contre l'oracle : ${vmsDeLOracle(oracle).length} VMs, ${ecarts.length} écart(s)`)

  // AC1b : la couche se reconstruit sous les VMs, qui restent lisibles.
  avant = await empreinteVms(client)
  let reconstruite = true
  try {
    await construireCouche(client, 'fixture-vms-2')
  } catch (e) {
    reconstruite = false
    console.log(`  ✗ ${(e as Error).message}`)
  }
  etape(reconstruite && (await empreinteVms(client)) === avant, 'AC1b couche reconstruite sous les VMs, VMs lisibles et inchangées')

  // A5 : la couche change entre le début et le renommage.
  avant = await empreinteVms(client)
  r = await jouerBascule(client, p, {
    accepter: SOURCES_EN_DEFAUT,
    modifier: (sql) => sql.replace(MARQUEUR_RENOMMAGE, `UPDATE sensi.obs_publique SET generation = 'fixture-intrus';\n${MARQUEUR_RENOMMAGE}`),
  })
  await client.query(`UPDATE sensi.obs_publique SET generation = 'fixture-vms-2'`)
  etape(
    r.code !== 0 && r.controles.generation_avant_renommage?.etat === 'echec' && (await empreinteVms(client)) === avant,
    `A5 bascule refusée, génération changée avant le renommage (${echecs(r)}), VMs servies intactes`,
  )

  // VM sabotée : une ligne qui vient du grain departement (et d'un type de zone étranger).
  r = await jouerBascule(client, p, {
    accepter: SOURCES_EN_DEFAUT,
    modifier: (sql) =>
      remplacerApres(
        remplacerApres(sql, 'CREATE MATERIALIZED VIEW web.observatoire_commune_new AS', "z.zone_type_code = 'COM'", "z.zone_type_code IN ('COM', 'DEP')"),
        'CREATE MATERIALIZED VIEW web.observatoire_commune_new AS',
        "AND z.sensi_grain <> 'departement'",
        '',
      ),
  })
  etape(
    r.code !== 0 && r.controles.reconciliation_par_type?.etat === 'echec' && (await empreinteVms(client)) === avant,
    `AC5 bascule refusée, VM sabotée (grain departement compté) : ${echecs(r)} ; VMs servies intactes`,
  )

  // VM sabotée : un doublon de grain, index unique retiré pour que la construction passe.
  r = await jouerBascule(client, p, {
    accepter: SOURCES_EN_DEFAUT,
    modifier: (sql) =>
      remplacerApres(
        remplacerApres(sql, 'CREATE MATERIALIZED VIEW web.observatoire_epci_new AS', 'GROUP BY\n', 'GROUP BY\n    z.appartenance,\n'),
        'CREATE MATERIALIZED VIEW web.observatoire_epci_new AS',
        'CREATE UNIQUE INDEX idx_epci_pk_new',
        'CREATE INDEX idx_epci_pk_new',
      ),
  })
  etape(
    r.code !== 0 && (r.controles.structure_zonales as { etat?: string })?.etat === 'echec' && (await empreinteVms(client)) === avant,
    `AC5 bascule refusée, VM sabotée (doublon de grain) : ${echecs(r)} ; VMs servies intactes`,
  )

  // Une bascule de nuit, la couche inchangée : verdict, et pas de première bascule.
  r = await jouerBascule(client, p, { accepter: SOURCES_EN_DEFAUT })
  etape(
    r.code === 0 && r.controles.premiere_bascule?.etat === 'sans_objet' && (await comparerAuxAttendus(client, oracle)).length === 0,
    `bascule suivante : verdict ${r.verdict}, première bascule sans objet, VMs toujours égales à l'oracle`,
  )
  const lignes = (await client.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE verdict IS NULL)::int AS ouvertes FROM web.journal_bascule_vms`)).rows[0]
  etape(lignes.n === 7 && lignes.ouvertes === 0, `journal : une ligne par passage (${lignes.n}), aucune laissée ouverte`)
}

/**
 * AC6 sur F-diff : la conservation de la couche, mesurée par le même code que
 * `npm run concordance:conservation`, verte sur la couche saine, rouge sur une couche abîmée
 * (une observation publiée retirée), puis la couche reconstruite.
 */
async function conservation(client: Client, etape: (ok: boolean, t: string) => void): Promise<void> {
  const lire = async (sql: string) => (await client.query(sql)).rows
  let controles = evaluerConservation(await mesurerConservation(lire))
  for (const c of controles) console.log(`  ${c.vert ? '·' : '✗'} ${c.id} : ${c.detail}`)
  etape(codeConservation(controles) === 0, `AC6 conservation de la couche sur F-diff : ${controles.filter((c) => c.vert).length}/${controles.length} contrôles verts`)

  await client.query('DELETE FROM sensi.obs_publique WHERE id_synthese = 1')
  controles = evaluerConservation(await mesurerConservation(lire))
  const rouges = controles.filter((c) => !c.vert).map((c) => c.id)
  etape(
    codeConservation(controles) === 1 && rouges.includes('diffusees = source − non diffusées') && rouges.includes('liens exacts publiés = liens exacts calculés'),
    `AC6 conservation, couche abîmée (observation 1 retirée de la table publiée) : rouge sur ${rouges.join(' ; ')}`,
  )
  await construireCouche(client, 'fixture-vms-3')
}

const FICHIER_CONSTRUIRE = path.join(RACINE, 'scripts', 'sensibilite', 'construire_couche.sql')

/** Ce que la publication doit laisser intact quand elle échoue (AC6 a). */
async function etatServi(client: Client): Promise<string> {
  const r = (await client.query(`SELECT
      (SELECT string_agg(DISTINCT generation, ',') FROM diffusion.obs_diffusion) AS couche,
      (SELECT generation || ' ' || calcule_le FROM diffusion.resume_couche ORDER BY calcule_le DESC LIMIT 1) AS resume,
      (SELECT md5(string_agg(t::text, E'\\n' ORDER BY t::text)) FROM diffusion.zonage_type t) AS types,
      (SELECT md5(string_agg(z.id_zone || ' ' || z.code_source || ' ' || z.code || ' ' || z.generation, E'\\n' ORDER BY z.id_zone))
         FROM diffusion.zonage_zone z) AS zones`)).rows[0]
  return JSON.stringify(r)
}

/**
 * AC6 de la story `backlog-territoires-1` : `construire_couche.sql`, joué par `psql` comme sur une
 * instance, construit la couche et publie le zonage dans une seule transaction. (a) Un type du
 * registre que la couche ne publie pas fait tout échouer, en le nommant, et rien de servi ne bouge.
 * (b) Le registre réparé, la passe réussit et les trois tables portent une seule génération.
 */
async function publicationTransactionnelle(client: Client, p: ParametresHarnais, etape: (ok: boolean, t: string) => void): Promise<void> {
  const date = String((await client.query('SELECT date_reference::text AS d FROM fixture.parametres')).rows[0].d)
  const lanceur = readFileSync(FICHIER_CONSTRUIRE, 'utf8')
  await client.query(`INSERT INTO zonage.type (id_type, code_source, libelle, libelle_singulier, famille, provenance)
    VALUES ('type_temoin', 'TEMOIN-ABSENT', 'Témoin', 'Témoin', 'administratif', 'source')`)
  const avant = await etatServi(client)
  let r: SortiePsql
  try {
    r = jouerPsql(p, lanceur, { date_reference: date })
  } finally {
    await client.query(`DELETE FROM zonage.type WHERE id_type = 'type_temoin'`)
  }
  const erreur = r.sortie.split('\n').find((l) => /ERROR/.test(l)) ?? ''
  etape(
    r.code !== 0 && erreur.includes('type_temoin (TEMOIN-ABSENT)') && (await etatServi(client)) === avant,
    `AC6 (a) zonage : type du registre absent de sensi.type_zone_publie, construire_couche.sql échoue (${erreur.trim() || `code ${r.code}`}) ; couche, résumé et zonage servis intacts`,
  )

  r = jouerPsql(p, lanceur, { date_reference: date })
  const generations = (await client.query(`SELECT DISTINCT generation AS g FROM (
      SELECT generation FROM diffusion.obs_diffusion UNION ALL SELECT generation FROM diffusion.zonage_type
      UNION ALL SELECT generation FROM diffusion.zonage_zone) x`)).rows.map((x) => x.g as string)
  etape(
    r.code === 0 && generations.length === 1 && generations[0].startsWith('txid-'),
    `AC6 (b) zonage : construire_couche.sql par psql, couche et zonage sur une seule génération (${generations.join(', ')})${r.code !== 0 ? `\n${r.sortie}` : ''}`,
  )
}

/** Supprime les VMs de l'ensemble, dépendantes d'abord : un provisioning part d'un schéma vide. */
export async function supprimerVms(client: Client): Promise<void> {
  for (const v of [...VMS_BASCULEES].reverse()) await client.query(`DROP MATERIALIZED VIEW IF EXISTS web.${v}`)
}

async function scriptsDuDepot(client: Client, p: ParametresHarnais, oracle: OracleVms, etape: (ok: boolean, t: string) => void): Promise<boolean> {
  await supprimerVms(client)
  for (const e of ENSEMBLE_BASCULE) {
    const r = jouerPsql(p, readFileSync(path.join(RACINE, 'scripts', e.script), 'utf8'))
    if (r.code !== 0) {
      etape(false, `AC4 scripts/${e.script} joué tel quel : échec\n${r.sortie}`)
      return false
    }
  }
  const ecarts = await comparerAuxAttendus(client, oracle)
  for (const e of ecarts.slice(0, 20)) console.log(`  ✗ ${formaterEcartVm(e)}`)
  etape(
    ecarts.length === 0,
    `AC4 scripts de création joués tels quels (provisioning) : ${vmsDeLOracle(oracle).length} VMs contre l'oracle, ${ecarts.length} écart(s)`,
  )
  return ecarts.length === 0
}

async function principal(): Promise<number> {
  const p = parametresHarnais()
  const { client, base } = await connecterHarnais()
  let echecs = 0
  let terrainAuHarnais = false
  const etape = (ok: boolean, texte: string) => {
    if (!ok) echecs++
    console.log(`${ok ? '✓' : '✗'} ${texte}`)
  }
  try {
    await client.query('SET jit = off')
    const ctx = (await client.query('SELECT current_database() AS b, current_user AS u')).rows[0]
    if (ctx.b !== base) throw new Error(`Connecté à ${ctx.b}, pas à ${base}.`)
    console.log(`Base ${ctx.b}, rôle ${ctx.u}, jit = off\n`)
    await verifierTerrainVierge(client)
    terrainAuHarnais = true
    await jouerFichier(client, 'schema_min.sql')
    await jouerFichier(client, 'donnees.sql')
    await jouerCouche(client)
    // Sur une instance, le schéma applicatif existe avant toute VM (tables admin, runbook 11).
    await client.query('CREATE SCHEMA IF NOT EXISTS web')
    const resume = await construireCouche(client, 'fixture-vms-1')
    console.log(`✓ couche construite (${JSON.stringify(resume.par_grain)})\n`)

    const oracle = lireOracle()
    if (!(await rougeDAbord(client, p, oracle, etape))) {
      console.log('\nArrêt : sans rouge sur les VMs d\'avant, la fixture ne prouve rien sur les VMs.')
    } else {
      console.log('')
      await bascule(client, p, oracle, etape)
      console.log('')
      await verifierVmsContreZonage(client, etape)
      console.log('')
      await conservation(client, etape)
      console.log('')
      await scriptsDuDepot(client, p, oracle, etape)
      console.log('')
      await verifierHomeEmprise(client, etape, p, (g) => construireCouche(client, g))
      console.log('')
      await verifierVmGenerique(client, etape, {
        parametres: p,
        jouerBascule: (modifier) => jouerBascule(client, p, { accepter: SOURCES_EN_DEFAUT, modifier }),
        empreinteVms: () => empreinteVms(client),
        construire: (g) => construireCouche(client, g),
        ecartsOracle: async () => (await comparerAuxAttendus(client, oracle)).length,
      })
      console.log('')
      await publicationTransactionnelle(client, p, etape)
    }
    console.log(`\n${echecs === 0 ? 'VERT' : 'ROUGE'} : ${echecs} échec(s).`)
  } finally {
    try {
      if (terrainAuHarnais) {
        await nettoyer(client)
        console.log('\nSchémas de la fixture supprimés.')
      }
    } finally {
      await client.end()
    }
  }
  return echecs === 0 ? 0 : 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  principal()
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(`✗ ${e.message}`)
      process.exit(2)
    })
}
