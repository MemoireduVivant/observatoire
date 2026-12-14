// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-7-surcouche-observations` : le hook de la surcouche.
 *
 * AC3 (aucun POST sans filtre d'observation), AC4 (une requête pour une rafale, annulation de
 * l'appel en vol, montages concurrents partagés, clé normalisée), AC7 (l'état précédent pendant le
 * calcul), AC8 (échec nommé).
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useSurcoucheObservations, __viderSurcouche, DEBOUNCE_SURCOUCHE_MS } from '../useSurcoucheObservations'
import { FILTRES_OBSERVATION_VIDES, type FiltresObservation } from '@/lib/especes/surcoucheObservations'

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

function reponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as unknown as Response
}

const corpsReponse = (n: number) => ({ lignes: [[1, 1, n, null]], groupes: [], somme_lieux: false })
const f = (p: Partial<FiltresObservation>): FiltresObservation => ({ ...FILTRES_OBSERVATION_VIDES, ...p })

async function attendreAntiRebond() {
  await act(async () => {
    vi.advanceTimersByTime(DEBOUNCE_SURCOUCHE_MS)
    for (let i = 0; i < 5; i++) await Promise.resolve()
  })
}

const corpsEnvoye = (i = 0) => JSON.parse((mockFetch.mock.calls[i][1] as RequestInit).body as string)

