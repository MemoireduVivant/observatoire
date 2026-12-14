// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les étapes du contrat zonage sur la fixture F-diff (story `backlog-territoires-1-contrat-zonage`).
 *
 * Jouées par `scripts/sensibilite/harnais_fixture.ts` dans ses deux modes (`web`, `mdv`) pour les
 * AC1 à AC5, et par `scripts/sensibilite/harnais_vms.ts` pour l'AC3 (c), les VMs basculées contre
 * le zonage publié. Ce module ne se connecte à rien : il reçoit le client du harnais, qui tient le
 * verrou, joue la fixture et nettoie ses schémas.
 */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import type { Client } from 'pg'
import {
  COLONNES_ZONAGE_TYPE,
  COLONNES_ZONAGE_PART_HORS_LIENS,
  COLONNES_ZONAGE_ZONE,
  CONTRAT_ZONAGE_SOURCE,
  TYPES_CATALOGUE,
  TYPES_GRILLES,
  TYPES_HISTORIQUES,
} from '../../src/lib/zonage/contratZonage'
import { TERRITOIRE_CONFIG } from '../../src/lib/territoireConfig'

export type Adaptateur = 'web' | 'mdv'
export type Etape = (ok: boolean, texte: string) => void

const RACINE = path.resolve(__dirname, '..', '..')

/**
 * Commit d'avant la story (`baseline_commit`) : les définitions de `sensi.source_obs_zone` et de
 * `sensi.source_unites` posées par les adaptateurs avant le contrat zonage. Fixe, jamais `HEAD` :
 * l'oracle ne doit pas suivre le code qu'il juge.
 */
export const COMMIT_AVANT_ZONAGE = '21a0873c'

/** Nom de l'index GiST de `ref_geo.l_areas (geom)` sur une base GeoNature. La fixture n'en pose pas. */
export const INDEX_GEOM_GEONATURE = 'index_l_areas_geom'

const scalaire = async (client: Client, sql: string, params: unknown[] = []): Promise<unknown> =>
  Object.values((await client.query(sql, params)).rows[0] ?? {})[0]

async function colonnes(client: Client, schema: string, table: string): Promise<Array<[string, string]>> {
  return (
    await client.query(
      `SELECT column_name AS c, udt_name AS u FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`,
      [schema, table],
    )
  ).rows.map((r) => [r.c as string, r.u as string])
}

const egal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** AC1 : les vues de source de l'adaptateur rendent `CONTRAT_ZONAGE_SOURCE`. Jouable avant la construction. */
export async function verifierContratZonageSource(client: Client, etape: Etape, adaptateur: Adaptateur): Promise<void> {
  const ecarts: string[] = []
  for (const [vue, attendu] of Object.entries(CONTRAT_ZONAGE_SOURCE)) {
    const obtenu = await colonnes(client, 'zonage', vue)
    if (!egal(obtenu, attendu)) ecarts.push(`zonage.${vue} ${JSON.stringify(obtenu)}`)
  }
  for (const e of ecarts) console.log(`  ✗ ${e}`)
  etape(ecarts.length === 0, `AC1 (zonage) adaptateur ${adaptateur} : les vues de source (${Object.keys(CONTRAT_ZONAGE_SOURCE).join(', ')}) rendent CONTRAT_ZONAGE_SOURCE`)
}

