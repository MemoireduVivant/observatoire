// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Test non-régression — STATS_REGISTRY × STAT_ICON_REGISTRY (Story 7-18 AC5, source 7-11 D2)
 *
 * Garantit qu'aucune stat ne référence une icône absente de STAT_ICON_REGISTRY.
 * Sans ce filet, une faute de frappe dans `icon: 'Leaff'` passe silencieusement
 * (rendu vide dans SortableToggleList / ZoneDashboards / TerritoireComparisonClient).
 */
import { describe, it, expect } from 'vitest'
import { STATS_REGISTRY } from '../statsRegistry'
import { STAT_ICON_REGISTRY } from '../statIconRegistry'

describe('STATS_REGISTRY × STAT_ICON_REGISTRY', () => {
  it('chaque stat.icon existe dans STAT_ICON_REGISTRY', () => {
    for (const stat of STATS_REGISTRY) {
      expect(
        STAT_ICON_REGISTRY,
        `icône "${stat.icon}" de la stat "${stat.key}" absente de STAT_ICON_REGISTRY`,
      ).toHaveProperty(stat.icon)
    }
  })

  it('chaque stat.icon respecte la convention Lucide PascalCase', () => {
    // Détecte les typos silencieuses (espaces, casse, caractères invalides)
    for (const stat of STATS_REGISTRY) {
      expect(stat.icon, `stat "${stat.key}" — icône "${stat.icon}" hors convention PascalCase`).toMatch(/^[A-Z]\w+$/)
    }
  })
})
