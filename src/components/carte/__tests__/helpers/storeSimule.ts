// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le store simulé des tests d'une carte indisponible : `useAppStore` lit `etatStore.courant`, que le
 * test remplace. Usage : `vi.mock('@/store/useAppStore', () => import('./helpers/storeSimule'))`.
 * À part de `surfacesCarte`, qui importe les cartes : le simuler là ferait un import circulaire.
 */
import { vi } from 'vitest'
import { createMockStoreState } from '@/test/mockStore'

export const etatStore = { courant: createMockStoreState() as Record<string, unknown> }

export const useAppStore = Object.assign(
  vi.fn((selecteur?: (s: unknown) => unknown) => (selecteur ? selecteur(etatStore.courant) : etatStore.courant)),
  { getState: () => etatStore.courant },
)
