// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { STATS_REGISTRY, type StatDefinition } from '@/lib/statsRegistry'
import {
  isComparisonChartStat, isComparisonTableStat, isComparisonKpiStat, isComparisonGridStat, deriveListStatOrder,
} from '@/lib/comparisonStatsFilters'

// Tests des invariants AC11 (story R3 backlog-r3-decoupage-godfiles) — vérifient la logique de
// filtrage/ordering post-migration `kind` sans avoir à rendre le composant TerritoireComparisonClient.
//
// Invariant A — `kpiCards` doit rester dans la grille de charts (kind: 'kpi', filtre s.kind !== 'table')
// Invariant B — listeEspeces puis listePatrimoniale rendus en bas dans cet ordre indépendamment de statsOrder

describe('AC11 Invariant A — kpiCards reste dans la grille de charts', () => {
  it('kpiCards a kind "kpi"', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'kpiCards')
    expect(stat).toBeDefined()
    expect(stat!.kind).toBe('kpi')
  })

  it('le filtre s.kind !== "table" inclut kpiCards', () => {
    const kpiCards = STATS_REGISTRY.find(s => s.key === 'kpiCards')!
    // Reproduit le filtre orderedStats de TerritoireComparisonClient — 3 conjoncts (key !== cartePointages, kind !== table, visibleStats)
    const visibleStats: Record<string, boolean> = { kpiCards: true }
    const passesFilter =
      kpiCards.key !== 'cartePointages' &&
      kpiCards.kind !== 'table' &&
      visibleStats[kpiCards.key] === true
    expect(passesFilter).toBe(true)
  })

  it('le filtre s.kind !== "table" exclut listeEspeces et listePatrimoniale', () => {
    const listeEspeces = STATS_REGISTRY.find(s => s.key === 'listeEspeces')!
    const listePatri = STATS_REGISTRY.find(s => s.key === 'listePatrimoniale')!
    expect(listeEspeces.kind).toBe('table')
    expect(listePatri.kind).toBe('table')
  })
})

describe('AC11 Invariant B — ordre LIST_STAT_ORDER indépendant de statsOrder', () => {
  // Reproduit la constante LIST_STAT_ORDER de TerritoireComparisonClient (renderListCard scope)
  const LIST_STAT_ORDER = ['listeEspeces', 'listePatrimoniale'] as const

  const buildListStatsOrdered = (visibleStats: Record<string, boolean>) =>
    LIST_STAT_ORDER
      .map(key => STATS_REGISTRY.find(s => s.key === key))
      .filter((s): s is typeof STATS_REGISTRY[number] =>
        s !== undefined && visibleStats[s.key as keyof typeof visibleStats]
      )

  it('avec les deux listes visibles, ordre = [listeEspeces, listePatrimoniale]', () => {
    const visibleStats = { listeEspeces: true, listePatrimoniale: true } as Record<string, boolean>
    const ordered = buildListStatsOrdered(visibleStats)
    expect(ordered.map(s => s.key)).toEqual(['listeEspeces', 'listePatrimoniale'])
  })

  it("ordre préservé même si statsOrder visiterait listePatrimoniale en premier", () => {
    // statsOrder n'est PAS utilisé ici — c'est l'invariant : LIST_STAT_ORDER prime
    const visibleStats = { listeEspeces: true, listePatrimoniale: true } as Record<string, boolean>
    const ordered = buildListStatsOrdered(visibleStats)
    // Quelle que soit l'origine d'activation, l'ordre rendu suit LIST_STAT_ORDER (constante)
    expect(ordered[0].key).toBe('listeEspeces')
    expect(ordered[1].key).toBe('listePatrimoniale')
  })

  it('si seule listePatrimoniale est visible, elle est seule dans la liste', () => {
    const visibleStats = { listeEspeces: false, listePatrimoniale: true } as Record<string, boolean>
    const ordered = buildListStatsOrdered(visibleStats)
    expect(ordered.map(s => s.key)).toEqual(['listePatrimoniale'])
  })

  it('si aucune liste visible, le tableau est vide', () => {
    const visibleStats = { listeEspeces: false, listePatrimoniale: false } as Record<string, boolean>
    const ordered = buildListStatsOrdered(visibleStats)
    expect(ordered).toEqual([])
  })
})

