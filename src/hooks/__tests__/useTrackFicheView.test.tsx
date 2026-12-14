// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC2/AC5 — `useTrackFicheView` (story analytics-2).
 *
 * Le hook partagé qui émet `fiche_view`. L'exigence dure est l'**unicité par identité** :
 * une fiche est re-rendue en permanence (cross-filtering, effets lazy des cubes/journalier,
 * re-fetch filtré 17-7), et sous `StrictMode` les effets sont doublés en dev. Un compteur
 * de vues faux est un chiffre servi à un élu — pas une coquille cosmétique.
 */
import React, { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { track } from '@/lib/analytics/track'
import { useTrackFicheView } from '../useTrackFicheView'

vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))

const mockTrack = vi.mocked(track)

beforeEach(() => vi.clearAllMocks())

const strict = ({ children }: { children: React.ReactNode }) => <StrictMode>{children}</StrictMode>

describe('useTrackFicheView', () => {
  it('émet fiche_view une fois au montage — target = cd_ref, meta = { rang }', () => {
    renderHook(() => useTrackFicheView('espece', 60630))

    expect(mockTrack).toHaveBeenCalledTimes(1)
    expect(mockTrack).toHaveBeenCalledWith('fiche_view', {
      target: '60630',
      meta: { rang: 'espece' },
    })
  })

  it("n'émet qu'une fois sous StrictMode", () => {
    renderHook(() => useTrackFicheView('espece', 60630), { wrapper: strict })

    expect(mockTrack).toHaveBeenCalledTimes(1)
  })

  it("n'émet pas à nouveau sur un re-render à identité constante", () => {
    const { rerender } = renderHook(() => useTrackFicheView('classe', 359))
    rerender()
    rerender()

    expect(mockTrack).toHaveBeenCalledTimes(1)
  })

  it('émet à nouveau quand le cd_ref change (navigation fiche → fiche)', () => {
    const { rerender } = renderHook(({ id }: { id: number }) => useTrackFicheView('espece', id), {
      initialProps: { id: 60630 },
    })
    rerender({ id: 61153 })

    expect(mockTrack).toHaveBeenCalledTimes(2)
    expect(mockTrack).toHaveBeenNthCalledWith(2, 'fiche_view', {
      target: '61153',
      meta: { rang: 'espece' },
    })
  })

  it('émet à nouveau quand le rang change à cd_ref constant', () => {
    const { rerender } = renderHook(
      ({ rang }: { rang: 'espece' | 'classe' }) => useTrackFicheView(rang, 359),
      { initialProps: { rang: 'classe' as const } }
    )
    rerender({ rang: 'espece' as const })

    expect(mockTrack).toHaveBeenCalledTimes(2)
  })

  it("n'émet rien tant que l'identité est incomplète (null)", () => {
    const { rerender } = renderHook(
      ({ id }: { id: number | null }) => useTrackFicheView('espece', id),
      { initialProps: { id: null as number | null } }
    )
    expect(mockTrack).not.toHaveBeenCalled()

    rerender({ id: 60630 })
    expect(mockTrack).toHaveBeenCalledTimes(1)
  })

  it("n'émet rien si le rang est null", () => {
    renderHook(() => useTrackFicheView(null, 60630))

    expect(mockTrack).not.toHaveBeenCalled()
  })

  it('ne met aucune donnée nominative dans le payload (cd_ref + rang, rien d’autre)', () => {
    renderHook(() => useTrackFicheView('famille', 187248))

    const [, payload] = mockTrack.mock.calls[0]
    expect(Object.keys(payload ?? {}).sort()).toEqual(['meta', 'target'])
    expect(Object.keys(payload?.meta ?? {})).toEqual(['rang'])
  })
})
