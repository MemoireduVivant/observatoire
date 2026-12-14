// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-capsule-savoir-v3-s1 (AC2) — la Capsule « Le saviez-vous ? » devient une entrée
 * `kind:'editorial'` du registre fiche (`fiche.capsule`), et NE monte JAMAIS de surface graphique
 * (bouton export PNG / fullscreen / comparaison / menu « i » chart).
 *
 * Le cadrage v3 (§8/§12) parlait d'un `kind:'content'` + test `content-no-chart-buttons` : arbitrage
 * PO 2026-07-24 — on RÉUTILISE `kind:'editorial'` (5ᵉ kind fiche déjà exclu par construction des
 * surfaces chart), test renommé `capsule-editorial-no-chart-buttons`. L'exclusion est prouvée SANS
 * rendre la fiche : les helpers de comparaison sont en liste blanche (`=== 'chart'`/`'kpi'`/`'table'`),
 * `ficheVisuIsEditorial` répond `true`, et le contrat de parité porte `chartMenu:'na'`.
 */
import { describe, it, expect } from 'vitest'
import {
  FICHE_VISU_REGISTRY,
  EDITORIAL_ORDER,
  ficheVisuIsEditorial,
} from '@/lib/fiches/registry'
import { FICHE_PARITY_CONTRACT } from '@/lib/fiches/ficheParityContract'
import {
  isComparisonChartStat,
  isComparisonKpiStat,
  isComparisonTableStat,
  isComparisonGridStat,
} from '@/lib/comparisonStatsFilters'
import type { StatDefinition } from '@/lib/statsRegistry'

const CAPSULE_KEY = 'fiche.capsule'

describe('capsule-editorial : fiche.capsule est une entrée éditoriale du registre (AC1)', () => {
  const entry = FICHE_VISU_REGISTRY.find((e) => e.key === CAPSULE_KEY)

  it('existe avec le profil éditorial attendu', () => {
    expect(entry, 'fiche.capsule doit exister dans FICHE_VISU_REGISTRY').toBeDefined()
    expect(entry!.kind).toBe('editorial')
    expect(entry!.userToggleable).toBe(false) // INV-2 : editorial ⇒ jamais userToggleable ⇒ hors ?stats=
    expect(entry!.adminControllable).toBe(true) // togglable/masquable par surface (admin)
    expect(entry!.defaultVisible).toBe(true)
    expect(entry!.width).toBe('full')
    expect(entry!.contexts).toEqual(['espece', 'taxon'])
    expect(entry!.label).toBe('Le saviez-vous ?')
  })

  it('rejoint EDITORIAL_ORDER (dérivé) et ficheVisuIsEditorial', () => {
    expect(EDITORIAL_ORDER).toContain(CAPSULE_KEY)
    expect(ficheVisuIsEditorial(CAPSULE_KEY)).toBe(true)
  })
})

describe('capsule-editorial-no-chart-buttons : AUCUNE surface chart/export/fullscreen/comparaison (AC2)', () => {
  // Objet stat-like minimal : les helpers ne lisent que `kind`/`key`. `visibleStats` FORCÉ à true
  // pour prouver que même « visible », un éditorial ne franchit AUCUN gate chart (liste blanche).
  const capsuleStat = { key: CAPSULE_KEY, kind: 'editorial' } as unknown as StatDefinition
  const visibleStats = { [CAPSULE_KEY]: true }

  it.each([
    ['isComparisonChartStat', isComparisonChartStat],
    ['isComparisonKpiStat', isComparisonKpiStat],
    ['isComparisonTableStat', isComparisonTableStat],
    ['isComparisonGridStat', isComparisonGridStat],
  ] as const)('%s(fiche.capsule) === false même visible', (_name, fn) => {
    expect(fn(capsuleStat, visibleStats)).toBe(false)
  })

  it('contrat de parité : chartMenu = "na" (montée hors FichePromotedChartCard, pas de menu graphique)', () => {
    expect(FICHE_PARITY_CONTRACT[CAPSULE_KEY]?.chartMenu).toBe('na')
    expect(FICHE_PARITY_CONTRACT[CAPSULE_KEY]?.drilldown).toBe('na')
    expect(FICHE_PARITY_CONTRACT[CAPSULE_KEY]?.chip).toBe('na')
  })
})