/** AC1 et AC6 (b) : colonnes des deux tables publiées, et une seule génération avec la couche. */
export async function verifierTablesPubliees(client: Client, etape: Etape): Promise<void> {
  const type = await colonnes(client, 'diffusion', 'zonage_type')
  const zone = await colonnes(client, 'diffusion', 'zonage_zone')
  const horsLiens = await colonnes(client, 'diffusion', 'zonage_part_hors_liens')
  if (!egal(type, COLONNES_ZONAGE_TYPE)) console.log(`  ✗ diffusion.zonage_type ${JSON.stringify(type)}`)
  if (!egal(zone, COLONNES_ZONAGE_ZONE)) console.log(`  ✗ diffusion.zonage_zone ${JSON.stringify(zone)}`)
  if (!egal(horsLiens, COLONNES_ZONAGE_PART_HORS_LIENS)) console.log(`  ✗ diffusion.zonage_part_hors_liens ${JSON.stringify(horsLiens)}`)
  etape(
    egal(type, COLONNES_ZONAGE_TYPE) && egal(zone, COLONNES_ZONAGE_ZONE) && egal(horsLiens, COLONNES_ZONAGE_PART_HORS_LIENS),
    'AC1 (zonage) colonnes de diffusion.zonage_type, zonage_zone et zonage_part_hors_liens = COLONNES_ZONAGE_TYPE, COLONNES_ZONAGE_ZONE, COLONNES_ZONAGE_PART_HORS_LIENS',
  )
  const generations = (
    await client.query(`SELECT DISTINCT generation AS g FROM (
        SELECT generation FROM diffusion.obs_diffusion UNION ALL SELECT generation FROM diffusion.zonage_type
        UNION ALL SELECT generation FROM diffusion.zonage_zone) x ORDER BY 1`)
  ).rows.map((r) => r.g as string)
  etape(generations.length === 1, `AC6 (b) zonage_type, zonage_zone et obs_diffusion : une seule génération (${generations.join(', ')})`)
}

