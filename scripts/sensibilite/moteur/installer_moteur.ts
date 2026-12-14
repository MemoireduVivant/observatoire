// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Installe le moteur de sensibilité et son référentiel sur une base GeoNature qui ne les a pas
 * (story `backlog-sensibilite-0`, AC0 ; runbook 11, étape « lot arrivé sans sensibilité »).
 *
 *   npx tsx scripts/sensibilite/moteur/installer_moteur.ts \
 *     --source-env .env.local --source-prefixe OLD_DB_ \
 *     --cible-env .env.local [--cible-prefixe DB_] [--appliquer] [--rapport chemin.json]
 *
 * Source : une base GeoNature dont le moteur a calculé les observations du producteur de
 * référence. Lue en LECTURE SEULE. Refusée si le corps de sa fonction n'a
 * pas l'empreinte figée (`moteurVersion.ts`), ou si ses déclencheurs ne passent pas les critères
 * attendus : ce ne serait plus le même moteur.
 *
 * Cible : la base à équiper. Une seule transaction : suppression d'une installation précédente
 * de ce script, création du schéma depuis `gn_sensitivity.sql` (lu sur place), chargement du
 * référentiel par clés portables, rafraîchissement de la vue, vérifications, trace dans
 * `gn_sensitivity.mdv_installation`. Sans `--appliquer`, la transaction est jouée puis annulée :
 * c'est une répétition complète, rien ne reste.
 *
 * ⛔ Refuse une cible qui a déjà un `gn_sensitivity` sans trace de ce script : c'est le module
 *    natif de GeoNature, qui calcule lui-même ; le remplacer casserait sa base.
 * ⛔ Aucun déclencheur n'est posé : la synthèse n'est jamais modifiée.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import type { Client } from 'pg'
import { argument, connecter, lireBase } from './connexion'
import {
  CRITERES_MOTEUR,
  FICHIER_MOTEUR,
  MOTEUR_PROSRC_SHA256,
  MOTEUR_VERSION,
  criteresPassesParDeclencheur,
  normaliserDefinitionVue,
  sha256,
} from './moteurVersion'
import {
  SQL_SOURCE_CRITERES,
  SQL_SOURCE_NB_CRITERES,
  SQL_SOURCE_NB_REGLES_ACTIVES,
  SQL_SOURCE_NB_ZONES,
  SQL_SOURCE_REGLES,
  SQL_SOURCE_TYPES_ZONE,
  SQL_SOURCE_ZONES,
  empreinteReferentiel,
  versionReferentiel,
  type ReferentielPortable,
} from './referentielPortable'

const SIGNATURE = 'gn_sensitivity.get_id_nomenclature_sensitivity(date,integer,geometry,jsonb)'
const VUE = 'gn_sensitivity.t_sensitivity_rules_cd_ref'
const FONCTIONS_DECLENCHEUR = ['gn_synthese.update_sensitivity()', 'gn_synthese.fct_tri_calculate_sensitivity_on_each_statement()']

export class Refus extends Error {}

export async function corpsInstalle(c: Client): Promise<string | null> {
  const r = await c.query('SELECT p.prosrc FROM pg_proc p WHERE p.oid = to_regprocedure($1)', [SIGNATURE])
  return r.rowCount ? (r.rows[0].prosrc as string) : null
}

async function definitionVue(c: Client): Promise<string> {
  return (await c.query('SELECT pg_get_viewdef($1::regclass, false) AS d', [VUE])).rows[0].d as string
}

async function compter(c: Client, sql: string): Promise<number> {
  return Number((await c.query(sql)).rows[0].n)
}

