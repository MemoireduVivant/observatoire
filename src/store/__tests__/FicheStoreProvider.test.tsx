// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `FicheStoreProvider` : dérivation d'init du flag admin « année en cours » (story 18-29).
 *
 * Vérifie le seam `showIncompleteYear` (prop d'init descendue le long de `defautAnneeDebut`) →
 * `filters.excludeIncompleteYear` du store fiche, avec la MÊME polarité que le territoire
 * (`adminSlice` : `excludeIncompleteYear = !(show_incomplete_year === true)`). Aucune lecture
 * d'`adminSlice` (isolation store AD1/CS4 — garde grep dans `ficheStore.test.ts`).
 */
import { createElement, type ReactNode } from 'react'
import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { FicheStoreProvider, useFicheStore } from '../FicheStoreProvider'

function wrapper(props: { showIncompleteYear?: boolean; defautAnneeDebut?: number | null }) {
  function Wrapper({ children }: { children: ReactNode }) {
    return createElement(FicheStoreProvider, props, children)
  }
  return Wrapper
}

describe('FicheStoreProvider — flag « année en cours » (18-29, AC1/AC2)', () => {
  it('T9 — showIncompleteYear=false → excludeIncompleteYear === true (année exclue)', () => {
    const { result } = renderHook(() => useFicheStore((s) => s.filters.excludeIncompleteYear), {
      wrapper: wrapper({ showIncompleteYear: false }),
    })
    expect(result.current).toBe(true)
  })

  it('T9bis — showIncompleteYear=true → excludeIncompleteYear === false (année incluse + pastille)', () => {
    const { result } = renderHook(() => useFicheStore((s) => s.filters.excludeIncompleteYear), {
      wrapper: wrapper({ showIncompleteYear: true }),
    })
    expect(result.current).toBe(false)
  })

  it('T10 — prop absente → fallback excludeIncompleteYear === true (défaut sûr, AC2)', () => {
    const { result } = renderHook(() => useFicheStore((s) => s.filters.excludeIncompleteYear), {
      wrapper: wrapper({}),
    })
    expect(result.current).toBe(true)
  })

  it('T10bis — coexiste avec defautAnneeDebut sans l\'écraser (seam partagé)', () => {
    const { result } = renderHook(() => useFicheStore((s) => s.filters), {
      wrapper: wrapper({ showIncompleteYear: true, defautAnneeDebut: 2000 }),
    })
    expect(result.current.excludeIncompleteYear).toBe(false)
    expect(result.current.annee).toEqual({ min: 2000, max: null })
  })

  it('reset() PRÉSERVE le flag admin (contrainte de cadrage, pas un filtre utilisateur)', () => {
    const { result } = renderHook(
      () => ({
        flag: useFicheStore((s) => s.filters.excludeIncompleteYear),
        reset: useFicheStore((s) => s.reset),
      }),
      { wrapper: wrapper({ showIncompleteYear: true }) },
    )
    expect(result.current.flag).toBe(false)
    act(() => result.current.reset())
    // Après « Tout effacer » sur la MÊME instance, le flag admin reste false (année toujours montrée).
    expect(result.current.flag).toBe(false)
  })
})
