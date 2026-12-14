// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ordre admin des fiches tel que la page le calcule SANS ligne `layout_config` : le monde `espece`
 * dérivé de `visu_config.order.fiche` par `resolveLayoutConfig`, puis aplati (story
 * `backlog-sommaire-10`, Dev Notes « Migration des tests »).
 *
 * ⛔ Le **vrai** chemin de dérivation, jamais une recopie du comparateur : un test qui recopierait
 * le tri le comparerait à lui-même. Un appel `ficheGetAdminOrder('espece', cfg, rang)` d'avant la
 * bascule devient `ficheGetAdminOrder('espece', cfg, ordreHistoriqueFiche(cfg), rang)`.
 */
import { aplatirMonde, DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig, type LayoutMondePublic } from '@/lib/layoutConfig'

/** Le monde `espece` qu'une page sert quand l'instance n'a aucune ligne `layout_config`. */
export function layoutEspeceSansLigne(visuConfig: unknown = {}): LayoutMondePublic<'espece'> {
  const { blocs, presentation, origine } = resolveLayoutConfig('espece', DEFAULT_LAYOUT_CONFIG, {
    stats_config: [],
    visu_config: visuConfig,
  })
  return { blocs, presentation, origine }
}

export function ordreHistoriqueFiche(visuConfig: unknown = {}): readonly string[] {
  return aplatirMonde(layoutEspeceSansLigne(visuConfig))
}
