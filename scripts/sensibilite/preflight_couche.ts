// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Pré-vol de la couche de diffusion (story `backlog-sensibilite-3`, tâche 0).
 *
 *   npx tsx scripts/sensibilite/preflight_couche.ts [--cible-env .env.local] [--sortie <dossier>]
 *                                                   [--mesures M1,M4,...] [--seuil-m2 10000]
 *
 * Mesure, sur une base GeoNature servie, ce que la couche de diffusion changera AVANT qu'elle
 * existe : unités de diffusion, dilution, pertes du niveau 3, liserés, escalades, grain effectif,
 * coût. Rejouable par tout gestionnaire de données sur sa propre base (lecture de
 * `gn_synthese`, `ref_geo`, `taxonomie`, `ref_nomenclatures`).
 *
 * N'écrit RIEN de persistant. Les calculs intermédiaires vivent dans des tables temporaires de
 * session (`pg_temp`), détruites à la déconnexion. Garde-fou : chaque instruction passe par
 * `executer()`, qui refuse tout ce qui n'est pas `SELECT`, `WITH`, `EXPLAIN`, `SET`,
 * `SHOW`, `CREATE TEMP TABLE`, `CREATE INDEX` sur une table temporaire ou `ANALYZE` d'une table
 * temporaire. (`BEGIN READ ONLY` refuse aussi les tables temporaires : mesuré le 2026-10-07.)
 *
 * Contexte d'exécution écrit en tête de chaque rapport : base, versions, `jit`, `work_mem`, lieu
 * d'exécution (poste via tunnel SSH), heure. ⚠️ `SET jit = off` en tête : sur certains serveurs, un plan
 * au-delà de 500 k lignes avec PostGIS fait planter la connexion.
 *
 * Hypothèses du prototype (celles de la couche, story 3) :
 *   - grain du niveau par la correspondance SINP (`src/lib/sensibilite/correspondance.ts`) ;
 *   - unité = la plus petite cellule ACTIVE (`enable`) du premier grain ≥ plancher qui contient la
 *     géométrie élargie de sa précision ; un point se teste par la distance au bord, sans buffer ;
 *   - sources sans niveau (lot SiRF, `id_source` 9001 sur la démo) : non diffusées, faute de
 *     déclaration (D-R5) ; leur effet est chiffré à part.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'
import { argument, connecter, lireBase } from './moteur/connexion'
import { CORRESPONDANCE_SINP, GRAINS } from '../../src/lib/sensibilite/correspondance'

const RACINE = path.resolve(__dirname, '..', '..')

/** Types de zone publics de l'application (`geom_simplified`, `home_aggregates`). */
export const TYPES_ZONE_PUBLICS = ['COM', 'EPCI', 'ZNIEFF1', 'ENS', 'PNR', 'RNN', 'M10']
/** Type de zone de l'unité de chaque grain dilué ou contenu (adaptateur `web`). */
export const TYPE_UNITE: Record<string, string> = { commune: 'COM', maille5: 'M5', maille10: 'M10', departement: 'DEP' }

const INSTRUCTION_PERMISE =
  /^\s*(SELECT|WITH|EXPLAIN|SET|SHOW|ANALYZE\s+pg_temp\.|CREATE\s+TEMP(ORARY)?\s+TABLE|CREATE\s+INDEX\s+\w*\s*ON\s+pg_temp\.)/i

export function instructionPermise(sql: string): boolean {
  const sansCommentaire = sql.replace(/--[^\n]*\n/g, '\n').trim()
  if (sansCommentaire.includes(';')) return false // une instruction à la fois
  return INSTRUCTION_PERMISE.test(sansCommentaire)
}

interface Etape {
  nom: string
  ms: number
  lignes: number | null
}

const journal: Etape[] = []

async function executer<T extends Record<string, unknown> = Record<string, unknown>>(
  c: Client,
  nom: string,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (!instructionPermise(sql)) throw new Error(`Instruction refusée par le garde-fou de lecture (${nom}).`)
  const t0 = Date.now()
  const r = await c.query(sql, params)
  const ms = Date.now() - t0
  journal.push({ nom, ms, lignes: r.rowCount })
  console.log(`  ${nom} : ${(ms / 1000).toFixed(1)} s${r.rowCount !== null ? `, ${r.rowCount} lignes` : ''}`)
  return r.rows as T[]
}

const correspondanceValues = () =>
  [...CORRESPONDANCE_SINP.entries()]
    .map(([code, e]) => `('${code}', '${e.grain}', ${GRAINS.indexOf(e.grain)})`)
    .join(', ')