export async function lireSource(c: Client) {
  await c.query('BEGIN READ ONLY')
  try {
    const corps = await corpsInstalle(c)
    if (corps === null) throw new Refus('Source : pas de fonction get_id_nomenclature_sensitivity.')
    const empreinte = sha256(corps)
    if (empreinte !== MOTEUR_PROSRC_SHA256) {
      throw new Refus(`Source : moteur d'empreinte ${empreinte}, attendu ${MOTEUR_PROSRC_SHA256}. Ce n'est pas la version figée.`)
    }
    const criteres: Record<string, string[]> = {}
    for (const f of FONCTIONS_DECLENCHEUR) {
      const r = await c.query('SELECT pg_get_functiondef(to_regprocedure($1)) AS d', [f])
      const d = r.rows[0]?.d as string | null
      if (!d) throw new Refus(`Source : fonction ${f} absente.`)
      criteres[f] = criteresPassesParDeclencheur(d)
      if (JSON.stringify(criteres[f]) !== JSON.stringify(CRITERES_MOTEUR)) {
        throw new Refus(`Source : ${f} passe ${criteres[f].join(', ')}, attendu ${CRITERES_MOTEUR.join(', ')}.`)
      }
    }
    const ref: ReferentielPortable = {
      regles: (await c.query(SQL_SOURCE_REGLES)).rows,
      zones: (await c.query(SQL_SOURCE_ZONES)).rows,
      criteres: (await c.query(SQL_SOURCE_CRITERES)).rows,
      typesZone: (await c.query(SQL_SOURCE_TYPES_ZONE)).rows,
    }
    const attendus = {
      regles: await compter(c, SQL_SOURCE_NB_REGLES_ACTIVES),
      zones: await compter(c, SQL_SOURCE_NB_ZONES),
      criteres: await compter(c, SQL_SOURCE_NB_CRITERES),
    }
    for (const k of ['regles', 'zones', 'criteres'] as const) {
      if (ref[k].length !== attendus[k]) {
        throw new Refus(`Source : ${attendus[k]} ${k} actives, ${ref[k].length} lisibles par clé portable (identifiant hors type ou orphelin).`)
      }
    }
    const base = (await c.query('SELECT current_database() AS b, version() AS v')).rows[0]
    return { ref, vue: await definitionVue(c), empreinte, criteres, base: base.b as string, version: base.v as string }
  } finally {
    await c.query('ROLLBACK')
  }
}

/** Insère depuis un `jsonb_to_recordset` ; refuse si une ligne n'a pas trouvé ses clés sur la cible. */
async function charger(c: Client, nom: string, sql: string, lignes: object[]): Promise<number> {
  const n = (await c.query(sql, [JSON.stringify(lignes)])).rowCount ?? 0
  if (n !== lignes.length) {
    throw new Refus(`Cible : ${lignes.length - n} ${nom} sur ${lignes.length} sans correspondance (clé portable introuvable ou ambiguë).`)
  }
  return n
}

/**
 * Le moteur teste la saison par `MMDD BETWEEN MMDD(date_min) AND MMDD(date_max)` et ne lit que trois types de critères :
 * une règle à cheval sur le 31 décembre, ou exigeant un autre type, ne se déclencherait jamais et laisserait diffuser
 * au précis. Le moteur est figé par empreinte, on refuse donc le référentiel plutôt que de le laisser inerte en silence.
 */
function refuserReferentielInerte(ref: ReferentielPortable): void {
  const mmdd = (d: unknown) => (d ? String(d).slice(5, 10) : null)
  const acheval = ref.regles.filter((r) => {
    const a = mmdd(r.date_min)
    const b = mmdd(r.date_max)
    return a !== null && b !== null && a > b
  })
  if (acheval.length > 0) {
    throw new Refus(`Source : ${acheval.length} règle(s) à période à cheval sur le 31 décembre, jamais déclenchées par le moteur. Scinder en deux règles avant d'installer.`)
  }
  const hors = ref.criteres.filter((c) => !(CRITERES_MOTEUR as readonly string[]).includes(c.type))
  if (hors.length > 0) {
    throw new Refus(`Source : ${hors.length} critère(s) de type hors ${CRITERES_MOTEUR.join(', ')} (${[...new Set(hors.map((c) => c.type))].join(', ')}), jamais satisfaits par le moteur.`)
  }
}