/** Texte d'un adaptateur au commit d'avant le contrat zonage. */
function adaptateurAvant(adaptateur: Adaptateur): string {
  const fichier = `scripts/sensibilite/adaptateur_${adaptateur}.sql`
  const r = spawnSync('git', ['show', `${COMMIT_AVANT_ZONAGE}:${fichier}`], { cwd: RACINE, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`git show ${COMMIT_AVANT_ZONAGE}:${fichier} : ${r.stderr}`)
  return r.stdout
}

/** Projection comparable d'une vue de la couche : la géométrie en binaire. */
const PROJECTIONS: Record<string, string> = {
  source_obs_zone: 'id_synthese, id_area, type_code, area_code',
  source_unites: "id_area, type_code, area_code, encode(ST_AsBinary(geom), 'hex') AS geom, enable",
}

/**
 * AC2 : `sensi.source_obs_zone` et `sensi.source_unites`, désormais lues à travers le contrat
 * zonage, rendent ligne pour ligne ce que rendaient les définitions d'avant (lues par `git show`,
 * posées en vues temporaires, comparées par `EXCEPT ALL` dans les deux sens).
 */
export async function verifierVuesInchangees(client: Client, etape: Etape, adaptateur: Adaptateur): Promise<void> {
  const texte = adaptateurAvant(adaptateur)
  for (const [vue, projection] of Object.entries(PROJECTIONS)) {
    const m = texte.match(new RegExp(`CREATE OR REPLACE VIEW sensi\\.${vue} AS([\\s\\S]*?);`))
    if (!m) throw new Error(`définition de sensi.${vue} introuvable au commit ${COMMIT_AVANT_ZONAGE}`)
    await client.query(`DROP VIEW IF EXISTS pg_temp.avant_${vue}`)
    await client.query(`CREATE TEMP VIEW avant_${vue} AS ${m[1]}`)
    const r = (
      await client.query(`WITH a AS (SELECT ${projection} FROM sensi.${vue}), b AS (SELECT ${projection} FROM pg_temp.avant_${vue})
        SELECT (SELECT count(*) FROM (SELECT * FROM a EXCEPT ALL SELECT * FROM b) x) AS en_trop,
               (SELECT count(*) FROM (SELECT * FROM b EXCEPT ALL SELECT * FROM a) x) AS manquantes,
               (SELECT count(*) FROM b) AS lignes`)
    ).rows[0]
    await client.query(`DROP VIEW pg_temp.avant_${vue}`)
    etape(
      r.en_trop === '0' && r.manquantes === '0' && r.lignes !== '0',
      `AC2 (zonage) ${adaptateur} : sensi.${vue} = sa définition au commit ${COMMIT_AVANT_ZONAGE} (${r.lignes} lignes, ${r.en_trop} en trop, ${r.manquantes} manquantes)`,
    )
  }
}

/**
 * AC2 : la recherche d'unité, qui passe désormais par `zonage.source_zone`, garde son index
 * spatial. En `web`, l'index de GeoNature est posé dans une transaction annulée (la fixture n'en a
 * pas) ; en `mdv`, c'est l'index d'expression de l'adaptateur (D8-5).
 */
export async function verifierIndexUnites(client: Client, etape: Etape, adaptateur: Adaptateur): Promise<void> {
  const index = adaptateur === 'web' ? INDEX_GEOM_GEONATURE : 'ref_geo_geom_2154_idx'
  await client.query('BEGIN')
  let plan = ''
  try {
    if (adaptateur === 'web') await client.query(`CREATE INDEX ${INDEX_GEOM_GEONATURE} ON ref_geo.l_areas USING gist (geom)`)
    await client.query('SET LOCAL enable_seqscan = off')
    plan = JSON.stringify((await client.query(`EXPLAIN (FORMAT JSON) SELECT id_area FROM sensi.source_unites
        WHERE type_code = 'COM' AND geom ~ ST_Expand(ST_SetSRID(ST_MakePoint(604000, 6902000), 2154), 0)`)).rows[0]['QUERY PLAN'])
  } finally {
    await client.query('ROLLBACK')
  }
  etape(new RegExp(`"Index Name":"${index}"`).test(plan), `AC2 (zonage) ${adaptateur} : la recherche d'unité par sensi.source_unites passe par l'index ${index}`)
}

/**
 * AC3 (a) et (b) : les zones publiées de chaque type sont exactement celles de
 * `diffusion.obs_zone_publique`, avec le code, le libellé et la géométrie de la source.
 */
export async function verifierZonesPubliees(client: Client, etape: Etape, adaptateur: Adaptateur): Promise<void> {
  const ecarts = (
    await client.query(`WITH pub AS (
          SELECT DISTINCT p.zone_type_code AS code_source, p.zone_id_area AS id_zone, p.zone_area_code AS code
            FROM diffusion.obs_zone_publique p
           WHERE p.zone_type_code IN (SELECT code_source FROM diffusion.zonage_type)),
        zz AS (SELECT code_source, id_zone, code FROM diffusion.zonage_zone)
      SELECT 'en trop' AS sens, x.* FROM (SELECT * FROM zz EXCEPT SELECT * FROM pub) x
      UNION ALL SELECT 'manquante', x.* FROM (SELECT * FROM pub EXCEPT SELECT * FROM zz) x`)
  ).rows
  for (const e of ecarts.slice(0, 10)) console.log(`  ✗ ${e.sens} : ${e.code_source} ${e.code}`)
  const parType = (
    await client.query(`SELECT t.id_type, t.nb_zones,
        (SELECT count(DISTINCT p.zone_id_area) FROM diffusion.obs_zone_publique p WHERE p.zone_type_code = t.code_source)::int AS attendu
        FROM diffusion.zonage_type t ORDER BY t.id_type`)
  ).rows
  const comptes = parType.map((r) => `${r.id_type} ${r.nb_zones}`).join(', ')
  // Stories backlog-territoires-7 et 8 (D7-2, D8T-1) : le registre porte aussi les grilles et les
  // types du catalogue que la source porte en au moins deux zones (blocs `types-grilles` et
  // `types-catalogue`), sans qu'ils soient au profil. Seuls les historiques doivent avoir des
  // zones publiées.
  const inscriptibles = [...TYPES_GRILLES, ...TYPES_CATALOGUE]
  const grillesAttendues = (
    await client.query(`SELECT g.id_type FROM unnest($1::text[], $2::text[]) AS g (id_type, code_source)
        WHERE (SELECT count(*) FROM (SELECT 1 FROM zonage.source_zone s WHERE s.code_source = g.code_source LIMIT 2) deux) >= 2
        ORDER BY 1`, [inscriptibles.map((t) => t.id_type), inscriptibles.map((t) => t.code_source)])
  ).rows.map((r) => r.id_type as string)
  const attendus = [...TYPES_HISTORIQUES.map((t) => t.id_type), ...grillesAttendues].sort()
  const obtenus = parType.map((r) => r.id_type as string).sort()
  const historiques = new Set(TYPES_HISTORIQUES.map((t) => t.id_type))
  etape(
    JSON.stringify(obtenus) === JSON.stringify(attendus) && grillesAttendues.length < inscriptibles.length,
    `AC2 (grilles) ${adaptateur} : registre publié = 7 historiques + grilles et types du catalogue que la source porte en deux zones ou plus (${grillesAttendues.join(', ')}), aucune autre (obtenu : ${obtenus.join(', ')})`,
  )
  etape(
    ecarts.length === 0 && JSON.stringify(obtenus) === JSON.stringify(attendus) && parType.every((r) => r.nb_zones === r.attendu) &&
      (adaptateur === 'mdv' || parType.filter((r) => historiques.has(r.id_type)).every((r) => r.nb_zones > 0)),
    `AC3 (a) ${adaptateur} : zones de zonage_zone = zones de obs_zone_publique pour les ${parType.length} types, nb_zones juste (${comptes}), ${ecarts.length} écart(s)`,
  )

  const source = adaptateur === 'web'
    ? `SELECT a.id_area AS id_zone, t.type_code::text AS code_source, a.area_code::text AS code, a.area_name::text AS libelle, a.geom
         FROM ref_geo.l_areas a JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type`
    : `SELECT a.id_area::integer AS id_zone, a.type_code AS code_source, a.area_code AS code, a.area_name AS libelle,
              ST_Transform(a.geom, 2154) AS geom FROM mdv.ref_geo a`
  const r = (
    await client.query(`WITH s AS (${source})
      SELECT count(*) FILTER (WHERE s.id_zone IS NULL) AS sans_source,
             count(*) FILTER (WHERE s.code_source IS DISTINCT FROM z.code_source OR s.code IS DISTINCT FROM z.code) AS code,
             count(*) FILTER (WHERE s.libelle IS DISTINCT FROM z.libelle) AS libelle,
             count(*) FILTER (WHERE ST_AsBinary(s.geom) IS DISTINCT FROM ST_AsBinary(z.geom)) AS geom,
             count(*) FILTER (WHERE ST_AsBinary(z.geom_cadrage) IS DISTINCT FROM ST_AsBinary(z.geom)) AS cadrage,
             count(*) AS zones
        FROM diffusion.zonage_zone z LEFT JOIN s ON s.id_zone = z.id_zone`)
  ).rows[0]
  const nomSource = adaptateur === 'web' ? 'ref_geo.l_areas' : 'mdv.ref_geo'
  etape(
    r.zones !== '0' && r.sans_source === '0' && r.code === '0' && r.libelle === '0' && r.geom === '0' && r.cadrage === '0',
    `AC3 (b) ${adaptateur} : ${r.zones} zones, code, libellé et géométrie égaux à ${nomSource} (écarts : ${r.sans_source} sans source, ${r.code} code, ${r.libelle} libellé, ${r.geom} géométrie), geom_cadrage = geom (${r.cadrage} écart)`,
  )
}

/**
 * AC4, D-T5 et D1-5 en négatif : une commune témoin qui ne porte qu'une observation non diffusée
 * (`non_declaree`) a un lien dans la source, et n'est pas publiée. Dans une transaction annulée.
 * Le témoin est un disque de 1 m autour de l'observation : trop petit pour recevoir une dilution
 * (seuil d'un hectare) ou pour devenir l'unité d'une autre observation.
 */
export async function verifierTemoinNonDiffuse(
  client: Client,
  etape: Etape,
  adaptateur: Adaptateur,
  construire: (generation: string) => Promise<unknown>,
): Promise<void> {
  const obs = (
    await client.query(`SELECT o.id_synthese FROM sensi.obs_sensibilite o JOIN sensi.source_obs s USING (id_synthese)
       WHERE o.sensi_origine = 'non_declaree' AND s.geom IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM sensi.source_obs s2 WHERE s2.id_synthese <> s.id_synthese AND ST_DWithin(s2.geom, s.geom, 5))
       ORDER BY o.id_synthese LIMIT 1`)
  ).rows[0]?.id_synthese as number | undefined
  if (obs === undefined) {
    etape(false, `AC4 (zonage) ${adaptateur} : aucune observation non déclarée isolée dans la fixture, le témoin est impossible`)
    return
  }
  const servie = await scalaire(client, 'SELECT DISTINCT generation FROM diffusion.obs_diffusion')
  const disque = 'ST_Multi(ST_Buffer(ST_PointOnSurface(s.geom), 1))'
  await client.query('BEGIN')
  try {
    if (adaptateur === 'web') {
      const id = (await client.query(`INSERT INTO ref_geo.l_areas (id_area, id_type, area_name, area_code, geom, enable)
          SELECT (SELECT max(id_area) + 1 FROM ref_geo.l_areas), t.id_type, 'Commune témoin', 'J-TEMOIN', ${disque}, true
            FROM ref_geo.bib_areas_types t, sensi.source_obs s WHERE t.type_code = 'COM' AND s.id_synthese = $1
          RETURNING id_area`, [obs])).rows[0].id_area
      await client.query('INSERT INTO gn_synthese.cor_area_synthese (id_synthese, id_area) VALUES ($1, $2)', [obs, id])
    } else {
      const id = (await client.query(`INSERT INTO mdv.ref_geo (id_area, type_code, area_code, area_name, geom)
          SELECT (SELECT max(id_area) + 1 FROM mdv.ref_geo), 'COM', 'J-TEMOIN', 'Commune témoin', ST_Transform(${disque}, 4326)
            FROM sensi.source_obs s WHERE s.id_synthese = $1
          RETURNING id_area`, [obs])).rows[0].id_area
      await client.query('INSERT INTO mdv.cor_obs_areas (obs_id, area_id) VALUES ($1, $2)', [obs, id])
    }
    await construire('fixture-temoin')
    const r = (await client.query(`SELECT
        (SELECT count(*) FROM zonage.source_lien WHERE code_source = 'COM' AND code = 'J-TEMOIN') AS liens,
        (SELECT count(*) FROM diffusion.zonage_zone WHERE code_source = 'COM' AND code = 'J-TEMOIN') AS publiee,
        (SELECT sensi_origine FROM sensi.obs_sensibilite WHERE id_synthese = $1) AS origine,
        (SELECT count(*) FROM diffusion.zonage_zone z
          WHERE NOT EXISTS (SELECT 1 FROM diffusion.obs_zone_publique p WHERE p.zone_id_area = z.id_zone)) AS sans_lien_public`, [obs])).rows[0]
    etape(
      r.liens === '1' && r.publiee === '0' && r.origine === 'non_declaree' && r.sans_lien_public === '0',
      `AC4 (zonage) ${adaptateur} : commune témoin de l'observation ${obs} (${r.origine}) liée dans zonage.source_lien (${r.liens}), absente de zonage_zone (${r.publiee}), ${r.sans_lien_public} zone publiée sans lien public`,
    )
  } finally {
    await client.query('ROLLBACK')
  }
  etape(
    (await scalaire(client, 'SELECT DISTINCT generation FROM diffusion.obs_diffusion')) === servie &&
      (await scalaire(client, `SELECT count(*) FROM zonage.source_zone WHERE code = 'J-TEMOIN'`)) === '0',
    `AC4 (zonage) ${adaptateur} : transaction annulée, couche ${String(servie)} et source intactes`,
  )
}

/**
 * Les relations du contrat zonage, celles où aucune colonne `enable` ne doit paraître (AC5 ; le
 * rattachement de la story `backlog-territoires-2` y ajoute ses cinq relations).
 */
export const RELATIONS_ZONAGE = [
  ['zonage', 'source_zone'],
  ['zonage', 'source_lien'],
  ['zonage', 'source_obs_geom'],
  ['zonage', 'type'],
  ['zonage', 'lien'],
  ['zonage', 'profil_rattachement'],
  ['zonage', 'lien_calcule'],
  ['zonage', 'rattachement'],
  // Les tables publiées, sous les vues de `diffusion` (story backlog-territoires-4, D4-12).
  ['zonage', 'publie_type'],
  ['zonage', 'publie_zone'],
  ['zonage', 'publie_couverture'],
  ['zonage', 'publie_part_hors_liens'],
  ['diffusion', 'zonage_type'],
  ['diffusion', 'zonage_zone'],
  ['diffusion', 'zonage_couverture'],
  ['diffusion', 'zonage_part_hors_liens'],
] as const

/** AC5, D-T4 : aucune colonne `enable`, ni dérivée, dans le contrat zonage. */
export async function verifierSansEnable(client: Client, etape: Etape): Promise<void> {
  const r = (
    await client.query(`SELECT count(DISTINCT c.table_schema || '.' || c.table_name) AS relations,
        coalesce(string_agg(c.table_schema || '.' || c.table_name || '.' || c.column_name, ', ')
          FILTER (WHERE c.column_name ILIKE '%enable%'), '') AS fautives
        FROM information_schema.columns c
        JOIN jsonb_to_recordset($1::jsonb) AS x(s text, t text) ON x.s = c.table_schema AND x.t = c.table_name`,
      [JSON.stringify(RELATIONS_ZONAGE.map(([s, t]) => ({ s, t })))])
  ).rows[0]
  etape(
    Number(r.relations) === RELATIONS_ZONAGE.length && r.fautives === '',
    `AC5 (zonage) aucune colonne enable dans les ${r.relations} relations du contrat${r.fautives ? ` (trouvées : ${r.fautives})` : ''}`,
  )
}

/** Empreinte du zonage, hors génération et hors clé de jointure (D1-3) : AC1, idempotence. */
export async function empreinteZonage(client: Client): Promise<string> {
  const requetes = [
    'SELECT * FROM zonage.type',
    'SELECT id_type, code_source, libelle, libelle_singulier, famille, provenance, nb_zones FROM diffusion.zonage_type',
    `SELECT code_source, code, libelle, ST_AsText(geom), ST_AsText(geom_cadrage), provenance, round(part_emprise::numeric, 9)
       FROM diffusion.zonage_zone`,
  ]
  const h = createHash('sha256')
  for (const sql of requetes) {
    const lignes = (await client.query(`SELECT t::text AS l FROM (${sql}) t ORDER BY 1`)).rows.map((r) => r.l as string)
    h.update(lignes.join('\n') + '\n--\n')
  }
  return h.digest('hex')
}

/**
 * AC3 (c), après la bascule des VMs : chaque `(code, nom)` des six VMs zonales est une zone publiée
 * de son type, et le nom est le libellé, sauf pour les mailles, dont la VM porte le code comme nom
 * (`scripts/create_web_mv_mailles.sql`) : l'écart est compté et cité, pas corrigé.
 */
export async function verifierVmsContreZonage(client: Client, etape: Etape): Promise<void> {
  for (const t of TYPES_HISTORIQUES) {
    const config = TERRITOIRE_CONFIG[t.id_type]!
    const vm = `web.${config.vm.split('.').pop()}`
    const filtre = config.typeCol ? `WHERE v.${config.typeCol} = $2` : ''
    const params = config.typeCol ? [t.code_source, config.typeVal] : [t.code_source]
    const r = (
      await client.query(`WITH v AS (SELECT DISTINCT v.${config.codeCol}::text AS code, v.${config.nomCol}::text AS nom FROM ${vm} v ${filtre})
        SELECT count(*) AS zones,
               count(*) FILTER (WHERE z.code IS NULL) AS absentes,
               count(*) FILTER (WHERE z.code IS NOT NULL AND v.nom IS DISTINCT FROM z.libelle) AS noms_differents,
               min(v.nom || ' / ' || z.libelle) FILTER (WHERE v.nom IS DISTINCT FROM z.libelle) AS exemple
          FROM v LEFT JOIN diffusion.zonage_zone z ON z.code_source = $1 AND z.code = v.code`, params)
    ).rows[0]
    const ecartTolere = t.id_type === 'mailles'
    etape(
      r.zones !== '0' && r.absentes === '0' && (ecartTolere || r.noms_differents === '0'),
      `AC3 (c) ${vm}${config.typeVal ? ` (${config.typeVal})` : ''} : ${r.zones} zones, ${r.absentes} absente(s) du zonage publié, ` +
        `${r.noms_differents} nom(s) différent(s) du libellé${ecartTolere && r.noms_differents !== '0' ? ` (écart connu, la VM porte le code : ${r.exemple})` : ''}`,
    )
  }
}