/** Tables temporaires communes : nomenclatures, unités, observations sensibles, unité de chacune. */
async function preparer(c: Client): Promise<void> {
  console.log('\nPréparation (tables temporaires)')
  await executer(c, 'niveaux', `CREATE TEMP TABLE sp_niveau AS
    SELECT tn.id_nomenclature, tn.cd_nomenclature::text AS code, c.grain, c.rang
      FROM ref_nomenclatures.t_nomenclatures tn
      JOIN ref_nomenclatures.bib_nomenclatures_types bt ON bt.id_type = tn.id_type AND bt.mnemonique = 'SENSIBILITE'
      LEFT JOIN (VALUES ${correspondanceValues()}) AS c (code, grain, rang) ON c.code = tn.cd_nomenclature`)
  await executer(c, 'unités candidates', `CREATE TEMP TABLE sp_unite_cand AS
    SELECT a.id_area, a.area_code, g.grain, g.rang, a.geom, ST_Area(a.geom) AS aire
      FROM ref_geo.l_areas a
      JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type
      JOIN (VALUES ${Object.entries(TYPE_UNITE)
        .map(([g, t]) => `('${t}', '${g}', ${GRAINS.indexOf(g as (typeof GRAINS)[number])})`)
        .join(', ')}) AS g (type_code, grain, rang) ON g.type_code = t.type_code
     WHERE a.enable`)
  await executer(c, 'index unités', 'CREATE INDEX ON pg_temp.sp_unite_cand USING gist (geom)')
  await executer(c, 'analyse unités', 'ANALYZE pg_temp.sp_unite_cand')
  // Observations à niveau sensible (hors 0 et hors 4), toutes sources : celles qui reçoivent une unité.
  await executer(c, 'observations sensibles', `CREATE TEMP TABLE sp_sens AS
    SELECT s.id_synthese, s.id_source, tref.cd_nom AS cd_ref, n.code, n.grain AS grain_niveau, n.rang AS rang_niveau,
           s.the_geom_local AS geom, GREATEST(COALESCE(s."precision", 0), 0) AS prec,
           GeometryType(s.the_geom_local) = 'POINT' AS ponctuel
      FROM gn_synthese.synthese s
      JOIN sp_niveau n ON n.id_nomenclature = s.id_nomenclature_sensitivity
      JOIN taxonomie.taxref t ON t.cd_nom = s.cd_nom
      JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
     WHERE n.rang BETWEEN 1 AND 4`)
  await executer(c, 'analyse sensibles', 'ANALYZE pg_temp.sp_sens')
  // L'unité : premier grain ≥ plancher, plus petite cellule qui contient (point : distance au bord).
  await executer(c, 'unité de chaque observation', `CREATE TEMP TABLE sp_unite AS
    SELECT DISTINCT ON (o.id_synthese) o.id_synthese, u.id_area AS unite, u.grain, u.rang
      FROM sp_sens o
      JOIN sp_unite_cand u ON u.rang >= o.rang_niveau
       AND u.geom ~ ST_Expand(o.geom, o.prec)
       AND CASE WHEN o.ponctuel
                THEN ST_Contains(u.geom, o.geom)
                     AND (o.prec = 0 OR NOT ST_DWithin(o.geom, ST_Boundary(u.geom), o.prec))
                ELSE ST_Covers(u.geom, CASE WHEN o.prec > 0 THEN ST_Buffer(o.geom, o.prec) ELSE o.geom END)
           END
     ORDER BY o.id_synthese, u.rang, u.aire, u.area_code`)
  await executer(c, 'analyse unités choisies', 'ANALYZE pg_temp.sp_unite')
}

/** Zones publiques actives et appariement unité × zone, au seuil de surface donné (m²). */
async function preparerUniteZone(c: Client, seuilM2: number): Promise<void> {
  console.log(`\nUnité × zone (seuil ${seuilM2} m²)`)
  await executer(c, 'zones publiques', `CREATE TEMP TABLE sp_zone AS
    SELECT a.id_area, t.type_code, a.area_code, a.geom
      FROM ref_geo.l_areas a JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type
     WHERE a.enable AND t.type_code = ANY($1)`, [TYPES_ZONE_PUBLICS])
  await executer(c, 'index zones', 'CREATE INDEX ON pg_temp.sp_zone USING gist (geom)')
  await executer(c, 'analyse zones', 'ANALYZE pg_temp.sp_zone')
  await executer(c, 'unité × zone', `CREATE TEMP TABLE sp_unite_zone AS
    WITH u AS (SELECT DISTINCT x.unite, x.grain FROM sp_unite x)
    SELECT u.unite, u.grain, z.id_area AS zone, z.type_code,
           ST_Covers(z.geom, uc.geom) AS couvre,
           ST_Area(ST_Intersection(z.geom, uc.geom)) AS surface_commune
      FROM u
      JOIN sp_unite_cand uc ON uc.id_area = u.unite
      JOIN sp_zone z ON ST_Intersects(z.geom, uc.geom) AND NOT ST_Touches(z.geom, uc.geom)`)
  await executer(c, 'analyse unité × zone', 'ANALYZE pg_temp.sp_unite_zone')
  await executer(c, 'zones diluées', `CREATE TEMP TABLE sp_dilue AS
    SELECT uz.type_code, uz.zone, o.cd_ref, count(*)::int AS nb_obs
      FROM sp_sens o
      JOIN sp_unite u ON u.id_synthese = o.id_synthese
      JOIN sp_unite_zone uz ON uz.unite = u.unite
     WHERE CASE WHEN u.grain = 'departement' THEN uz.couvre ELSE uz.surface_commune >= $1 END
     GROUP BY 1, 2, 3`, [seuilM2])
}

