// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Quarantaine des observations sensibles (story backlog-sensibilite-1).
 *
 * Déplace hors de `gn_synthese.synthese` (et de `cor_area_synthese`) les observations qu'aucune
 * surface publique ne doit servir tant que la couche de diffusion n'existe pas
 * (backlog-diffusion-especes-sensibles §7, story backlog-sensibilite-5 qui lève la quarantaine) :
 *
 *   · `niveau`                       : niveau SINP `SENSIBILITE` différent de `0` ;
 *   · `niveau_illisible`             : `id_nomenclature_sensitivity` renseigné mais hors du type
 *                                       `SENSIBILITE` (illisible ⇒ prudent) ;
 *   · `sans_niveau_taxon_sensible`   : niveau NULL, taxon (`cd_ref`) qui a au moins une observation
 *                                       sensible ailleurs dans la base (ou déjà en quarantaine) ;
 *   · `sans_niveau_liste_nationale`  : niveau NULL, taxon de la liste nationale INPN `SENSNAT`.
 *
 * Les lignes vont dans le schéma `quarantaine_sensibilite`, à l'identique, avec leur motif.
 * L'application ne lit jamais ce schéma. Rien n'est supprimé sans être copié dans la même
 * transaction, et les comptes copiés et retirés doivent être égaux, sinon ROLLBACK.
 *
 *   npx tsx scripts/sensibilite_quarantaine.ts                      # mesure, aucune écriture
 *   npx tsx scripts/sensibilite_quarantaine.ts --appliquer          # quarantaine (idempotente)
 *   npx tsx scripts/sensibilite_quarantaine.ts --restaurer --id 42  # remet une observation
 *   npx tsx scripts/sensibilite_quarantaine.ts --restaurer --tout   # lève toute la quarantaine
 *   ... --rapport chemin.json                                       # écrit le rapport JSON
 *
 * ⚠️ Après `--appliquer` ou `--restaurer`, rafraîchir les VMs (`scripts/refresh_all_web_mv.sql`)
 *    puis `npm run concordance` : sans refresh, les VMs comptent encore les lignes déplacées.
 * ⚠️ `jit = off` : sur un serveur au code compilé de PostGIS cassé, un gros plan fait tomber la session.
 * ⚠️ Prend le verrou consultatif des données (`CLE_VERROU_DONNEES`) : n'écrit jamais pendant un
 *    refresh, et un refresh n'en lit jamais l'état intermédiaire.
 * ⚠️ N'utilise PAS `scripts/db.sh` (plante sur un mot de passe à caractères spéciaux).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { Client } from 'pg'
import { CLE_VERROU_DONNEES } from './concordance/verrou'

const SCHEMA = 'quarantaine_sensibilite'

function loadEnv(path: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    out[key] = val
  }
  return out
}

type Mode = 'mesurer' | 'appliquer' | 'restaurer'

function lireArgs(argv: string[]) {
  const a = new Set(argv)
  const mode: Mode = a.has('--appliquer') ? 'appliquer' : a.has('--restaurer') ? 'restaurer' : 'mesurer'
  const iId = argv.indexOf('--id')
  const id = iId >= 0 ? Number(argv[iId + 1]) : null
  const iRapport = argv.indexOf('--rapport')
  const rapport = iRapport >= 0 ? argv[iRapport + 1] : null
  if (mode === 'restaurer' && id === null && !a.has('--tout')) {
    throw new Error('--restaurer exige --id <id_synthese> ou --tout')
  }
  if (id !== null && !Number.isInteger(id)) throw new Error('--id doit être un entier')
  return { mode, id, tout: a.has('--tout'), rapport }
}

/**
 * Sélection, matérialisée dans une table temporaire `sel`. La correspondance passe par
 * `cd_nomenclature` du type `SENSIBILITE`, jamais par `id_nomenclature` (qui varie d'une base à
 * l'autre). `avecQuarantaine` : le schéma existe déjà, ses taxons « niveau » comptent comme
 * sensibles (sinon un second passage perdrait les taxons dont toutes les observations sensibles
 * sont déjà déplacées, et ne serait plus idempotent).
 */
