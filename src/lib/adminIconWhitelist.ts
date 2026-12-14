// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

export const ADMIN_ICON_NAMES = [
  'Leaf', 'Calendar', 'ShieldAlert', 'Scale', 'Waves', 'BarChart2', 'MapPin', 'TrendingUp',
  'Crosshair', 'Network', 'LayoutGrid', 'Target', 'GitBranch', 'List', 'SlidersHorizontal',
  'Grid2X2', 'Layers', 'Activity', 'TrendingDown', 'Radar', 'ScatterChart', 'Filter',
  'Workflow', 'LayoutList', 'Sun', 'PieChart', 'Star', 'Sparkles',
  'TreeDeciduous', 'TreePine', 'Flower2', 'Bug', 'Fish', 'Bird', 'Mountain', 'Globe',
  'Search', 'Eye', 'Microscope', 'Database', 'Gauge',
] as const

export type AdminIconName = typeof ADMIN_ICON_NAMES[number]
