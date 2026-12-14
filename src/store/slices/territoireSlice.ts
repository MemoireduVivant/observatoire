// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StateCreator } from 'zustand'
import type { AppState } from './types'

export type TerritoireSlice = Pick<AppState,
  | 'activeTerritoireType' | 'activeTerritoireCode' | 'selectedZone'
  | 'clickToNavigateMode' | 'showStatsPanel' | 'statsPanelCommune'
  | 'setActiveTerritoireType' | 'setActiveTerritoireCode' | 'setSelectedZone'
  | 'setClickToNavigateMode' | 'setShowStatsPanel' | 'setStatsPanelCommune'
>

export const createTerritoireSlice: StateCreator<AppState, [], [], TerritoireSlice> = (set) => ({
  activeTerritoireType: 'com',
  activeTerritoireCode: null,
  selectedZone: null,
  clickToNavigateMode: false,
  showStatsPanel: false,
  statsPanelCommune: null,

  setActiveTerritoireType: (type) => set({ activeTerritoireType: type }),
  setActiveTerritoireCode: (code) => set({ activeTerritoireCode: code }),
  setSelectedZone: (zone) => set({ selectedZone: zone }),
  setClickToNavigateMode: (mode) => set({ clickToNavigateMode: mode }),
  setShowStatsPanel: (showStatsPanel) => set({ showStatsPanel }),
  setStatsPanelCommune: (statsPanelCommune) => set({ statsPanelCommune }),
})
