// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useDrillLock } from '../useDrillLock'
import { useAppStore } from '../../store/useAppStore'

afterEach(() => {
  act(() => {
    // Le store est un SINGLETON : ce fichier doit rendre l'état qu'il a trouvé, verrou ET
    // filtres. Le 4ᵉ test pose `selectedOrdre` ; l'oublier ici le laisserait fuiter vers tout
    // test ajouté ensuite, qui échouerait (ou passerait) pour une raison absente de son corps.
    useAppStore.getState().setIsViewLocked(false)
    useAppStore.getState().clearFilters()
  })
})

describe('useDrillLock', () => {
  it('vaut false en vue libre — le drill reste un geste disponible', () => {
    const { result } = renderHook(() => useDrillLock())
    expect(result.current).toBe(false)
  })

  it('vaut true dès que la vue est figée (`?lock=1`)', () => {
    const { result } = renderHook(() => useDrillLock())

    act(() => {
      useAppStore.getState().setIsViewLocked(true)
    })

    expect(result.current).toBe(true)
  })

  it('est RÉACTIF au relâchement du verrou (le hook n’est pas un instantané de montage)', () => {
    const { result } = renderHook(() => useDrillLock())

    act(() => {
      useAppStore.getState().setIsViewLocked(true)
    })
    expect(result.current).toBe(true)

    act(() => {
      useAppStore.getState().setIsViewLocked(false)
    })
    expect(result.current).toBe(false)
  })

  it('ne dépend PAS des filtres : poser un filtre ne verrouille rien', () => {
    const { result } = renderHook(() => useDrillLock())

    act(() => {
      useAppStore.getState().setFilter('selectedOrdre', 'Lepidoptera')
    })

    expect(result.current).toBe(false)
  })
})