/** Présences actuelles par (type, zone, taxon), ventilées par catégorie d'observation. */
async function preparerExact(c: Client, sourcesSansNiveau: number[]): Promise<void> {
  console.log('\nPrésences actuelles (cor_area_synthese, 7 types publics)')
  await executer(c, 'work_mem', "SET work_mem = '256MB'")
  await executer(c, 'présences actuelles', `CREATE TEMP TABLE sp_exact AS
    SELECT t.type_code, c.id_area AS zone, tref.cd_nom AS cd_ref,
           count(*) FILTER (WHERE s.id_source = ANY($2) )::int AS n_sans_niveau,
           count(*) FILTER (WHERE NOT s.id_source = ANY($2) AND n.code = '0')::int AS n_libre,
           count(*) FILTER (WHERE NOT s.id_source = ANY($2) AND n.rang BETWEEN 1 AND 3)::int AS n_dilue,
           count(*) FILTER (WHERE NOT s.id_source = ANY($2) AND n.rang = 4)::int AS n_dep,
           count(*) FILTER (WHERE NOT s.id_source = ANY($2) AND (n.rang IS NULL OR n.rang = 5))::int AS n_exclu
      FROM gn_synthese.cor_area_synthese c
      JOIN ref_geo.l_areas a ON a.id_area = c.id_area
      JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type AND t.type_code = ANY($1)
      JOIN gn_synthese.synthese s ON s.id_synthese = c.id_synthese
      LEFT JOIN sp_niveau n ON n.id_nomenclature = s.id_nomenclature_sensitivity
      JOIN taxonomie.taxref tx ON tx.cd_nom = s.cd_nom
      JOIN taxonomie.taxref tref ON tref.cd_nom = tx.cd_ref
     GROUP BY 1, 2, 3`, [TYPES_ZONE_PUBLICS, sourcesSansNiveau])
  await executer(c, 'analyse présences', 'ANALYZE pg_temp.sp_exact')
}

type Rapport = Record<string, unknown>

async function contexte(c: Client, base: string): Promise<Rapport> {
  const [v] = await executer(c, 'contexte', `SELECT current_database() AS base, current_user AS role, version() AS postgres,
      postgis_lib_version() AS postgis, current_setting('jit') AS jit, current_setting('work_mem') AS work_mem,
      current_setting('max_parallel_workers_per_gather') AS parallele, now()::text AS heure,
      (SELECT temp_bytes FROM pg_stat_database WHERE datname = current_database()) AS temp_bytes_avant`)
  return { ...v, lieu: `poste de développement, tunnel SSH vers ${base}`, pages_cache: 'à chaud après la première étape' }
}

async function m3(c: Client): Promise<Rapport> {
  console.log('\nM3 : niveaux par source')
  const parSource = await executer(c, 'niveaux par source', `SELECT s.id_source, COALESCE(n.code, 'vide') AS niveau, count(*)::int AS n
      FROM gn_synthese.synthese s LEFT JOIN sp_niveau n ON n.id_nomenclature = s.id_nomenclature_sensitivity
     GROUP BY 1, 2 ORDER BY 1, 2`)
  const sansNiveau = await executer(c, 'sources sans niveau', `SELECT s.id_source, count(*)::int AS n,
      count(*) FILTER (WHERE s.id_nomenclature_bio_status IS NULL)::int AS statut_bio_vide,
      count(*) FILTER (WHERE s.id_nomenclature_behaviour IS NULL)::int AS comportement_vide,
      count(*) FILTER (WHERE s.id_nomenclature_obs_technique IS NULL)::int AS meth_obs_vide
      FROM gn_synthese.synthese s WHERE s.id_nomenclature_sensitivity IS NULL GROUP BY 1`)
  const herons = await executer(c, 'Héron cendré et Grande Aigrette', `WITH tx AS (
      SELECT cd_nom AS cd_ref, lb_nom FROM taxonomie.taxref WHERE cd_nom = cd_ref AND lb_nom IN ('Ardea cinerea', 'Ardea alba'))
    SELECT tx.lb_nom, tx.cd_ref, (s.id_nomenclature_sensitivity IS NULL) AS sans_niveau, COALESCE(n.code, 'vide') AS niveau, count(*)::int AS n
      FROM tx JOIN taxonomie.taxref t ON t.cd_ref = tx.cd_ref
      JOIN gn_synthese.synthese s ON s.cd_nom = t.cd_nom
      LEFT JOIN sp_niveau n ON n.id_nomenclature = s.id_nomenclature_sensitivity
     GROUP BY 1, 2, 3, 4 ORDER BY 1, 3, 4`)
  return { par_source: parSource, sources_sans_niveau: sansNiveau, herons }
}

