// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les grandeurs de la couche sur l'ellipsoïde (story `backlog-territoires-9`, AC3 et AC5), jouées
 * par `harnais_fixture.ts` dans ses deux modes.
 *
 * AC3 : `sensi.aire_m2`, `sensi.a_moins_de_m` et `sensi.tampon_m` contre des valeurs géodésiques
 * calculées hors de PostGIS (pyproj, GeographicLib), sur deux zones d'outre-mer dans leur SRID UTM
 * local. Les références viennent d'un script de contrôle pyproj gardé hors du dépôt
 * (sortie `controle_pyproj.out`) : pyproj n'est pas une dépendance du produit.
 *
 * AC5 : la recherche de l'unité passe par l'index GiST de sa table de passe, avec l'opérateur `~`.
 * Les deux blocs (table de passe, recherche) sont relus dans `couche_diffusion.sql` entre leurs
 * marqueurs, jamais recopiés : le plan est celui du code servi.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'

/** Le cœur de la couche, relu sur place (même chemin que `FICHIER_COUCHE` du harnais). */
const FICHIER_COUCHE = path.resolve(__dirname, 'couche_diffusion.sql')

type Etape = (ok: boolean, texte: string) => void

const carre = (x: number, y: number, cote: number) =>
  `POLYGON((${x} ${y},${x + cote} ${y},${x + cote} ${y + cote},${x} ${y + cote},${x} ${y}))`

/**
 * Les références de pyproj 3.8.0 (PROJ 9.8.1), `controle_pyproj.out` du 2026-10-15. Aires : arêtes
 * droites dans le SRID local, découpées à 1 km comme `sensi.geographie` (à 2e-9 de l'aire vraie,
 * pas de 10 m ; sans découpage, les arêtes géodésiques s'en écartent de 2e-7).
 */
export const GRANDEURS_GEODESIQUES = {
  zones: [
    { nom: 'La Réunion', srid: 2975, wkt: carre(340000, 7660000, 10000), aire_m2: 100020603.731836 },
    { nom: 'Guyane', srid: 2972, wkt: carre(350000, 540000, 10000), aire_m2: 100027936.077907 },
  ],
  distance: { srid: 2972, a: 'POINT(352000 543000)', b: 'POINT(357000 547000)', m: 6404.007538 },
  /**
   * Tampon de 10 m : `ST_Buffer(geography)` tamponne dans l'UTM du point (22N, EPSG:32622), 32
   * sommets ; l'aire au sol de ce 32-gone en tient le facteur des aires (0,99974227 au point).
   */
  tampon: { srid: 2972, point: 'POINT(352000 543000)', rayon_m: 10, aire_32_gone_m2: 312.225088, pi_r2: 314.159265 },
}

/** Écart relatif admis à une référence géodésique (AC3). */
export const TOLERANCE_GEODESIQUE = 1e-6

/** Le texte entre `-- <nom>:debut` et `-- <nom>:fin` dans `couche_diffusion.sql`. */
export function blocCouche(nom: string, texte = readFileSync(FICHIER_COUCHE, 'utf8')): string {
  const debut = texte.indexOf(`-- ${nom}:debut`)
  const fin = texte.indexOf(`-- ${nom}:fin`)
  if (debut < 0 || fin < debut) throw new Error(`bloc ${nom} introuvable dans couche_diffusion.sql`)
  return texte.slice(texte.indexOf('\n', debut) + 1, fin)
}

const relatif = (a: number, b: number) => Math.abs(a / b - 1)

