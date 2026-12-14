// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `masquerStats`, « tout effacer » d'une section en un geste (story `backlog-sommaire-11a`, AC7) :
 * un seul `set()` dans chacun des deux stores, donc un abonné notifié exactement une fois.
 * Le mutisme pour la mesure d'audience est gardé par `analytics.filterApply.test.ts`.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { useAppStore } from '../useAppStore'
import { createFicheStore } from '../ficheStore'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import type { StatsKeys } from '@/lib/statsRegistry'

describe('masquerStats, territoire', () => {
  beforeEach(() => {
    useAppStore.getState().setStatsFromURL(['groupes', 'phenologie', 'listesRouges'])
  })

  it('éteint les clés, les retire de statsOrder, en une seule notification', () => {
    let notifications = 0
    const desabonner = useAppStore.subscribe(() => notifications++)
    useAppStore.getState().masquerStats(['groupes', 'listesRouges'])
    desabonner()

    const { visibleStats, statsOrder } = useAppStore.getState()
    expect(notifications).toBe(1)
    expect(statsOrder).toEqual(['phenologie'])
    expect(visibleStats.groupes).toBe(false)
    expect(visibleStats.listesRouges).toBe(false)
    expect(visibleStats.phenologie).toBe(true)
  })

  it('une clé inconnue du registre n’entre pas dans visibleStats', () => {
    useAppStore.getState().masquerStats(['cleInconnue'])
    const { visibleStats } = useAppStore.getState()
    expect(Object.keys(visibleStats).sort()).toEqual(STATS_REGISTRY.map((s) => s.key as StatsKeys).sort())
  })
})

describe('masquerStats, fiche', () => {
  it('éteint les clés, les retire de statsOrder, marque le store modifié, en une seule notification', () => {
    const store = createFicheStore({
      statsOrder: ['fiche.kpi', 'phenologie', 'groupes'],
      visibleStats: { 'fiche.kpi': true, phenologie: true, groupes: true },
    })
    let notifications = 0
    const desabonner = store.subscribe(() => notifications++)
    store.getState().masquerStats(['phenologie', 'groupes'])
    desabonner()

    const { visibleStats, statsOrder, statsDirty } = store.getState()
    expect(notifications).toBe(1)
    expect(statsOrder).toEqual(['fiche.kpi'])
    expect(visibleStats).toEqual({ 'fiche.kpi': true, phenologie: false, groupes: false })
    expect(statsDirty).toBe(true)
  })
})
