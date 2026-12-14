// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les lignes d'**avant** la story `backlog-sommaire-14a` : `stats_config` et `visu_config` tels
 * qu'une base les porte encore, avec leur champ `order`. **Tests seulement.**
 *
 * Les types de production (`StatsConfigItem`, `AdminVisuConfig`) n'ont plus de champ `order`
 * (état (b) de la garde `layoutCablage.test.ts`) : l'ordre se lit dans `layout_config`, et le
 * champ historique n'est lu que par la dérivation de `resolveLayoutConfig`, sur une valeur
 * `unknown`. Les tests d'équivalence et les fixtures relevées sur une base réelle ont besoin de
 * fabriquer ces lignes : ils nomment ces types, jamais un type de production élargi.
 *
 * `src/test/**` est hors du bundle et hors du scan de la garde.
 */
import type { StatsConfigItem } from '@/lib/adminConfig'
import type { AdminVisuConfig, VisuContext } from '@/lib/visu/toggleableVisu'

/** Un item de `stats_config` historique, `order` compris. */
export type StatsConfigItemHistorique = StatsConfigItem & { order?: number }

/** Un `visu_config` historique, `order` compris. */
export type AdminVisuConfigHistorique = AdminVisuConfig & { order?: Partial<Record<VisuContext, string[]>> }
