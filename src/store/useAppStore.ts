// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { create } from 'zustand'
import { createMapSlice } from './slices/mapSlice'
import { createFiltersSlice } from './slices/filtersSlice'
import { createTerritoireSlice } from './slices/territoireSlice'
import { createStatsSlice } from './slices/statsSlice'
import { createAdminSlice } from './slices/adminSlice'
import { createNotificationSlice } from './slices/notificationSlice'
import { createActiveNodeSlice } from './slices/activeNodeSlice'
import type { AppState } from './slices/types'

export type { AppState }

export const useAppStore = create<AppState>()((...args) => ({
  ...createMapSlice(...args),
  ...createFiltersSlice(...args),
  ...createTerritoireSlice(...args),
  ...createStatsSlice(...args),
  ...createAdminSlice(...args),
  ...createNotificationSlice(...args),
  ...createActiveNodeSlice(...args),
}))
