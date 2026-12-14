// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StateCreator } from 'zustand'
import type { AppState } from './types'
import { STATS_REGISTRY } from '../../lib/statsRegistry'
import type { StatsKeys } from '../../lib/statsRegistry'
import type { ChartRenderMode } from '../../lib/chartMargins'
import { track } from '@/lib/analytics/track'

export type StatsSlice = Pick<AppState,
  | 'visibleStats' | 'statsOrder' | 'adminEnabledStats' | 'adminStatsLabels'
  | 'toggleStatVisibility' | 'setStatVisibility' | 'setStatsFromURL' | 'clearAllStats' | 'masquerStats'
  | 'chartRenderMode' | 'setChartRenderMode'
>

/**
 * ⛔ **Le store ne replie jamais, l'affichage replie** (story `backlog-sommaire-11b`, R6-5).
 * `statsOrder` est l'ORDRE DE CLIC BRUT : une stat activée s'ajoute en fin, sans doublon. Le
 * face-à-face des `half` est fait au rendu, par `ordonnerPourAffichage` (hooks
 * `useGroupesAffiches*`), qui seul voit les groupes : un repli ici serait global, contaminerait
 * l'ordre d'une section par la parité d'une autre, et ne se déferait plus. `?stats=` porte cet
 * ordre brut (Q6-1). Ne pas réintroduire `insertStatIntoOrder` ici : `ordreDeClicBrut.test.ts`.
 */
const ajouterEnFin = (ordre: readonly StatsKeys[], cle: StatsKeys): StatsKeys[] =>
  ordre.includes(cle) ? [...ordre] : [...ordre, cle]

export const createStatsSlice: StateCreator<AppState, [], [], StatsSlice> = (set) => ({
  // Mode de rendu des graphiques Nivo
  chartRenderMode: 'dashboard' as ChartRenderMode,
  setChartRenderMode: (mode: ChartRenderMode) => set({ chartRenderMode: mode }),

  // Statistiques visibles — dérivées depuis STATS_REGISTRY
  visibleStats: Object.fromEntries(
    STATS_REGISTRY.map(s => [s.key, s.defaultVisible])
  ) as Record<StatsKeys, boolean>,

  // Ordre d'affichage des stats — initialisation depuis les stats visibles par défaut
  statsOrder: STATS_REGISTRY.filter(s => s.defaultVisible).map(s => s.key) as StatsKeys[],

  // Stats activées en admin (null = pas de restriction / non initialisé)
  adminEnabledStats: null,

  // Labels personnalisés des stats
  adminStatsLabels: {},

  // Ordre de clic brut : l'activation ajoute en fin (story backlog-sommaire-11b, voir `ajouterEnFin`).
  toggleStatVisibility: (statKey) => {
    set((state) => {
      if (state.visibleStats[statKey]) {
        // Désactivation — retirer de l'ordre
        return {
          visibleStats: { ...state.visibleStats, [statKey]: false },
          statsOrder: state.statsOrder.filter(k => k !== statKey),
        }
      }
      // Activation — ajout en fin ; l'affichage replie
      return {
        visibleStats: { ...state.visibleStats, [statKey]: true },
        statsOrder: ajouterEnFin(state.statsOrder, statKey),
      }
    })
    // Mesure d'audience (story analytics-4, AC1) — @invariant-unchanged:INV-006
    // Émis à l'ACTIVATION COMME À LA DÉSACTIVATION : on mesure l'intérêt porté à une visu
    // (« celle-là, personne ne l'ouvre jamais »), pas son état final. Posé APRÈS le `set` et
    // HORS de l'updater, qui doit rester pur. `setStatVisibility`/`setStatsFromURL`/
    // `clearAllStats` restent MUETS : ce sont les chemins de restauration d'URL et de seed
    // admin, pas des clics — les compter transformerait un bootstrap en interaction.
    track('stat_toggle', { target: statKey })
  },

  setStatVisibility: (statKey, visible) => set((state) => {
    if (visible === state.visibleStats[statKey]) return {}
    if (!visible) {
      return {
        visibleStats: { ...state.visibleStats, [statKey]: false },
        statsOrder: state.statsOrder.filter(k => k !== statKey),
      }
    }
    // Activation — même ajout en fin que toggleStatVisibility
    return {
      visibleStats: { ...state.visibleStats, [statKey]: true },
      statsOrder: ajouterEnFin(state.statsOrder, statKey),
    }
  }),

  clearAllStats: () => set(() => ({
    visibleStats: Object.fromEntries(
      STATS_REGISTRY.map(s => [s.key, false])
    ) as Record<StatsKeys, boolean>,
    statsOrder: [],
  })),

  // Story backlog-sommaire-11a (AC7) : UN `set()`, donc un seul rendu et une seule écriture
  // d'adresse là où une surface la synchronise. Muette (comme `clearAllStats`) : « tout effacer »
  // une section n'est pas un clic sur une visu. @invariant-unchanged:INV-006
  masquerStats: (cles) => set((state) => {
    const masquees = new Set<string>(cles)
    const visibleStats = { ...state.visibleStats }
    for (const cle of masquees) if (Object.hasOwn(visibleStats, cle)) visibleStats[cle as StatsKeys] = false
    return { visibleStats, statsOrder: state.statsOrder.filter((k) => !masquees.has(k)) }
  }),

  setStatsFromURL: (keys) => set((state) => {
    // Dédoublonné : un lien `?stats=a,a,b` ne doit pas rendre deux fois `a` (clé React, case du chipset).
    const validKeys = Array.from(new Set(keys))
      .filter(k => STATS_REGISTRY.some(s => s.key === k))
      .filter(k => state.adminEnabledStats === null || state.adminEnabledStats.includes(k)) as StatsKeys[]
    const newVisibleStats = Object.fromEntries(
      STATS_REGISTRY.map(s => [s.key, validKeys.includes(s.key as StatsKeys)])
    ) as Record<StatsKeys, boolean>
    return {
      statsOrder: validKeys,
      visibleStats: newVisibleStats,
    }
  }),
})