async function m4(c: Client): Promise<Rapport> {
  console.log('\nM4 : liserés commune × maille')
  const paires = (grille: string) => `
    WITH m AS (SELECT a.id_area, a.geom, ST_Area(a.geom) AS aire FROM ref_geo.l_areas a
                 JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type WHERE t.type_code = '${grille}' AND a.enable),
         k AS (SELECT a.id_area, a.geom, ST_Area(a.geom) AS aire FROM ref_geo.l_areas a
                 JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type WHERE t.type_code = 'COM' AND a.enable),
         x AS (SELECT m.id_area AS maille, k.id_area AS commune, k.aire AS aire_commune, m.aire AS aire_maille,
                      ST_Area(ST_Intersection(m.geom, k.geom)) AS s
                 FROM m JOIN k ON ST_Intersects(m.geom, k.geom) AND NOT ST_Touches(m.geom, k.geom))`
  const resultats: Rapport = {}
  for (const grille of ['M10', 'M5']) {
    const [dist] = await executer(c, `surfaces commune × ${grille}`, `${paires(grille)}
      SELECT count(*)::int AS paires,
             count(*) FILTER (WHERE s = 0)::int AS surface_nulle,
             count(*) FILTER (WHERE s > 0 AND s < 100)::int AS moins_100m2,
             count(*) FILTER (WHERE s < 10000)::int AS moins_1ha,
             count(*) FILTER (WHERE s < 0.01 * aire_commune)::int AS moins_1pct_commune,
             count(*) FILTER (WHERE s < 0.01 * aire_maille)::int AS moins_1pct_maille,
             percentile_disc(ARRAY[0.01, 0.05, 0.1, 0.5]) WITHIN GROUP (ORDER BY s) AS quantiles_m2
        FROM x`)
    const parSeuil = await executer(c, `communes par ${grille} selon le seuil`, `${paires(grille)},
           n AS (SELECT maille,
                        count(*) AS tout,
                        count(*) FILTER (WHERE s >= 10000) AS un_ha,
                        count(*) FILTER (WHERE s >= 0.01 * aire_commune) AS un_pct_commune,
                        count(*) FILTER (WHERE s >= 10000 OR s >= 0.01 * aire_commune) AS un_ha_ou_1pct
                   FROM x GROUP BY 1)
      SELECT seuil, round(avg(v), 2) AS moyenne, percentile_disc(0.5) WITHIN GROUP (ORDER BY v) AS mediane, max(v) AS max
        FROM n, LATERAL (VALUES ('intérieurs', tout), ('1 ha', un_ha), ('1 % commune', un_pct_commune), ('1 ha ou 1 %', un_ha_ou_1pct)) AS v (seuil, v)
       GROUP BY 1 ORDER BY 1`)
    resultats[grille] = { distribution: dist, communes_par_maille: parSeuil }
  }
  return resultats
}

async function m7(c: Client): Promise<Rapport> {
  console.log('\nM7 : escalades')
  const bilan = await executer(c, 'bilan des escalades', `SELECT o.code AS niveau, o.grain_niveau, COALESCE(u.grain, 'non_diffuse') AS grain_final,
        o.ponctuel, count(*)::int AS n
      FROM sp_sens o LEFT JOIN sp_unite u USING (id_synthese)
     GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4`)
  const parTaxon = await executer(c, 'escalades par taxon', `SELECT o.cd_ref, t.lb_nom, count(*)::int AS escalades,
        count(*) FILTER (WHERE u.id_synthese IS NULL)::int AS non_diffusees
      FROM sp_sens o LEFT JOIN sp_unite u USING (id_synthese) JOIN taxonomie.taxref t ON t.cd_nom = o.cd_ref
     WHERE u.id_synthese IS NULL OR u.rang > o.rang_niveau
     GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 25`)
  const parCommune = await executer(c, 'escalades par commune', `SELECT a.area_name AS commune, a.area_code, count(DISTINCT o.id_synthese)::int AS escalades
      FROM sp_sens o LEFT JOIN sp_unite u USING (id_synthese)
      JOIN gn_synthese.cor_area_synthese c ON c.id_synthese = o.id_synthese
      JOIN ref_geo.l_areas a ON a.id_area = c.id_area
      JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type AND t.type_code = 'COM'
     WHERE u.id_synthese IS NULL OR u.rang > o.rang_niveau
     GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 25`)
  const motifs = await executer(c, 'escalades : motif géométrique', `SELECT o.grain_niveau,
        CASE WHEN o.ponctuel AND o.prec > 0 THEN 'point, précision > 0'
             WHEN o.ponctuel THEN 'point, précision nulle'
             ELSE 'non ponctuel' END AS forme,
        count(*)::int AS escalades
      FROM sp_sens o LEFT JOIN sp_unite u USING (id_synthese)
     WHERE u.id_synthese IS NULL OR u.rang > o.rang_niveau
     GROUP BY 1, 2 ORDER BY 1, 2`)
  // Une observation non diffusée faute d'unité active était-elle dans le territoire servi ?
  const dansLeTerritoire = await executer(c, 'non diffusées : dans le territoire ?', `SELECT o.grain_niveau,
        count(*)::int AS non_diffusees,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM gn_synthese.cor_area_synthese c
            JOIN ref_geo.l_areas a ON a.id_area = c.id_area
            JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type AND t.type_code = 'COM'
           WHERE c.id_synthese = o.id_synthese))::int AS rattachees_a_une_commune_active
      FROM sp_sens o LEFT JOIN sp_unite u USING (id_synthese)
     WHERE u.id_synthese IS NULL GROUP BY 1 ORDER BY 1`)
  return { bilan, motifs, non_diffusees_dans_le_territoire: dansLeTerritoire, par_taxon: parTaxon, par_commune: parCommune }
}