export function sqlSelection(avecQuarantaine: boolean): string {
  const dejaSensibles = avecQuarantaine
    ? `UNION SELECT cd_ref FROM ${SCHEMA}.motif WHERE motif IN ('niveau', 'niveau_illisible')`
    : ''
  return `
    CREATE TEMP TABLE sel ON COMMIT DROP AS
    WITH niv AS (
      SELECT n.id_nomenclature, n.cd_nomenclature
        FROM ref_nomenclatures.t_nomenclatures n
        JOIN ref_nomenclatures.bib_nomenclatures_types t ON t.id_type = n.id_type
       WHERE t.mnemonique = 'SENSIBILITE'),
    src AS (
      SELECT s.id_synthese, s.id_source, s.id_nomenclature_sensitivity AS id_sens,
             tr.cd_ref, niv.cd_nomenclature
        FROM gn_synthese.synthese s
        JOIN taxonomie.taxref tr ON tr.cd_nom = s.cd_nom
        LEFT JOIN niv ON niv.id_nomenclature = s.id_nomenclature_sensitivity),
    taxons_sensibles AS (
      SELECT DISTINCT cd_ref FROM src
       WHERE id_sens IS NOT NULL AND (cd_nomenclature IS NULL OR cd_nomenclature <> '0')
      ${dejaSensibles}),
    liste_nationale AS (
      SELECT DISTINCT t.cd_ref
        FROM taxonomie.v_bdc_status b
        JOIN taxonomie.taxref t ON t.cd_nom = b.cd_nom
       WHERE b.cd_type_statut = 'SENSNAT' AND b.cd_sig = 'TERFXFR')
    SELECT src.id_synthese, src.id_source, src.cd_ref, src.cd_nomenclature,
           CASE
             WHEN src.id_sens IS NOT NULL AND src.cd_nomenclature IS NULL THEN 'niveau_illisible'
             WHEN src.cd_nomenclature <> '0' THEN 'niveau'
             WHEN src.cd_ref IN (SELECT cd_ref FROM taxons_sensibles) THEN 'sans_niveau_taxon_sensible'
             ELSE 'sans_niveau_liste_nationale'
           END AS motif
      FROM src
     WHERE (src.id_sens IS NOT NULL AND (src.cd_nomenclature IS NULL OR src.cd_nomenclature <> '0'))
        OR (src.id_sens IS NULL AND (src.cd_ref IN (SELECT cd_ref FROM taxons_sensibles)
                                  OR src.cd_ref IN (SELECT cd_ref FROM liste_nationale)))`
}

async function compter(c: Client, sql: string): Promise<number> {
  const r = await c.query(sql)
  return Number(r.rows[0].n)
}

async function etat(c: Client) {
  const q = await c.query(`SELECT to_regclass('${SCHEMA}.motif') IS NOT NULL AS existe`)
  const existe = Boolean(q.rows[0].existe)
  return {
    synthese: await compter(c, 'SELECT count(*) AS n FROM gn_synthese.synthese'),
    quarantaine_synthese: existe ? await compter(c, `SELECT count(*) AS n FROM ${SCHEMA}.synthese`) : 0,
    quarantaine_cor_area: existe ? await compter(c, `SELECT count(*) AS n FROM ${SCHEMA}.cor_area_synthese`) : 0,
    quarantaine_par_motif: existe
      ? (await c.query(`SELECT motif, count(*)::int AS n, count(DISTINCT cd_ref)::int AS taxons
                          FROM ${SCHEMA}.motif GROUP BY 1 ORDER BY 1`)).rows
      : [],
    existe,
  }
}

async function colonnes(c: Client, table: string): Promise<string> {
  const r = await c.query(
    `SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) AS cols
       FROM pg_attribute
      WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped`,
    [table],
  )
  return r.rows[0].cols as string
}