beforeEach(() => {
  mockFetch.mockReset()
  __viderSurcouche()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('AC3 : pas de surcouche sans filtre d’observation', () => {
  it('aucun POST, état inactif', async () => {
    const { result } = renderHook(() => useSurcoucheObservations(FILTRES_OBSERVATION_VIDES))
    await attendreAntiRebond()
    expect(mockFetch).not.toHaveBeenCalled()
    expect(result.current).toEqual({ statut: 'inactif' })
  })
})

describe('AC4 : une requête par état', () => {
  it('un POST après l’anti-rebond, corps normalisé, réponse servie', async () => {
    mockFetch.mockResolvedValue(reponse(corpsReponse(7)))
    const { result } = renderHook(() => useSurcoucheObservations(f({ mois: [6, 5] })))
    // Dès le premier rendu : en calcul, jamais « inactif » sous un filtre posé.
    expect(result.current).toEqual({ statut: 'chargement', precedente: null })
    expect(mockFetch).not.toHaveBeenCalled()
    await attendreAntiRebond()
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockFetch.mock.calls[0][0]).toBe('/api/especes/surcouche/')
    expect((mockFetch.mock.calls[0][1] as RequestInit).method).toBe('POST')
    expect(corpsEnvoye()).toEqual({ mois: [5, 6] })
    expect(result.current).toEqual({ statut: 'pret', reponse: corpsReponse(7) })
  })

  it('une rafale de changements : un seul appel, pour le dernier état', async () => {
    mockFetch.mockResolvedValue(reponse(corpsReponse(7)))
    const { rerender } = renderHook(({ filtres }) => useSurcoucheObservations(filtres), {
      initialProps: { filtres: f({ mois: [5] }) },
    })
    for (const mois of [[5, 6], [5, 6, 7], [4]]) {
      await act(async () => {
        vi.advanceTimersByTime(100)
      })
      rerender({ filtres: f({ mois }) })
    }
    await attendreAntiRebond()
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(corpsEnvoye()).toEqual({ mois: [4] })
  })

  it('un état équivalent (ordre des mois) ne relance rien', async () => {
    mockFetch.mockResolvedValue(reponse(corpsReponse(7)))
    const { rerender } = renderHook(({ filtres }) => useSurcoucheObservations(filtres), {
      initialProps: { filtres: f({ mois: [5, 6] }) },
    })
    await attendreAntiRebond()
    rerender({ filtres: f({ mois: [6, 5] }) })
    await attendreAntiRebond()
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('changer d’état annule l’appel en vol', async () => {
    let signalA: AbortSignal | undefined
    mockFetch.mockImplementationOnce((_u: string, init: RequestInit) => {
      signalA = init.signal ?? undefined
      return new Promise(() => {})
    })
    mockFetch.mockResolvedValueOnce(reponse(corpsReponse(9)))
    const { result, rerender } = renderHook(({ filtres }) => useSurcoucheObservations(filtres), {
      initialProps: { filtres: f({ mois: [5] }) },
    })
    await attendreAntiRebond()
    expect(signalA?.aborted).toBe(false)
    rerender({ filtres: f({ mois: [6] }) })
    expect(signalA?.aborted).toBe(true)
    await attendreAntiRebond()
    expect(result.current).toEqual({ statut: 'pret', reponse: corpsReponse(9) })
  })

  it('deux montages concurrents (liste ×2, KPI…) partagent la requête', async () => {
    mockFetch.mockResolvedValue(reponse(corpsReponse(7)))
    const a = renderHook(() => useSurcoucheObservations(f({ anneeMin: 2015 })))
    const b = renderHook(() => useSurcoucheObservations(f({ anneeMin: 2015 })))
    await attendreAntiRebond()
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(a.result.current.statut).toBe('pret')
    expect(b.result.current.statut).toBe('pret')
  })

  it('un montage qui part n’annule pas la requête que l’autre attend', async () => {
    let signal: AbortSignal | undefined
    let resoudre: (r: Response) => void = () => {}
    mockFetch.mockImplementationOnce((_u: string, init: RequestInit) => {
      signal = init.signal ?? undefined
      return new Promise<Response>((r) => (resoudre = r))
    })
    const a = renderHook(() => useSurcoucheObservations(f({ anneeMin: 2015 })))
    const b = renderHook(() => useSurcoucheObservations(f({ anneeMin: 2015 })))
    await attendreAntiRebond()
    a.unmount()
    expect(signal?.aborted).toBe(false)
    await act(async () => {
      resoudre(reponse(corpsReponse(3)))
      for (let i = 0; i < 5; i++) await Promise.resolve()
    })
    expect(b.result.current).toEqual({ statut: 'pret', reponse: corpsReponse(3) })
    b.unmount()
  })

  it('revenir à un état déjà vu : servi du cache, sans requête', async () => {
    mockFetch.mockResolvedValueOnce(reponse(corpsReponse(1))).mockResolvedValueOnce(reponse(corpsReponse(2)))
    const { result, rerender } = renderHook(({ filtres }) => useSurcoucheObservations(filtres), {
      initialProps: { filtres: f({ mois: [5] }) },
    })
    await attendreAntiRebond()
    rerender({ filtres: f({ mois: [6] }) })
    await attendreAntiRebond()
    rerender({ filtres: f({ mois: [5] }) })
    expect(result.current).toEqual({ statut: 'pret', reponse: corpsReponse(1) })
    await attendreAntiRebond()
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })
})

describe('AC7 : l’état précédent pendant le calcul', () => {
  it('la réponse affichée reste disponible pendant le calcul suivant', async () => {
    mockFetch.mockResolvedValueOnce(reponse(corpsReponse(1))).mockImplementationOnce(() => new Promise(() => {}))
    const { result, rerender } = renderHook(({ filtres }) => useSurcoucheObservations(filtres), {
      initialProps: { filtres: f({ mois: [5] }) },
    })
    await attendreAntiRebond()
    rerender({ filtres: f({ mois: [6] }) })
    expect(result.current).toEqual({ statut: 'chargement', precedente: corpsReponse(1) })
  })

  it('retirer le filtre oublie l’état précédent (l’écran montrait le catalogue)', async () => {
    mockFetch.mockResolvedValueOnce(reponse(corpsReponse(1))).mockImplementationOnce(() => new Promise(() => {}))
    const { result, rerender } = renderHook(({ filtres }) => useSurcoucheObservations(filtres), {
      initialProps: { filtres: f({ mois: [5] }) },
    })
    await attendreAntiRebond()
    rerender({ filtres: FILTRES_OBSERVATION_VIDES })
    expect(result.current).toEqual({ statut: 'inactif' })
    await act(async () => {
      await Promise.resolve()
    })
    rerender({ filtres: f({ mois: [7] }) })
    expect(result.current).toEqual({ statut: 'chargement', precedente: null })
  })
})

describe('AC8 : échec nommé', () => {
  it.each([
    [503, { erreur: 'indisponible' }, 'indisponible'],
    [503, { erreur: 'delai' }, 'delai'],
    [500, { erreur: 'Erreur serveur interne' }, 'reseau'],
  ])('HTTP %i → motif %s', async (status, body, motif) => {
    mockFetch.mockResolvedValue(reponse(body, status))
    const { result } = renderHook(() => useSurcoucheObservations(f({ mois: [5] })))
    await attendreAntiRebond()
    expect(result.current).toEqual({ statut: 'erreur', motif })
  })

  it('panne réseau → motif reseau', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'))
    const { result } = renderHook(() => useSurcoucheObservations(f({ mois: [5] })))
    await attendreAntiRebond()
    expect(result.current).toEqual({ statut: 'erreur', motif: 'reseau' })
  })

  it('réponse mal formée → échec, jamais une surcouche vide', async () => {
    mockFetch.mockResolvedValue(reponse({ lignes: 'x' }))
    const { result } = renderHook(() => useSurcoucheObservations(f({ mois: [5] })))
    await attendreAntiRebond()
    expect(result.current.statut).toBe('erreur')
  })
})