async function m2(c: Client): Promise<Rapport> {
  console.log('\nM2 : pertes')
  const depContenu = await executer(c, 'zone publique qui contient un département', `SELECT t.type_code, a.area_code, d.area_code AS departement
      FROM ref_geo.l_areas a JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type AND t.type_code = ANY($1)
      JOIN sp_unite_cand d ON d.grain = 'departement' AND ST_Covers(a.geom, d.geom)
     WHERE a.enable`, [TYPES_ZONE_PUBLICS])
  const pertes = await executer(c, 'pertes par type', `WITH e AS (SELECT * FROM sp_exact),
      d AS (SELECT type_code, zone, cd_ref FROM sp_dilue)
    SELECT e.type_code,
      count(*) FILTER (WHERE e.n_dep > 0 AND e.n_libre = 0 AND e.n_dilue = 0)::int AS presences_perdues_niveau3,
      count(DISTINCT e.zone) FILTER (WHERE e.n_dep > 0 AND e.n_libre = 0 AND e.n_dilue = 0)::int AS zones_touchees_niveau3,
      count(*) FILTER (WHERE e.n_dilue > 0 AND e.n_libre = 0 AND d.cd_ref IS NULL)::int AS presences_diluees_perdues,
      count(*) FILTER (WHERE e.n_sans_niveau > 0 AND e.n_libre = 0 AND e.n_dilue = 0 AND e.n_dep = 0 AND d.cd_ref IS NULL)::int AS presences_perdues_sans_niveau,
      count(*)::int AS presences_avant
      FROM e LEFT JOIN d ON d.type_code = e.type_code AND d.zone = e.zone AND d.cd_ref = e.cd_ref
     GROUP BY 1 ORDER BY 1`)
  return { zones_publiques_contenant_un_departement: depContenu, pertes_par_type: pertes }
}

async function m1m5m6(c: Client): Promise<Rapport> {
  console.log('\nM1, M5, M6 : dilution, présences mixtes, inflation')
  await executer(c, 'avant et après', `CREATE TEMP TABLE sp_avant_apres AS
    SELECT COALESCE(e.type_code, d.type_code) AS type_code, COALESCE(e.zone, d.zone) AS zone, COALESCE(e.cd_ref, d.cd_ref) AS cd_ref,
           COALESCE(e.n_libre + e.n_dilue + e.n_dep + e.n_exclu + e.n_sans_niveau, 0) AS avant,
           COALESCE(e.n_libre + e.n_dilue + e.n_dep + e.n_exclu, 0) AS avant_hors_sans_niveau,
           COALESCE(e.n_libre, 0) AS apres_exact,
           COALESCE(d.nb_obs, 0) AS apres_dilue
      FROM sp_exact e FULL JOIN sp_dilue d ON d.type_code = e.type_code AND d.zone = e.zone AND d.cd_ref = e.cd_ref`)
  await executer(c, 'analyse avant/après', 'ANALYZE pg_temp.sp_avant_apres')
  const m1 = await executer(c, 'M1 gains par type', `WITH z AS (
      SELECT type_code, zone,
             count(*) FILTER (WHERE apres_dilue > 0 AND avant = 0) AS gagnees,
             count(*) FILTER (WHERE apres_dilue > 0 AND apres_exact = 0) AS a_la_maille_seule,
             count(*) FILTER (WHERE apres_dilue > 0 OR apres_exact > 0) AS richesse_apres
        FROM sp_avant_apres GROUP BY 1, 2)
    SELECT type_code, count(*)::int AS zones,
           count(*) FILTER (WHERE gagnees > 0)::int AS zones_qui_gagnent,
           percentile_disc(0.5) WITHIN GROUP (ORDER BY gagnees) AS gain_median,
           percentile_disc(0.9) WITHIN GROUP (ORDER BY gagnees) AS gain_p90,
           max(gagnees) AS gain_max,
           round(100.0 * sum(a_la_maille_seule) / NULLIF(sum(richesse_apres), 0), 2) AS pct_richesse_a_la_maille_seule,
           percentile_disc(0.5) WITHIN GROUP (ORDER BY 100.0 * a_la_maille_seule / NULLIF(richesse_apres, 0)) AS pct_median_par_zone,
           percentile_disc(0.9) WITHIN GROUP (ORDER BY 100.0 * a_la_maille_seule / NULLIF(richesse_apres, 0)) AS pct_p90_par_zone
      FROM z GROUP BY 1 ORDER BY 1`)
  const m5 = await executer(c, 'M5 deux niveaux d’un même taxon', `SELECT type_code,
        count(*) FILTER (WHERE apres_exact > 0 AND apres_dilue = 0)::int AS precis_seul,
        count(*) FILTER (WHERE apres_exact = 0 AND apres_dilue > 0)::int AS maille_seule,
        count(*) FILTER (WHERE apres_exact > 0 AND apres_dilue > 0)::int AS les_deux
      FROM sp_avant_apres GROUP BY 1 ORDER BY 1`)
  const m6 = await executer(c, 'M6 inflation de nb_obs', `SELECT type_code,
        sum(avant)::bigint AS nb_obs_avant, sum(avant_hors_sans_niveau)::bigint AS nb_obs_avant_hors_sans_niveau,
        sum(apres_exact)::bigint AS nb_obs_apres_exact, sum(apres_dilue)::bigint AS nb_obs_apres_dilue,
        round(100.0 * sum(apres_exact + apres_dilue) / NULLIF(sum(avant_hors_sans_niveau), 0) - 100, 2) AS variation_pct_hors_sans_niveau
      FROM sp_avant_apres GROUP BY 1 ORDER BY 1`)
  const top10 = await executer(c, 'M6 communes dont le top 10 change', `WITH r AS (
      SELECT zone, cd_ref,
             rank() OVER (PARTITION BY zone ORDER BY avant_hors_sans_niveau DESC, cd_ref) AS r_avant,
             rank() OVER (PARTITION BY zone ORDER BY apres_exact + apres_dilue DESC, cd_ref) AS r_apres
        FROM sp_avant_apres WHERE type_code = 'COM'),
    z AS (SELECT zone,
                 array_agg(cd_ref ORDER BY cd_ref) FILTER (WHERE r_avant <= 10) AS t_avant,
                 array_agg(cd_ref ORDER BY cd_ref) FILTER (WHERE r_apres <= 10) AS t_apres
            FROM r GROUP BY 1)
    SELECT count(*)::int AS communes, count(*) FILTER (WHERE t_avant IS DISTINCT FROM t_apres)::int AS top10_change
      FROM z`)
  return { m1_gains: m1, m5_niveaux_meles: m5, m6_inflation: m6, m6_top10_communes: top10 }
}

