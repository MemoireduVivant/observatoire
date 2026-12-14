// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-communes-homonymes-departement` (AC4, AC5) : lecture serveur des faits qui
 * départagent deux zones du même nom, `vm('zones_referentiel')`
 * (`scripts/create_web_zones_referentiel.sql`), mis en forme par le noyau `libelleZone`.
 *
 * Lu par les routes qui servent un nom de zone sans passer par `/api/territoires/stats` : le
 * GeoJSON (le nom écrit par la carte au clic), le badge, et les exports GeoJSON et GPKG d'une
 * zone. `/api/territoires/stats` joint la table dans sa propre requête et réutilise
 * `SQL_COLONNES_LIBELLE` et `nommerZone`.
 *
 * ⚠️ AC5 : table absente (instance non provisionnée, schéma `mdv`) ⇒ aucun fait, le nom nu.
 *    Jamais un 500 pour un libellé. Toute autre erreur remonte, triée par la route (B11).
 */
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { libelleZone } from '@/lib/libelleZone'

export interface FaitsHomonyme {
  depNom: string | null
  depAmbigu: boolean
}

/** Colonnes à sélectionner depuis l'alias `zr` d'une jointure sur `zones_referentiel`. */
export const SQL_COLONNES_LIBELLE = 'zr.dep_nom, zr.nom_ambigu, zr.dep_ambigu'

export interface LigneFaitsLibelle {
  dep_nom?: string | null
  nom_ambigu?: boolean | null
  dep_ambigu?: boolean | null
}

/** Le libellé d'une ligne qui porte `code`, `nom` et, s'ils ont été joints, les faits. */
export function nommerZone(row: { code: string; nom: string | null } & LigneFaitsLibelle): string {
  return libelleZone({
    nom: row.nom,
    code: row.code,
    depNom: row.dep_nom,
    nomAmbigu: row.nom_ambigu,
    depAmbigu: row.dep_ambigu,
  })
}

export function estTableAbsente(error: unknown): boolean {
  return PG_UNDEFINED.has((error as { code?: string } | null)?.code ?? '')
}

/**
 * Les zones au nom ambigu d'un type, par code. `areaTypeCode` est le code `ref_geo` du type
 * (`config.areaTypeCode`), `codes` borne la lecture quand la route n'en sert que quelques-unes.
 */
export async function lireHomonymes(
  areaTypeCode: string,
  codes?: readonly string[],
): Promise<Map<string, FaitsHomonyme>> {
  const parCode = new Map<string, FaitsHomonyme>()
  try {
    const res = await pool.query<{ code: string; dep_nom: string | null; dep_ambigu: boolean | null }>(
      `SELECT code, dep_nom, dep_ambigu FROM ${vm('zones_referentiel')}
        WHERE area_type = $1 AND nom_ambigu${codes ? ' AND code = ANY($2::text[])' : ''}`,
      codes ? [areaTypeCode, [...codes]] : [areaTypeCode],
    )
    for (const r of res?.rows ?? []) parCode.set(r.code, { depNom: r.dep_nom, depAmbigu: Boolean(r.dep_ambigu) })
  } catch (error) {
    if (!estTableAbsente(error)) throw error
  }
  return parCode
}

/** Le libellé d'une zone d'après les homonymes lus par `lireHomonymes`. */
export function libelleDepuisHomonymes(
  zone: { code: string; nom: string | null },
  homonymes: ReadonlyMap<string, FaitsHomonyme>,
): string {
  const faits = homonymes.get(zone.code)
  return libelleZone({
    nom: zone.nom,
    code: zone.code,
    nomAmbigu: Boolean(faits),
    depNom: faits?.depNom,
    depAmbigu: faits?.depAmbigu,
  })
}
