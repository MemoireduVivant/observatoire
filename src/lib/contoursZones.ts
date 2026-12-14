// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { TerritoireConfig } from './territoireConfig'
import { estCodeGrilleMaille } from './grilleMailles'

/**
 * Un fragment SQL de plus sur le code de la zone, à coller après une condition (`' AND …'`), avec
 * ses paramètres numérotés à partir de `numeroParam`. Sert le filtre des zones montrées par
 * l'accueil (story `backlog-territoires-6`, `sqlFiltreEmprise` de `@/lib/seuilEmprise`), passé par
 * la route des tuiles : ce module n'importe rien du serveur. Absent, ou clause vide : SQL identique
 * octet pour octet.
 */
export type FragmentZone = (colonneCode: string, numeroParam: number, observee?: string) => { clause: string; params: unknown[] }

/**
 * Story `backlog-zones-vides-3-autres-types` (AC3) : une maille
 * vide n'est montrée que si elle touche une commune du référentiel. La grille de `ref_geo` est un
 * rectangle : sur herpéto, 3 635 des 3 656 mailles vides sont en mer ou à l'étranger. Le fait est
 * précalculé par `scripts/create_web_zones_referentiel.sql` (`touche_commune`), jamais à la requête.
 *
 * Ces deux fragments rendent `''` pour tout type qui n'est pas une grille : SQL des autres types
 * inchangé. Fail-closed : sans ligne dans `zones_referentiel`, ou colonne à NULL, la maille vide est
 * cachée. Une maille observée reste montrée, qu'elle touche une commune ou non (114 en mer sur
 * herpéto).
 *
 * @param alias alias de `zones_referentiel` dans la requête de l'appelant (`zr`).
 * @param presence la clause « porte des données » de l'appelant ; absente, la requête ne lit que
 *        des zones vides (la branche des vides de la liste, la page par URL).
 */
export function sqlMailleVideToucheUneCommune(config: TerritoireConfig, alias: string, presence?: string): string {
  if (!estCodeGrilleMaille(config.areaTypeCode)) return ''
  return presence ? ` AND (${alias}.touche_commune IS TRUE OR ${presence})` : ` AND ${alias}.touche_commune IS TRUE`
}

/**
 * La même règle pour une requête qui ne lit pas `zones_referentiel` (la tuile de contours, sur
 * `contours_paliers`) : par `zones_referentiel`, sur son index unique `(area_type, code)`.
 *
 * @param tableReferentiel `vm('zones_referentiel')`, passé par l'appelant (ce module n'importe pas
 *        `dbSchema`).
 * @param numeroParamType le `$N` du code `ref_geo` du type chez l'appelant (`$1`).
 */
export function sqlMailleVideToucheUneCommuneRefGeo(
  config: TerritoireConfig,
  colonneCode: string,
  presence: string,
  tableReferentiel: string,
  numeroParamType: number,
): string {
  if (!estCodeGrilleMaille(config.areaTypeCode)) return ''
  return ` AND (${presence} OR EXISTS (SELECT 1 FROM ${tableReferentiel} zm` +
    ` WHERE zm.area_type = $${numeroParamType} AND zm.code = ${colonneCode} AND zm.touche_commune))`
}

/**
 * « Cette zone porte des données publiques » : `EXISTS` sur la VM zonale du type, qui lit la
 * couche de diffusion (story `backlog-sensibilite-4`), jamais les rattachements bruts. Lu par la
 * tuile de contours et par la table des tuiles (`src/lib/tuilesContours.ts`) ; les routes GeoJSON
 * qui le partageaient sont retirées (story `backlog-contours-7-retrait`).
 *
 * @param colonneCode expression SQL du code de la zone chez l'appelant (`c.area_code`) :
 *        constante serveur du call-site, jamais une valeur HTTP.
 * @param numeroParam numéro du `$N` du discriminant `typeVal` (PNR, RNN), s'il y en a un.
 */
export function sqlZonePorteDesDonnees(
  config: TerritoireConfig,
  colonneCode: string,
  numeroParam: number,
): { clause: string; params: string[] } {
  if (config.typeCol && config.typeVal) {
    return {
      clause: `EXISTS (SELECT 1 FROM ${config.vm} z WHERE z.${config.codeCol} = ${colonneCode} AND z.${config.typeCol} = $${numeroParam})`,
      params: [config.typeVal],
    }
  }
  return { clause: `EXISTS (SELECT 1 FROM ${config.vm} z WHERE z.${config.codeCol} = ${colonneCode})`, params: [] }
}