async function m8(c: Client, sourcesSansNiveau: number[]): Promise<Rapport> {
  console.log('\nM8 : grain effectif')
  const classes = await executer(c, 'niveau 0 : formes et tailles', `WITH o AS (
      SELECT s.id_synthese, GeometryType(s.the_geom_local) AS forme,
             CASE WHEN GeometryType(s.the_geom_local) IN ('POLYGON', 'MULTIPOLYGON') THEN ST_Area(s.the_geom_local) END AS aire,
             it.cd_nomenclature AS type_info_geo
        FROM gn_synthese.synthese s
        JOIN sp_niveau n ON n.id_nomenclature = s.id_nomenclature_sensitivity AND n.code = '0'
        LEFT JOIN ref_nomenclatures.t_nomenclatures it ON it.id_nomenclature = s.id_nomenclature_info_geo_type
       WHERE NOT s.id_source = ANY($1))
    SELECT forme, COALESCE(type_info_geo, 'vide') AS type_info_geo,
           CASE WHEN aire IS NULL THEN 'sans surface' WHEN aire < 1e6 THEN '< 1 km²' WHEN aire < 2e7 THEN '1 à 20 km²' ELSE '≥ 20 km²' END AS taille,
           count(*)::int AS n
      FROM o GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`, [sourcesSansNiveau])
  const communes = await executer(c, 'niveau 0 : communes rattachées', `WITH k AS (
      SELECT c.id_synthese, count(*) AS n
        FROM gn_synthese.cor_area_synthese c JOIN ref_geo.l_areas a ON a.id_area = c.id_area
        JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type AND t.type_code = 'COM' GROUP BY 1)
    SELECT CASE WHEN GeometryType(s.the_geom_local) = 'POINT' THEN 'point' ELSE 'non ponctuel' END AS forme,
           CASE WHEN k.n IS NULL THEN '0' WHEN k.n = 1 THEN '1' WHEN k.n <= 3 THEN '2 à 3' ELSE '4 et plus' END AS communes,
           count(*)::int AS n
      FROM gn_synthese.synthese s
      JOIN sp_niveau n ON n.id_nomenclature = s.id_nomenclature_sensitivity AND n.code = '0'
      LEFT JOIN k ON k.id_synthese = s.id_synthese
     WHERE NOT s.id_source = ANY($1)
     GROUP BY 1, 2 ORDER BY 1, 2`, [sourcesSansNiveau])
  // Étiquette « à la maille » si le grain effectif s'appliquait : part due aux espèces sensibles.
  const etiquette = await executer(c, 'étiquette : sensibles contre grandes géométries', `WITH g AS (
      SELECT tref.cd_nom AS cd_ref FROM gn_synthese.synthese s
        JOIN sp_niveau n ON n.id_nomenclature = s.id_nomenclature_sensitivity AND n.code = '0'
        JOIN taxonomie.taxref t ON t.cd_nom = s.cd_nom JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
       WHERE NOT s.id_source = ANY($1) AND GeometryType(s.the_geom_local) IN ('POLYGON', 'MULTIPOLYGON')
         AND ST_Area(s.the_geom_local) >= 2e7)
    SELECT (SELECT count(*) FROM g)::int AS obs_libres_grandes,
           (SELECT count(DISTINCT cd_ref) FROM g)::int AS taxons_libres_grands,
           (SELECT count(*) FROM sp_sens WHERE NOT id_source = ANY($1))::int AS obs_sensibles,
           (SELECT count(DISTINCT cd_ref) FROM sp_sens WHERE NOT id_source = ANY($1))::int AS taxons_sensibles,
           (SELECT count(DISTINCT cd_ref) FROM g WHERE cd_ref NOT IN (SELECT cd_ref FROM sp_sens))::int AS taxons_grands_jamais_sensibles`, [sourcesSansNiveau])
  return { formes_et_tailles: classes, communes_rattachees: communes, etiquette }
}

