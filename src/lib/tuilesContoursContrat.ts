// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le contrat des contours en tuiles, partagé par les routes et la carte (story
 * `backlog-contours-4-carte-accueil-tuiles`, D4-3).
 *
 * ⛔ AUCUN IMPORT SERVEUR ICI. `src/lib/tuilesContours.ts` importe `pool` et `node:zlib` : la carte
 * d'accueil (client) lit ses constantes et ses types depuis ce module, jamais depuis l'autre, sans
 * quoi `pg` entrerait dans le bundle client. `tuilesContours.ts` les ré-exporte pour les routes.
 */

/** Nom de la couche MVT, celui que la source MapLibre lit (`source-layer`). */
export const COUCHE_TUILE = 'zones'

/** Le `404` nommé de l'absence de la VM (D3-7) : le signal de repli de la carte (D-C11). */
export const RAISON_CONTOURS_ABSENTS = 'contours-absents'

/** Une entrée de la table servie : `sans_obs` absent quand la zone porte des données. */
export interface ZoneTuile {
  id: number
  code: string
  nom: string
  sans_obs?: true
}

/** `[ouest, sud, est, nord]` en degrés : la boîte des zones observées (D4-12). */
export type EmpriseTable = [number, number, number, number]

/** La réponse de `/api/territoires/tuiles/table/` (D3-3, plus `emprise` par D4-12). */
export interface TableContours {
  v: string
  type: string
  paliers: { min: number; max: number }
  /**
   * La boîte des zones qui portent des données, `null` si aucune (story `backlog-contours-4`, D4-12).
   * Absente de la table à un code (`?code=`, story `backlog-contours-5`, D5-2) : non calculée.
   */
  emprise?: EmpriseTable | null
  zones: ZoneTuile[]
}