describe('AC1 — propriété kind exhaustive et bien typée sur STATS_REGISTRY', () => {
  it('toutes les entrées ont une propriété kind valide', () => {
    // R3-bis AC5 Solution A : 'map' ajouté comme 4e valeur de l'union kind (cartePointages)
    const validKinds = new Set(['chart', 'table', 'kpi', 'map'])
    for (const stat of STATS_REGISTRY) {
      expect(validKinds.has(stat.kind)).toBe(true)
    }
  })

  it('exactement 2 entrées kind: "table" (listeEspeces + listePatrimoniale)', () => {
    const tables = STATS_REGISTRY.filter(s => s.kind === 'table').map(s => s.key).sort()
    expect(tables).toEqual(['listeEspeces', 'listePatrimoniale'])
  })

  it('exactement 1 entrée kind: "kpi" (kpiCards)', () => {
    const kpis = STATS_REGISTRY.filter(s => s.kind === 'kpi').map(s => s.key)
    expect(kpis).toEqual(['kpiCards'])
  })

  it('exactement 1 entrée kind: "map" (cartePointages — R3-bis AC5 Solution A)', () => {
    const maps = STATS_REGISTRY.filter(s => s.kind === 'map').map(s => s.key)
    expect(maps).toEqual(['cartePointages'])
  })

  it('au moins une entrée kind: "chart" et la partition table+kpi+chart+map est complète', () => {
    const charts = STATS_REGISTRY.filter(s => s.kind === 'chart')
    const tables = STATS_REGISTRY.filter(s => s.kind === 'table')
    const kpis = STATS_REGISTRY.filter(s => s.kind === 'kpi')
    const maps = STATS_REGISTRY.filter(s => s.kind === 'map')
    expect(charts.length).toBeGreaterThan(0)
    // Partition stricte : aucune entrée n'a un kind hors des 4 valeurs (les tests précédents valident la cardinalité)
    expect(charts.length + tables.length + kpis.length + maps.length).toBe(STATS_REGISTRY.length)
  })
})

describe('AC6 R3-bis — KPI_COMPONENT_MAP symétrique TABLE_COMPONENT_MAP', () => {
  it('les helpers identifient correctement les stats kind:"kpi" visibles', () => {
    const kpiCards = STATS_REGISTRY.find(s => s.key === 'kpiCards')!
    const visibleStats = { kpiCards: true } as Record<string, boolean>
    expect(isComparisonKpiStat(kpiCards, visibleStats)).toBe(true)

    // kpiCards invisible → exclu
    expect(isComparisonKpiStat(kpiCards, { kpiCards: false })).toBe(false)
  })

  it('isComparisonGridStat inclut kpiCards (kind: "kpi") dans la grille', () => {
    const kpiCards = STATS_REGISTRY.find(s => s.key === 'kpiCards')!
    expect(isComparisonGridStat(kpiCards, { kpiCards: true })).toBe(true)
  })

  it('isComparisonGridStat exclut une entrée kind: "kpi" fictive non visible (signal pour KPI_COMPONENT_MAP)', () => {
    // Simule une future entrée kind:'kpi' (ex. kpiAlerts) — elle est toujours évaluée comme grid stat
    // si visible ; le rendu silencieux à null si KPI_COMPONENT_MAP[stat.key] absent est testé en RTL (defer 8b R3-ter).
    const fictif: StatDefinition = {
      key: 'kpiAlerts',
      title: 'Fictif',
      icon: 'AlertTriangle',
      width: 'half',
      defaultVisible: false,
      component: null,
      dataRequirements: [],
      category: 'taxonomie',
      kind: 'kpi',
      description: 'fictif',
    }
    expect(isComparisonGridStat(fictif, { kpiAlerts: true })).toBe(true)
    expect(isComparisonGridStat(fictif, { kpiAlerts: false })).toBe(false)
  })
})