/** AC3 : surfaces, distance et tampon contre pyproj, dans des SRID UTM d'outre-mer. */
export async function verifierGrandeurs(client: Client, etape: Etape): Promise<void> {
  const g = GRANDEURS_GEODESIQUES
  for (const z of g.zones) {
    const r = (await client.query(`WITH z AS (SELECT ST_GeomFromText($1, $2::int) AS geom)
        SELECT sensi.aire_m2(geom) AS ellipsoide, ST_Area(geom) AS plan_utm, ST_Area(ST_Transform(geom, 2154)) AS plan_l93 FROM z`,
      [z.wkt, z.srid])).rows[0]
    const e = relatif(r.ellipsoide, z.aire_m2)
    etape(e <= TOLERANCE_GEODESIQUE,
      `AC3 (story 9) ${z.nom} (EPSG:${z.srid}) : sensi.aire_m2 ${Number(r.ellipsoide).toFixed(3)} m², pyproj ${z.aire_m2.toFixed(3)} m², écart relatif ${e.toExponential(2)} ; évité : plan UTM ${relatif(r.plan_utm, z.aire_m2).toExponential(2)}, Lambert 93 ${relatif(r.plan_l93, z.aire_m2).toExponential(2)}`)
  }

  const d = g.distance
  const r = (await client.query(`WITH p AS (SELECT ST_GeomFromText($1, $3::int) AS a, ST_GeomFromText($2, $3::int) AS b)
      SELECT sensi.a_moins_de_m(a, b, $4 * (1 - $5::float8)) AS en_deca, sensi.a_moins_de_m(a, b, $4 * (1 + $5::float8)) AS au_dela,
             ST_Distance(a, b) AS plan FROM p`, [d.a, d.b, d.srid, d.m, TOLERANCE_GEODESIQUE])).rows[0]
  etape(r.en_deca === false && r.au_dela === true,
    `AC3 (story 9) distance en Guyane : sensi.a_moins_de_m faux à ${d.m} m × (1 − 1e-6), vrai à × (1 + 1e-6) (pyproj ${d.m} m, plan UTM ${Number(r.plan).toFixed(3)})`)

  const t = g.tampon
  const b = (await client.query(`WITH p AS (SELECT ST_GeomFromText($1, $2::int) AS geom)
      SELECT sensi.aire_m2(sensi.tampon_m(geom, $3)) AS aire, ST_SRID(sensi.tampon_m(geom, $3)) AS srid,
             ST_NPoints(sensi.tampon_m(geom, $3)) AS sommets FROM p`, [t.point, t.srid, t.rayon_m])).rows[0]
  const eb = relatif(b.aire, t.aire_32_gone_m2)
  etape(eb <= TOLERANCE_GEODESIQUE && b.srid === t.srid && b.sommets === 33,
    `AC3 (story 9) tampon de ${t.rayon_m} m : ${Number(b.aire).toFixed(6)} m², 32-gone de pyproj ${t.aire_32_gone_m2} m² (écart ${eb.toExponential(2)}), π r² × ${(b.aire / t.pi_r2).toFixed(6)} ; ${b.sommets} sommets, SRID ${b.srid}`)

  let refus = ''
  try {
    await client.query(`SELECT sensi.aire_m2(ST_GeomFromText('POINT(0 0)'))`)
  } catch (e) {
    refus = (e as Error).message
  }
  etape(refus !== '', `AC3 (story 9) une géométrie sans SRID lève (${refus.split('\n')[0] || 'aucune erreur'})`)
}

/** AC5 : la recherche de l'unité lit la table de passe par son index GiST, opérateur `~`. */
export async function verifierPlanRecherche(client: Client, etape: Etape): Promise<void> {
  const passe = blocCouche('table-de-passe')
  const recherche = blocCouche('recherche-unite')
  await client.query('BEGIN')
  try {
    await client.query(passe)
    await client.query('SET LOCAL enable_seqscan = off')
    const point = `ST_SetSRID(ST_MakePoint(607000, 6906000), (SELECT ST_SRID(geom) FROM pg_temp.couche_unites LIMIT 1))`
    const plan = JSON.stringify((await client.query(`EXPLAIN (FORMAT JSON)
        SELECT un.* FROM (SELECT 'commune'::text AS grain_plancher, ${point} AS geom, true AS ponctuel,
                                 10::double precision AS prec, sensi.geographie(${point}) AS point_geog,
                                 NULL::geometry AS geom_elargie) g
        LEFT JOIN LATERAL (${recherche}) un ON true`)).rows[0]['QUERY PLAN'])
    const unites = Number((await client.query('SELECT count(*) AS n FROM pg_temp.couche_unites')).rows[0].n)
    const cond = /"Index Cond":"([^"]*)"/.exec(plan)?.[1] ?? ''
    etape(/"Index Name":"couche_unites_geom_idx"/.test(plan) && / ~ /.test(cond),
      `AC5 (story 9) recherche de l'unité : index couche_unites_geom_idx, condition « ${cond} » (${unites} unités dans la table de passe)`)
  } finally {
    await client.query('ROLLBACK')
  }
}
