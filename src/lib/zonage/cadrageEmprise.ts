// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La boîte de cadrage de l'emprise de l'instance (story `backlog-territoires-3-emprise-instance`,
 * D3-7) : lue côté serveur par la page d'accueil Territoires, passée en prop jusqu'à la carte,
 * qui s'y cadre au lieu de la boîte englobante de toutes les zones du type actif.
 *
 * Premier lecteur applicatif du zonage publié (`diffusion.zonage_zone`, story
 * `backlog-territoires-1-contrat-zonage`). La géométrie de cadrage est celle du contrat
 * (`geom_cadrage`, D1-9), reprojetée en degrés avant l'étendue, comme la route
 * `/api/territoires/bbox`.
 *
 * Fail-open : aucune emprise publiée, relation absente (instance sans zonage), lecture en échec ou
 * valeurs hors du globe ⇒ `null`, et la carte se cadre comme avant la story. Ne lève jamais : une
 * erreur ici casserait `/territoires` pour un réglage de cadrage.
 */
import pool from '@/lib/db'
import { diffusion } from '@/lib/dbSchema'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { TYPE_EMPRISE } from './contratZonage'

/** `[[ouest, sud], [est, nord]]`, en degrés (forme acceptée par `fitBounds` de MapLibre). */
export type BoiteCadrage = [[number, number], [number, number]]

interface LigneEtendue {
  ouest: number | string | null
  sud: number | string | null
  est: number | string | null
  nord: number | string | null
}

/** La boîte d'une ligne d'étendue, ou `null` si une valeur manque, n'est pas finie ou sort du globe. */
export function boiteDeCadrage(ligne: LigneEtendue | undefined): BoiteCadrage | null {
  if (!ligne) return null
  const [ouest, sud, est, nord] = [ligne.ouest, ligne.sud, ligne.est, ligne.nord].map((v) =>
    v == null || v === '' ? Number.NaN : Number(v),
  )
  if (![ouest, sud, est, nord].every(Number.isFinite)) return null
  if (ouest < -180 || est > 180 || sud < -90 || nord > 90) return null
  if (ouest >= est || sud >= nord) return null
  return [
    [ouest, sud],
    [est, nord],
  ]
}

export const SQL_CADRAGE_EMPRISE = `SELECT ST_XMin(e) AS ouest, ST_YMin(e) AS sud, ST_XMax(e) AS est, ST_YMax(e) AS nord
  FROM (SELECT ST_Extent(ST_Transform(z.geom_cadrage, 4326)) AS e
          FROM ${diffusion('zonage_zone')} z
         WHERE z.code_source = $1) x`

/** La boîte de cadrage de l'emprise publiée, ou `null` (statu quo). */
export async function lireCadrageEmprise(): Promise<BoiteCadrage | null> {
  try {
    const { rows } = await pool.query<LigneEtendue>(SQL_CADRAGE_EMPRISE, [TYPE_EMPRISE.code_source])
    return boiteDeCadrage(rows[0])
  } catch (error) {
    const code = (error as { code?: string }).code
    if (!code || !PG_UNDEFINED.has(code)) console.error('Cadrage de l’emprise illisible, cadrage par le type actif :', error)
    return null
  }
}
