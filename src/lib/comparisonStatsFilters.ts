// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StatDefinition, StatsKeys } from '@/lib/statsRegistry'

/**
 * Helpers de filtrage pour la grille de comparaison territoires (R3-bis AC8).
 *
 * Consommés en prod (TerritoireComparisonClient / ComparisonStatsGrid) ET dans les tests
 * (TerritoireComparisonClient.kindDispatch.test.ts) pour éliminer la duplication de logique
 * de filtrage qui réimplémentait inline les conjoncts.
 *
 * Post-AC5 Solution A : 'map' = 4e valeur kind (cartePointages). Le filtre chart devient
 * sémantique (`s.kind === 'chart'`) au lieu du special-case `s.key !== 'cartePointages'`.
 */

/**
 * Inclut les stats à rendre dans la grille principale charts (lignes du milieu).
 * Exclut listes (kind 'table'), KPIs (kind 'kpi' — rendu via dispatch séparé) et cartes
 * (kind 'map' — rendu via <ObsMap> hors grille).
 *
 * Note : kpiCards est inclus séparément via isComparisonKpiStat. La grille principale
 * mélange chart + kpi via le dispatch switch (AC9), pas via le filtre.
 */
export function isComparisonChartStat(
  s: StatDefinition,
  visibleStats: Record<string, boolean>
): boolean {
  return s.kind === 'chart' && visibleStats[s.key] === true
}

/**
 * Stats kind 'table' visibles — rendues SÉPARÉMENT en bas de la grille de comparaison
 * dans l'ordre LIST_STAT_ORDER dérivé (AC7).
 */
export function isComparisonTableStat(
  s: StatDefinition,
  visibleStats: Record<string, boolean>
): boolean {
  return s.kind === 'table' && visibleStats[s.key] === true
}

/**
 * Stats kind 'kpi' visibles — rendues dans la grille principale via KPI_COMPONENT_MAP (AC6).
 */
export function isComparisonKpiStat(
  s: StatDefinition,
  visibleStats: Record<string, boolean>
): boolean {
  return s.kind === 'kpi' && visibleStats[s.key] === true
}

/**
 * Combiné : stats à rendre dans la grille principale (chart OU kpi).
 * Le dispatch switch (AC9) discrimine ensuite chart vs kpi.
 */
export function isComparisonGridStat(
  s: StatDefinition,
  visibleStats: Record<string, boolean>
): boolean {
  return (s.kind === 'chart' || s.kind === 'kpi') && visibleStats[s.key] === true
}

/**
 * Dérive l'ordre des entrées kind 'table' depuis STATS_REGISTRY (AC7).
 * Tri stable : tableOrder ascendant (fallback 999 si absent), puis ordre déclaration.
 *
 * Remplace le hardcoded `LIST_STAT_ORDER = ['listeEspeces', 'listePatrimoniale']` —
 * une 3e entrée kind 'table' ajoutée sans `tableOrder` apparaîtra automatiquement
 * (avec rang 999, donc en queue si toutes les autres ont un tableOrder explicite).
 */
export function deriveListStatOrder(stats: readonly StatDefinition[]): StatsKeys[] {
  return stats
    .filter(s => s.kind === 'table')
    .map((s, idx) => ({ s, idx, order: s.tableOrder ?? 999 }))
    .sort((a, b) => (a.order - b.order) || (a.idx - b.idx))
    .map(({ s }) => s.key as StatsKeys)
}
