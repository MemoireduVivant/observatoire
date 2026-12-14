// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StatDefinition } from './statsRegistry'

export type AdminStatsOverrides = Map<string, { icone?: string; titre_alt?: string }> | null

export function resolveStatDisplay(
  stat: StatDefinition,
  overrides: AdminStatsOverrides
): { title: string; iconKey: string } {
  const override = overrides?.get(stat.key)
  return {
    title: override?.titre_alt?.trim() || stat.title,
    iconKey: override?.icone || stat.icon,
  }
}
