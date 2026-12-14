// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Câblage du marqueur `degrade` de la CARTE — story `backlog-fix-pnr-points-calendar-500` (A5),
 * AC11, posé en revue adverse le 2026-09-13.
 *
 * ⛔ **Ce qui manquait, et pourquoi c'était le trou le plus silencieux du lot.** La route est
 * prouvée (`territoires-degrade-volume.test.ts`), l'encart est prouvé
 * (`CalendarObservations.test.tsx`) — mais le maillon qui porte le marqueur de l'une à l'autre,
 * côté carte, n'était couvert par rien. Mutation exécutée : remplacer
 * `setDegrade(normaliseDegrade(...))` par `setDegrade(null)` laissait **4 418 tests verts**,
 * et le PNR Baie de Somme rendait de nouveau une carte vide, sans un mot — le symptôme
 * d'origine à l'identique, derrière une route pourtant correcte.
 *
 * C'est la figure que le dépôt garde déjà ailleurs (`maxZoomCablage2615.test.ts`,
 * `statutsConfigCablageFiche.s6.test.ts`) : un câblage perdu ne casse rien, il éteint.
 */
import { renderHook, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/utils/csvLoader', () => ({ loadTerritoirePoints: vi.fn() }))

import { loadTerritoirePoints } from '@/utils/csvLoader'
import { useObsMapData } from '../useObsMapData'

const mockLoad = vi.mocked(loadTerritoirePoints)

const payload = (meta: Record<string, unknown>) =>
  ({ type: 'FeatureCollection', features: [], meta }) as never

beforeEach(() => { mockLoad.mockReset() })

describe('AC11 — le marqueur `degrade` de la route atteint le composant', () => {
  it('⛔ un territoire trop volumineux REMONTE son marqueur, il ne disparaît pas en chemin', async () => {
    mockLoad.mockResolvedValue(payload({ degrade: { raison: 'volume', nbObs: 509_447, seuil: 300_000 } }))

    const { result } = renderHook(() => useObsMapData('pnr', 'FR8000057'))

    await waitFor(() => expect(result.current.isFetching).toBe(false))
    expect(result.current.degrade).toEqual({ raison: 'volume', nbObs: 509_447, seuil: 300_000 })
  })

  it('une coupure de la ceinture remonte aussi, avec sa raison propre et nbObs null', async () => {
    mockLoad.mockResolvedValue(payload({ degrade: { raison: 'coupure', nbObs: null, seuil: 300_000 } }))

    const { result } = renderHook(() => useObsMapData('pnr', 'FR8000057'))

    await waitFor(() => expect(result.current.isFetching).toBe(false))
    expect(result.current.degrade?.raison).toBe('coupure')
  })

  it('un territoire ordinaire ne porte AUCUN marqueur (non-régression AC19)', async () => {
    mockLoad.mockResolvedValue(payload({ truncated: false, returned: 0, limit: 25000 }))

    const { result } = renderHook(() => useObsMapData('com', '80021'))

    await waitFor(() => expect(result.current.isFetching).toBe(false))
    expect(result.current.degrade).toBeNull()
  })

  it('⚠️ un marqueur MAL FORMÉ est écarté, jamais propagé tel quel', async () => {
    // Sans `normaliseDegrade`, un `degrade` sans `nbObs` atteignait l'encart et y levait un
    // `TypeError` : sur la carte, l'encart n'est sous aucun `DashboardErrorBoundary`.
    mockLoad.mockResolvedValue(payload({ degrade: { raison: 'inconnue' } }))

    const { result } = renderHook(() => useObsMapData('pnr', 'FR8000057'))

    await waitFor(() => expect(result.current.isFetching).toBe(false))
    expect(result.current.degrade).toBeNull()
  })

  it('⚠️ `degrade` est REMIS À NULL au changement de territoire : il ne colle pas au suivant', async () => {
    mockLoad.mockResolvedValue(payload({ degrade: { raison: 'volume', nbObs: 509_447, seuil: 300_000 } }))
    const { result, rerender } = renderHook(
      ({ t, c }) => useObsMapData(t, c),
      { initialProps: { t: 'pnr', c: 'FR8000057' } },
    )
    await waitFor(() => expect(result.current.degrade).not.toBeNull())

    mockLoad.mockResolvedValue(payload({ truncated: false, returned: 0, limit: 25000 }))
    rerender({ t: 'com', c: '80021' })

    await waitFor(() => expect(result.current.degrade).toBeNull())
  })
})