async function m9(c: Client, sourcesSansNiveau: number[], seuilM2: number): Promise<Rapport> {
  console.log('\nM9 : coût')
  const [taille] = await executer(c, 'taille estimée de obs_sensibilite', `SELECT count(*)::bigint AS lignes,
        count(*) FILTER (WHERE n.code = '0' AND NOT s.id_source = ANY($1))::bigint AS lignes_precis,
        pg_size_pretty(sum(48 + 8 * 6 + CASE WHEN n.code = '0' AND NOT s.id_source = ANY($1)
             THEN pg_column_size(s.the_geom_local) + pg_column_size(s.the_geom_point) + COALESCE(pg_column_size(s.place_name), 0)
                  + COALESCE(pg_column_size(s.comment_description), 0) + 16 ELSE 0 END)::bigint) AS taille_estimee
      FROM gn_synthese.synthese s LEFT JOIN sp_niveau n ON n.id_nomenclature = s.id_nomenclature_sensitivity`, [sourcesSansNiveau])
  const [liens] = await executer(c, 'liens exacts à figer', `SELECT count(*)::bigint AS liens_tous_types,
        count(*) FILTER (WHERE t.type_code = ANY($2))::bigint AS liens_types_publics,
        pg_size_pretty((count(*) * 60)::bigint) AS taille_estimee_tous_types,
        pg_size_pretty((count(*) FILTER (WHERE t.type_code = ANY($2)) * 60)::bigint) AS taille_estimee_types_publics
      FROM gn_synthese.cor_area_synthese c
      JOIN gn_synthese.synthese s ON s.id_synthese = c.id_synthese
      JOIN sp_niveau n ON n.id_nomenclature = s.id_nomenclature_sensitivity AND n.code = '0'
      JOIN ref_geo.l_areas a ON a.id_area = c.id_area JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type
     WHERE NOT s.id_source = ANY($1)`, [sourcesSansNiveau, TYPES_ZONE_PUBLICS])
  const [uz] = await executer(c, 'unite_zone (unités utilisées)', `SELECT count(*)::int AS paires,
        count(*) FILTER (WHERE surface_commune >= $1 OR couvre)::int AS paires_au_seuil FROM sp_unite_zone`, [seuilM2])

  // Agrégation au grain des VMs (commune × an × mois × taxon) : actuelle contre « depuis la couche ».
  const plan = async (nom: string, sql: string, params: unknown[]) => {
    const rows = await executer(c, nom, `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, params)
    const p = (rows[0] as { 'QUERY PLAN': Array<{ 'Execution Time': number; Plan: { 'Temp Written Blocks'?: number; 'Actual Rows': number } }> })['QUERY PLAN'][0]
    return { execution_ms: Math.round(p['Execution Time']), lignes: p.Plan['Actual Rows'] }
  }
  const actuelle = `SELECT a.area_code, EXTRACT(YEAR FROM s.date_min)::int AS an, EXTRACT(MONTH FROM s.date_min)::int AS mois, tref.cd_nom, count(*)
      FROM gn_synthese.synthese s
      JOIN gn_synthese.cor_area_synthese c ON c.id_synthese = s.id_synthese
      JOIN ref_geo.l_areas a ON a.id_area = c.id_area JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type AND t.type_code = 'COM'
      JOIN taxonomie.taxref tx ON tx.cd_nom = s.cd_nom JOIN taxonomie.taxref tref ON tref.cd_nom = tx.cd_ref
     WHERE date_trunc('month', s.date_min) = date_trunc('month', s.date_max)
     GROUP BY 1, 2, 3, 4`
  const couche = `WITH o AS (
        SELECT s.id_synthese, s.date_min, tref.cd_nom AS cd_ref, n.code
          FROM gn_synthese.synthese s
          JOIN sp_niveau n ON n.id_nomenclature = s.id_nomenclature_sensitivity
          JOIN taxonomie.taxref tx ON tx.cd_nom = s.cd_nom JOIN taxonomie.taxref tref ON tref.cd_nom = tx.cd_ref
         WHERE NOT s.id_source = ANY($1) AND date_trunc('month', s.date_min) = date_trunc('month', s.date_max)),
      z AS (
        SELECT c.id_area AS zone, o.id_synthese, o.date_min, o.cd_ref FROM o
          JOIN gn_synthese.cor_area_synthese c ON c.id_synthese = o.id_synthese
          JOIN ref_geo.l_areas a ON a.id_area = c.id_area JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type AND t.type_code = 'COM'
         WHERE o.code = '0'
        UNION ALL
        SELECT uz.zone, o.id_synthese, o.date_min, o.cd_ref FROM o
          JOIN sp_unite u ON u.id_synthese = o.id_synthese
          JOIN sp_unite_zone uz ON uz.unite = u.unite AND uz.type_code = 'COM'
         WHERE u.grain <> 'departement' AND uz.surface_commune >= $2)
    SELECT zone, EXTRACT(YEAR FROM date_min)::int, EXTRACT(MONTH FROM date_min)::int, cd_ref, count(*) FROM z GROUP BY 1, 2, 3, 4`
  const passages: Rapport[] = []
  for (let i = 1; i <= 3; i++) {
    passages.push({
      passage: i,
      actuelle: await plan(`agrégation actuelle, passage ${i}`, actuelle, []),
      depuis_la_couche: await plan(`agrégation depuis la couche, passage ${i}`, couche, [sourcesSansNiveau, seuilM2]),
    })
  }
  // Route de points à bbox (proxy : la source, index sur the_geom_point).
  const bbox = `SELECT s.id_synthese, ST_X(s.the_geom_point), ST_Y(s.the_geom_point) FROM gn_synthese.synthese s
     WHERE s.the_geom_point && ST_MakeEnvelope(2.20, 49.80, 2.40, 49.95, 4326) LIMIT 5000`
  const bboxPassages = []
  for (let i = 1; i <= 3; i++) bboxPassages.push(await plan(`points à bbox, passage ${i}`, bbox, []))
  const [temp] = await executer(c, 'fichiers temporaires', `SELECT temp_bytes, temp_files FROM pg_stat_database WHERE datname = current_database()`)
  return { obs_sensibilite: taille, liens_exacts: liens, unite_zone: uz, agregation_vm_commune: passages, points_bbox: bboxPassages, temp_apres: temp }
}

async function principal(): Promise<void> {
  const fichierEnv = argument('--cible-env', path.join(RACINE, '.env.local'))!
  const sortie = argument('--sortie', path.join(RACINE, 'sorties/couche-sensibilite'))!
  const voulues = new Set((argument('--mesures', 'M1,M2,M3,M4,M5,M6,M7,M8,M9') ?? '').split(','))
  const seuilM2 = Number(argument('--seuil-m2', '10000'))
  const base = lireBase(fichierEnv)
  const c = await connecter(base)
  mkdirSync(sortie, { recursive: true })
  const rapport: Rapport = { seuil_unite_zone_m2: seuilM2 }
  try {
    rapport.contexte = await contexte(c, `${base.host}:${base.port}/${base.database}`)
    await preparer(c)
    const sourcesSansNiveau = (
      await executer<{ id_source: number }>(c, 'sources sans niveau', `SELECT DISTINCT id_source FROM gn_synthese.synthese
        WHERE id_nomenclature_sensitivity IS NULL ORDER BY 1`)
    ).map((r) => r.id_source)
    rapport.sources_sans_niveau = sourcesSansNiveau
    if (voulues.has('M3')) rapport.M3 = await m3(c)
    if (voulues.has('M4')) rapport.M4 = await m4(c)
    if (voulues.has('M7')) rapport.M7 = await m7(c)
    const besoinZones = ['M1', 'M2', 'M5', 'M6', 'M9'].some((m) => voulues.has(m))
    if (besoinZones) await preparerUniteZone(c, seuilM2)
    if (['M1', 'M2', 'M5', 'M6'].some((m) => voulues.has(m))) {
      await preparerExact(c, sourcesSansNiveau)
      if (voulues.has('M2')) rapport.M2 = await m2(c)
      if (['M1', 'M5', 'M6'].some((m) => voulues.has(m))) rapport.M1_M5_M6 = await m1m5m6(c)
    }
    if (voulues.has('M8')) rapport.M8 = await m8(c, sourcesSansNiveau)
    if (voulues.has('M9')) rapport.M9 = await m9(c, sourcesSansNiveau, seuilM2)
  } finally {
    rapport.journal = journal
    const fichier = path.join(sortie, `preflight-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
    writeFileSync(fichier, JSON.stringify(rapport, null, 2) + '\n')
    console.log(`\nRapport : ${path.relative(RACINE, fichier)}`)
    await c.end()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  principal().catch((e: Error) => {
    console.error(`✗ ${e.message}`)
    process.exit(1)
  })
}
