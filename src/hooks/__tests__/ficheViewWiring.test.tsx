// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC2/AC5 — le CÂBLAGE de `fiche_view` dans les deux hooks orchestrateurs
 * (story analytics-2).
 *
 * `useTrackFicheView.test.tsx` prouve le hook isolément ; celui-ci prouve qu'il est
 * réellement appelé depuis `useFicheEspeceData` et `useFicheTaxonData` — la seule chose
 * qui fasse remonter un chiffre en base. Sans lui, retirer l'appel d'un des deux hooks
 * laisserait la suite verte et la moitié des fiches muettes.
 *
 * `fetch` est stubbé sur une promesse qui ne se résout jamais : l'émission est un effet
 * de bord INDÉPENDANT du chargement (une fiche ouverte est une fiche vue, même sans
 * données), et on évite tout bruit de `console.error`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { track } from '@/lib/analytics/track'
import { useFicheEspeceData } from '../useFicheEspeceData'
import { useFicheTaxonData } from '../useFicheTaxonData'

vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))

const mockTrack = vi.mocked(track)

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
})
afterEach(() => vi.unstubAllGlobals())

describe('câblage fiche_view', () => {
  it('useFicheEspeceData émet fiche_view une fois, rang espece', () => {
    renderHook(() => useFicheEspeceData(60630))

    expect(mockTrack).toHaveBeenCalledTimes(1)
    expect(mockTrack).toHaveBeenCalledWith('fiche_view', {
      target: '60630',
      meta: { rang: 'espece' },
    })
  })

  it('useFicheTaxonData émet fiche_view une fois, avec son rang supra', () => {
    renderHook(() => useFicheTaxonData('classe', 359))

    expect(mockTrack).toHaveBeenCalledTimes(1)
    expect(mockTrack).toHaveBeenCalledWith('fiche_view', {
      target: '359',
      meta: { rang: 'classe' },
    })
  })

  it("n'émet rien quand l'identité est nulle (garde des deux hooks)", () => {
    renderHook(() => useFicheEspeceData(null))
    renderHook(() => useFicheTaxonData(null, null))

    expect(mockTrack).not.toHaveBeenCalled()
  })

  it("les effets lazy ne re-déclenchent pas d'émission (cubes / journalier)", () => {
    const { rerender } = renderHook(
      ({ load }: { load: boolean }) => useFicheTaxonData('classe', 359, { loadJournalier: load }),
      { initialProps: { load: false } }
    )
    rerender({ load: true })

    expect(mockTrack).toHaveBeenCalledTimes(1)
  })
})
