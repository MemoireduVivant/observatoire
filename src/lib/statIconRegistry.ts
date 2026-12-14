// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import {
  Leaf, Calendar, ShieldAlert, Scale, Waves, BarChart2, MapPin, TrendingUp,
  Crosshair, Network, LayoutGrid, Target, GitBranch, List, SlidersHorizontal,
  Grid2X2, Layers, Activity, TrendingDown, Radar, ScatterChart, Filter,
  Workflow, LayoutList, Sun, PieChart, Star, Sparkles,
  TreeDeciduous, TreePine, Flower2, Bug, Fish, Bird, Mountain, Globe,
  Search, Eye, Microscope, Database, Gauge,
  type LucideIcon,
} from 'lucide-react'

// Union des 3 ICON_MAP précédemment dupliqués :
// SortableToggleList.tsx (40), ZoneDashboards.tsx (40), TerritoireComparisonClient.tsx (30 + Gauge)
// Divergence : TerritoireComparisonClient manquait 12 icônes nature ; Gauge absent des 2 autres
export const STAT_ICON_REGISTRY: Record<string, LucideIcon> = {
  Leaf, Calendar, ShieldAlert, Scale, Waves, BarChart2, MapPin, TrendingUp,
  Crosshair, Network, LayoutGrid, Target, GitBranch, List, SlidersHorizontal,
  Grid2X2, Layers, Activity, TrendingDown, Radar, ScatterChart, Filter,
  Workflow, LayoutList, Sun, PieChart, Star, Sparkles,
  TreeDeciduous, TreePine, Flower2, Bug, Fish, Bird, Mountain, Globe,
  Search, Eye, Microscope, Database, Gauge,
}