describe('AC7 R3-bis — LIST_STAT_ORDER dérivé de STATS_REGISTRY via tableOrder', () => {
  it('deriveListStatOrder retourne ["listeEspeces", "listePatrimoniale"] dans cet ordre (préserve baseline pré-R3-bis)', () => {
    const order = deriveListStatOrder(STATS_REGISTRY)
    expect(order).toEqual(['listeEspeces', 'listePatrimoniale'])
  })

  it('listeEspeces a tableOrder=1 et listePatrimoniale a tableOrder=2', () => {
    const listeEspeces = STATS_REGISTRY.find(s => s.key === 'listeEspeces')!
    const listePatri = STATS_REGISTRY.find(s => s.key === 'listePatrimoniale')!
    expect(listeEspeces.tableOrder).toBe(1)
    expect(listePatri.tableOrder).toBe(2)
  })

  it('une 3e entrée table fictive avec tableOrder=3 est insérée en queue', () => {
    const fictif: StatDefinition = {
      key: 'listeFictive',
      title: 'Fictive',
      icon: 'List',
      width: 'full',
      defaultVisible: false,
      component: null,
      dataRequirements: [],
      category: 'liste',
      kind: 'table',
      description: 'fictif',
      tableOrder: 3,
    }
    const augmented = [...STATS_REGISTRY, fictif]
    const order = deriveListStatOrder(augmented)
    expect(order).toEqual(['listeEspeces', 'listePatrimoniale', 'listeFictive'])
  })

  it('une entrée table sans tableOrder fallback à 999 (queue stable, ordre déclaration)', () => {
    const sansOrdre: StatDefinition = {
      key: 'listeSansOrdre',
      title: 'Sans ordre',
      icon: 'List',
      width: 'full',
      defaultVisible: false,
      component: null,
      dataRequirements: [],
      category: 'liste',
      kind: 'table',
      description: 'sans ordre',
      // tableOrder volontairement absent → fallback 999
    }
    const augmented = [...STATS_REGISTRY, sansOrdre]
    const order = deriveListStatOrder(augmented)
    // listeEspeces (1), listePatrimoniale (2), puis listeSansOrdre (999, queue)
    expect(order).toEqual(['listeEspeces', 'listePatrimoniale', 'listeSansOrdre'])
  })
})

describe('AC8 R3-bis — helpers exportés isComparisonChartStat / TableStat / KpiStat', () => {
  it('isComparisonChartStat inclut kind:"chart" visible et exclut le reste', () => {
    const groupes = STATS_REGISTRY.find(s => s.key === 'groupes')!  // kind: 'chart'
    const liste = STATS_REGISTRY.find(s => s.key === 'listeEspeces')!  // kind: 'table'
    const kpi = STATS_REGISTRY.find(s => s.key === 'kpiCards')!  // kind: 'kpi'
    const carte = STATS_REGISTRY.find(s => s.key === 'cartePointages')!  // kind: 'map'
    const visible = { groupes: true, listeEspeces: true, kpiCards: true, cartePointages: true } as Record<string, boolean>
    expect(isComparisonChartStat(groupes, visible)).toBe(true)
    expect(isComparisonChartStat(liste, visible)).toBe(false)
    expect(isComparisonChartStat(kpi, visible)).toBe(false)
    expect(isComparisonChartStat(carte, visible)).toBe(false)
  })

  it('isComparisonTableStat inclut kind:"table" visible uniquement', () => {
    const liste = STATS_REGISTRY.find(s => s.key === 'listeEspeces')!
    const groupes = STATS_REGISTRY.find(s => s.key === 'groupes')!
    expect(isComparisonTableStat(liste, { listeEspeces: true })).toBe(true)
    expect(isComparisonTableStat(liste, { listeEspeces: false })).toBe(false)
    expect(isComparisonTableStat(groupes, { groupes: true })).toBe(false)
  })

  it('partition kind chart+table+kpi+map === STATS_REGISTRY.length (helpers consommés en prod et tests, AC8 sous-option 8a)', () => {
    const allVisible: Record<string, boolean> = {}
    STATS_REGISTRY.forEach(s => { allVisible[s.key] = true })
    const charts = STATS_REGISTRY.filter(s => isComparisonChartStat(s, allVisible))
    const tables = STATS_REGISTRY.filter(s => isComparisonTableStat(s, allVisible))
    const kpis = STATS_REGISTRY.filter(s => isComparisonKpiStat(s, allVisible))
    const maps = STATS_REGISTRY.filter(s => s.kind === 'map')
    expect(charts.length + tables.length + kpis.length + maps.length).toBe(STATS_REGISTRY.length)
  })
})
