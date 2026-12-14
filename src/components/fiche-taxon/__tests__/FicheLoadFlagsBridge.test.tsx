// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Test COMPORTEMENTAL du gate de fetch lazy piloté par le `statsOrder` LIVE
 * (story 18-30, AC6b — Fix B). Câble les VRAIES pièces (sans DB, `fetch` mocké) :
 *   FicheStoreProvider → FicheLoadFlagsBridge (lit statsOrder live)
 *                      → merge OR monotone (latch) → useFicheTaxonData (fetch réel)
 *
 * Vérifie le cœur du bug : sur taxon, activer `calendarObs` (hors-défaut) déclenche
 * UN appel `/journalier/`. Séquence off→on→off→on ⇒ UN SEUL appel (latch anti-waterfall).
 * Sans `calendarObs` rendu ⇒ AUCUN appel `/journalier/` (garde SLO préservé).
 */
import { useCallback, useState } from 'react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, waitFor, act } from '@testing-library/react'
import { useFicheTaxonData } from '@/hooks/useFicheTaxonData'
import { FicheStoreProvider, useFicheStore } from '@/store/FicheStoreProvider'
import FicheLoadFlagsBridge from '../FicheLoadFlagsBridge'
import type { FicheLoadFlags } from '@/lib/fiches/ficheLoadFlags'

const statsPayload = {
  kpi: { nb_obs: 107721, nb_especes: 11, an_min: 1965, an_max: 2025, nb_zones: 87 },
  pheno: [{ mois_obs: 5, nb_obs: 600 }],
}
const especesPayload = {
  especes: [],
  statutsAgreges: { nbTotal: 11, nbLR: 0, parCategorie: {}, nbProtegees: 0, nbZnieff: 0 },
}

function makeFetchMock() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString()
    if (url.includes('/journalier'))
      return new Response(JSON.stringify({ journalier: [{ date_iso: '1965-01-01', nb_obs: 4 }] }), { status: 200 })
    if (url.includes('/territoires')) return new Response(JSON.stringify({ rows: [] }), { status: 200 })
    if (url.includes('/especes')) return new Response(JSON.stringify(especesPayload), { status: 200 })
    if (url.includes('/stats')) return new Response(JSON.stringify(statsPayload), { status: 200 })
    return new Response('not found', { status: 404 })
  })
}

// Capture l'action `composeStats` du store (sous le provider) pour piloter `statsOrder` LIVE.
let compose: ((statsOrder: string[]) => void) | null = null
function CaptureStoreActions() {
  const fn = useFicheStore((s) => s.composeStats)
  compose = fn
  return null
}

/** Reproduit le câblage réel de `FicheTaxonSupraContent` : plancher de flags + merge OR
 *  monotone alimenté par le bridge + fetch lazy via `useFicheTaxonData`. */
function Harness({ floor }: { floor: FicheLoadFlags }) {
  const [loadFlags, setLoadFlags] = useState<FicheLoadFlags>(floor)
  const merge = useCallback((live: FicheLoadFlags) => {
    setLoadFlags((prev) =>
      prev.loadJournalier === (prev.loadJournalier || live.loadJournalier) &&
      prev.loadStatuts === (prev.loadStatuts || live.loadStatuts) &&
      prev.loadStructure === (prev.loadStructure || live.loadStructure)
        ? prev
        : {
            loadStatuts: prev.loadStatuts || live.loadStatuts,
            loadStructure: prev.loadStructure || live.loadStructure,
            loadJournalier: prev.loadJournalier || live.loadJournalier,
          },
    )
  }, [])
  useFicheTaxonData('famille', 186076, loadFlags)
  return (
    <FicheStoreProvider ordreFiche={[]} context="taxon" statsOrder={[]} visibleStats={{}}>
      <FicheLoadFlagsBridge context="taxon" onLiveFlags={merge} />
      <CaptureStoreActions />
    </FicheStoreProvider>
  )
}

const NO_FLAGS: FicheLoadFlags = { loadStatuts: false, loadStructure: false, loadJournalier: false }

function journalierCalls(fetchMock: ReturnType<typeof makeFetchMock>): number {
  return fetchMock.mock.calls.filter((c) => String(c[0]).includes('/journalier')).length
}

beforeEach(() => {
  compose = null
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('Gate fetch lazy piloté par statsOrder LIVE (story 18-30)', () => {
  it('calendarObs JAMAIS rendu ⇒ AUCUN appel /journalier/ (garde SLO)', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness floor={NO_FLAGS} />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    // Laisse les effets lazy s'exécuter.
    await act(() => new Promise((r) => setTimeout(r, 20)))
    expect(journalierCalls(fetchMock)).toBe(0)
  })

  it('activer calendarObs (toggle live) ⇒ UN appel /journalier/ (cœur du fix)', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness floor={NO_FLAGS} />)
    await waitFor(() => expect(compose).not.toBeNull())
    await act(() => new Promise((r) => setTimeout(r, 20)))
    expect(journalierCalls(fetchMock)).toBe(0) // rien tant que non rendu

    act(() => compose!(['calendarObs']))
    await waitFor(() => expect(journalierCalls(fetchMock)).toBe(1))
  })

  it('séquence off→on→off→on ⇒ UN SEUL appel /journalier/ (latch anti-waterfall)', async () => {
    const fetchMock = makeFetchMock()
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness floor={NO_FLAGS} />)
    await waitFor(() => expect(compose).not.toBeNull())

    act(() => compose!(['calendarObs'])) // on
    await waitFor(() => expect(journalierCalls(fetchMock)).toBe(1))
    act(() => compose!([])) // off
    await act(() => new Promise((r) => setTimeout(r, 20)))
    act(() => compose!(['calendarObs'])) // on à nouveau
    await act(() => new Promise((r) => setTimeout(r, 20)))

    expect(journalierCalls(fetchMock)).toBe(1) // le OR monotone latch le flag → pas de re-fetch
  })
})