const SQL_CIBLE_REGLES = `
  INSERT INTO gn_sensitivity.t_sensitivity_rules
    (id_sensitivity, cd_nom, nom_cite, id_nomenclature_sensitivity, sensitivity_duration, sensitivity_territory,
     id_territory, date_min, date_max, source, active, comments, meta_create_date, meta_update_date)
  SELECT x.id_sensitivity, x.cd_nom, x.nom_cite, n.id_nomenclature, x.sensitivity_duration, x.sensitivity_territory,
         x.id_territory, x.date_min::date, x.date_max::date, x.source, true, x.comments,
         x.meta_create_date::timestamp, x.meta_update_date::timestamp
    FROM jsonb_to_recordset($1::jsonb) AS x(id_sensitivity int, cd_nom int, nom_cite text, niveau text,
         sensitivity_duration int, sensitivity_territory text, id_territory text, date_min text, date_max text,
         source text, comments text, meta_create_date text, meta_update_date text)
    JOIN taxonomie.taxref t ON t.cd_nom = x.cd_nom
    JOIN ref_nomenclatures.t_nomenclatures n ON n.cd_nomenclature = x.niveau
    JOIN ref_nomenclatures.bib_nomenclatures_types b ON b.id_type = n.id_type AND b.mnemonique = 'SENSIBILITE'`

const SQL_CIBLE_ZONES = `
  INSERT INTO gn_sensitivity.cor_sensitivity_area (id_sensitivity, id_area)
  SELECT x.id_sensitivity, a.id_area
    FROM jsonb_to_recordset($1::jsonb) AS x(id_sensitivity int, type_code text, area_code text)
    JOIN ref_geo.bib_areas_types t ON t.type_code = x.type_code
    JOIN ref_geo.l_areas a ON a.id_type = t.id_type AND a.area_code = x.area_code`

const SQL_CIBLE_CRITERES = `
  INSERT INTO gn_sensitivity.cor_sensitivity_criteria (id_sensitivity, id_criteria, id_type_nomenclature)
  SELECT x.id_sensitivity, n.id_nomenclature, b.id_type
    FROM jsonb_to_recordset($1::jsonb) AS x(id_sensitivity int, type text, cd_nomenclature text)
    JOIN ref_nomenclatures.bib_nomenclatures_types b ON b.mnemonique = x.type
    JOIN ref_nomenclatures.t_nomenclatures n ON n.id_type = b.id_type AND n.cd_nomenclature = x.cd_nomenclature`

const SQL_CIBLE_TYPES_ZONE = `
  INSERT INTO gn_sensitivity.cor_sensitivity_area_type (id_nomenclature_sensitivity, id_area_type)
  SELECT n.id_nomenclature, t.id_type
    FROM jsonb_to_recordset($1::jsonb) AS x(niveau text, type_code text)
    JOIN ref_nomenclatures.bib_nomenclatures_types b ON b.mnemonique = 'SENSIBILITE'
    JOIN ref_nomenclatures.t_nomenclatures n ON n.id_type = b.id_type AND n.cd_nomenclature = x.niveau
    JOIN ref_geo.bib_areas_types t ON t.type_code = x.type_code`