async function main() {
  const args = lireArgs(process.argv.slice(2))
  const env = loadEnv('.env.local')
  const c = new Client({
    host: env.DB_HOST, port: Number(env.DB_PORT), database: env.DB_NAME,
    user: env.DB_USER, password: env.DB_PASSWORD,
  })
  await c.connect()
  const rapport: Record<string, unknown> = {
    script: 'scripts/sensibilite_quarantaine.ts', mode: args.mode,
    base: env.DB_NAME, horodatage: new Date().toISOString(),
  }
  try {
    await c.query('SET jit = off')
    await c.query('SET statement_timeout = 0')
    rapport.avant = await etat(c)

    if (args.mode === 'mesurer') {
      await c.query('BEGIN')
      await c.query(sqlSelection((rapport.avant as { existe: boolean }).existe))
      rapport.selection = (await c.query(
        `SELECT motif, COALESCE(cd_nomenclature, 'NULL') AS niveau, id_source,
                count(*)::int AS observations, count(DISTINCT cd_ref)::int AS taxons
           FROM sel GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`)).rows
      rapport.selection_total = await compter(c, 'SELECT count(*) AS n FROM sel')
      rapport.selection_cor_area = await compter(c,
        'SELECT count(*) AS n FROM gn_synthese.cor_area_synthese ca JOIN sel USING (id_synthese)')
      await c.query('ROLLBACK')
    } else {
      await c.query('SELECT pg_advisory_lock($1)', [CLE_VERROU_DONNEES])
      await c.query('BEGIN')
      await c.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`)
      await c.query(`COMMENT ON SCHEMA ${SCHEMA} IS 'Story backlog-sensibilite-1 : observations sensibles retirées de gn_synthese en attendant la couche de diffusion. Jamais lu par l''application. Restauration : scripts/sensibilite_quarantaine.ts --restaurer.'`)
      await c.query(`CREATE TABLE IF NOT EXISTS ${SCHEMA}.synthese (LIKE gn_synthese.synthese)`)
      await c.query(`CREATE TABLE IF NOT EXISTS ${SCHEMA}.cor_area_synthese (LIKE gn_synthese.cor_area_synthese)`)
      await c.query(`CREATE TABLE IF NOT EXISTS ${SCHEMA}.motif (
        id_synthese integer PRIMARY KEY, id_source integer, cd_ref integer,
        cd_nomenclature text, motif text NOT NULL, mis_le timestamptz NOT NULL DEFAULT now())`)
      const colsS = await colonnes(c, 'gn_synthese.synthese')
      const colsA = await colonnes(c, 'gn_synthese.cor_area_synthese')

      if (args.mode === 'appliquer') {
        await c.query(sqlSelection(true))
        const n = await compter(c, 'SELECT count(*) AS n FROM sel')
        const copiesS = (await c.query(
          `INSERT INTO ${SCHEMA}.synthese (${colsS}) SELECT ${colsS.split(', ').map((x) => 's.' + x).join(', ')}
             FROM gn_synthese.synthese s JOIN sel USING (id_synthese)`)).rowCount ?? 0
        const copiesA = (await c.query(
          `INSERT INTO ${SCHEMA}.cor_area_synthese (${colsA}) SELECT ${colsA.split(', ').map((x) => 'ca.' + x).join(', ')}
             FROM gn_synthese.cor_area_synthese ca JOIN sel USING (id_synthese)`)).rowCount ?? 0
        await c.query(
          `INSERT INTO ${SCHEMA}.motif (id_synthese, id_source, cd_ref, cd_nomenclature, motif)
           SELECT id_synthese, id_source, cd_ref, cd_nomenclature, motif FROM sel
           ON CONFLICT (id_synthese) DO UPDATE SET motif = EXCLUDED.motif, mis_le = now()`)
        const retiresA = (await c.query(
          'DELETE FROM gn_synthese.cor_area_synthese ca USING sel WHERE ca.id_synthese = sel.id_synthese')).rowCount ?? 0
        const retiresS = (await c.query(
          'DELETE FROM gn_synthese.synthese s USING sel WHERE s.id_synthese = sel.id_synthese')).rowCount ?? 0
        rapport.operation = { selection: n, copiesS, retiresS, copiesA, retiresA }
        if (copiesS !== n || retiresS !== n || copiesA !== retiresA) {
          await c.query('ROLLBACK')
          throw new Error(`Comptes incohérents, ROLLBACK : ${JSON.stringify(rapport.operation)}`)
        }
      } else {
        const filtre = args.tout ? 'TRUE' : 'q.id_synthese = $1'
        const p = args.tout ? [] : [args.id]
        const remisS = (await c.query(
          `INSERT INTO gn_synthese.synthese (${colsS}) SELECT ${colsS.split(', ').map((x) => 'q.' + x).join(', ')}
             FROM ${SCHEMA}.synthese q WHERE ${filtre}`, p)).rowCount ?? 0
        const remisA = (await c.query(
          `INSERT INTO gn_synthese.cor_area_synthese (${colsA}) SELECT ${colsA.split(', ').map((x) => 'q.' + x).join(', ')}
             FROM ${SCHEMA}.cor_area_synthese q WHERE ${filtre}`, p)).rowCount ?? 0
        const sortisS = (await c.query(`DELETE FROM ${SCHEMA}.synthese q WHERE ${filtre}`, p)).rowCount ?? 0
        const sortisA = (await c.query(`DELETE FROM ${SCHEMA}.cor_area_synthese q WHERE ${filtre}`, p)).rowCount ?? 0
        await c.query(`DELETE FROM ${SCHEMA}.motif q WHERE ${filtre}`, p)
        rapport.operation = { remisS, sortisS, remisA, sortisA }
        if (remisS !== sortisS || remisA !== sortisA || (!args.tout && remisS !== 1)) {
          await c.query('ROLLBACK')
          throw new Error(`Restauration incohérente, ROLLBACK : ${JSON.stringify(rapport.operation)}`)
        }
      }
      await c.query('COMMIT')
      await c.query('SELECT pg_advisory_unlock($1)', [CLE_VERROU_DONNEES])
      rapport.apres = await etat(c)
    }
  } finally {
    await c.end()
  }
  const json = JSON.stringify(rapport, null, 2)
  if (args.rapport) writeFileSync(args.rapport, json + '\n')
  console.log(json)
}

// Importé par `scripts/sensibilite/moteur/calcul_a_blanc.ts` (story backlog-sensibilite-0) pour
// comparer le moteur à cette sélection : ne s'exécute que lancé directement.
if (process.argv[1] && /sensibilite_quarantaine\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
