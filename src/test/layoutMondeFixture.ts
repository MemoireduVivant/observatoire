// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le monde `territoire` que la page serveur passe à ses clients quand l'instance n'a aucune ligne
 * `layout_config` : la dérivation historique de `stats_config` (story `backlog-sommaire-9`).
 * Pour les montages de test des trois clients, dont la prop `layoutTerritoire` est requise.
 */
import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig, type LayoutMondePublic } from '@/lib/layoutConfig'

export function layoutTerritoireSansLigne(statsConfig: unknown = []): LayoutMondePublic<'territoire'> {
  const { blocs, presentation, origine } = resolveLayoutConfig('territoire', DEFAULT_LAYOUT_CONFIG, {
    stats_config: statsConfig,
    visu_config: undefined,
  })
  return { blocs, presentation, origine }
}