export async function installer(
  c: Client,
  source: { ref: ReferentielPortable; vue: string },
  appliquer: boolean,
): Promise<Record<string, unknown>> {
  const etat = (
    await c.query(`SELECT to_regnamespace('gn_sensitivity') IS NOT NULL AS schema,
                          to_regclass('gn_sensitivity.mdv_installation') IS NOT NULL AS trace`)
  ).rows[0]
  if (etat.schema && !etat.trace) {
    throw new Refus('Cible : gn_sensitivity existe sans trace de ce script. C’est le module natif de GeoNature : rien n’est touché.')
  }
  const precedente = etat.trace
    ? (await c.query('SELECT * FROM gn_sensitivity.mdv_installation ORDER BY installe_le DESC LIMIT 1')).rows[0] ?? null
    : null

  await c.query('BEGIN')
  try {
    await c.query('DROP SCHEMA IF EXISTS gn_sensitivity CASCADE')
    await c.query(readFileSync(FICHIER_MOTEUR, 'utf8'))
    const { ref } = source
    refuserReferentielInerte(ref)
    const nb = {
      regles: await charger(c, 'règles', SQL_CIBLE_REGLES, ref.regles),
      zones: await charger(c, 'zones', SQL_CIBLE_ZONES, ref.zones),
      criteres: await charger(c, 'critères', SQL_CIBLE_CRITERES, ref.criteres),
      typesZone: await charger(c, 'types de zone', SQL_CIBLE_TYPES_ZONE, ref.typesZone),
    }
    await c.query(
      `SELECT setval('gn_sensitivity.t_sensitivity_rules_id_sensitivity_seq',
                     GREATEST((SELECT max(id_sensitivity) FROM gn_sensitivity.t_sensitivity_rules), 1))`,
    )
    await c.query(`REFRESH MATERIALIZED VIEW ${VUE}`)

    const corps = await corpsInstalle(c)
    if (corps === null || sha256(corps) !== MOTEUR_PROSRC_SHA256) throw new Refus('Cible : le corps installé n’a pas l’empreinte figée.')
    const vueCible = await definitionVue(c)
    if (normaliserDefinitionVue(vueCible) !== normaliserDefinitionVue(source.vue)) {
      throw new Refus(`Cible : la vue installée diffère de celle de la source.\nSource : ${source.vue}\nCible  : ${vueCible}`)
    }
    const lignesVue = await compter(c, `SELECT count(*)::int AS n FROM ${VUE}`)
    const versionRef = versionReferentiel(ref)
    const empreinteRef = empreinteReferentiel(ref)
    await c.query(
      `INSERT INTO gn_sensitivity.mdv_installation
         (moteur_version, ref_version, ref_empreinte, nb_regles, nb_zones, nb_criteres)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [MOTEUR_VERSION, versionRef, empreinteRef, nb.regles, nb.zones, nb.criteres],
    )
    await c.query(appliquer ? 'COMMIT' : 'ROLLBACK')
    return {
      applique: appliquer,
      precedente,
      charge: nb,
      lignes_vue_cd_ref: lignesVue,
      moteur_version: MOTEUR_VERSION,
      ref_version: versionRef,
      ref_empreinte: empreinteRef,
    }
  } catch (e) {
    await c.query('ROLLBACK')
    throw e
  }
}

async function principal(): Promise<number> {
  const appliquer = process.argv.includes('--appliquer')
  const sourceBase = lireBase(argument('--source-env', '.env.local')!, argument('--source-prefixe', 'OLD_DB_'))
  const cibleBase = lireBase(argument('--cible-env', '.env.local')!, argument('--cible-prefixe', 'DB_'))
  if (sourceBase.host === cibleBase.host && sourceBase.port === cibleBase.port && sourceBase.database === cibleBase.database) {
    throw new Refus('Source et cible désignent la même base.')
  }
  const rapport: Record<string, unknown> = {
    script: 'scripts/sensibilite/moteur/installer_moteur.ts',
    horodatage: new Date().toISOString(),
    mode: appliquer ? 'appliquer' : 'repetition',
  }

  const src = await connecter(sourceBase)
  let lu
  try {
    lu = await lireSource(src)
  } finally {
    await src.end()
  }
  rapport.source = {
    base: lu.base,
    version: lu.version,
    moteur_empreinte: lu.empreinte,
    criteres: lu.criteres,
    regles: lu.ref.regles.length,
    zones: lu.ref.zones.length,
    criteres_lignes: lu.ref.criteres.length,
    types_zone: lu.ref.typesZone,
  }
  console.log(`Source ${lu.base} : moteur conforme (${lu.empreinte.slice(0, 12)}), ${lu.ref.regles.length} règles actives.`)

  const cible = await connecter(cibleBase)
  try {
    const base = (await cible.query('SELECT current_database() AS b, version() AS v')).rows[0]
    rapport.cible = { base: base.b, version: base.v }
    rapport.installation = await installer(cible, lu, appliquer)
  } finally {
    await cible.end()
  }
  const json = JSON.stringify(rapport, null, 2)
  const chemin = argument('--rapport')
  if (chemin) writeFileSync(chemin, json + '\n')
  console.log(json)
  console.log(appliquer ? '\n✓ Moteur installé.' : '\n✓ Répétition réussie, transaction annulée (relancer avec --appliquer).')
  return 0
}

if (process.argv[1] && /installer_moteur\.ts$/.test(process.argv[1])) {
  principal()
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(`✗ ${e.message}`)
      process.exit(e instanceof Refus ? 3 : 2)
    })
}
