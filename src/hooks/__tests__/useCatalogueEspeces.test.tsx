// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — hook `useCatalogueEspeces` + `facetCatalogue` (Story 10-5,
 * dédup module-level backlog-fiches-cache-24h-dedup-catalogue).
 *
 * Vérifie : fetch 1× au montage, abort au démontage, faceting client-side,
 * la NON-écriture du store Zustand (frontière données AD4, garde grep-style),
 * les états loading / error / vide, ET la dédup entre montages concurrents
 * (plusieurs composants de /especes montent chacun leur instance du hook).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { StrictMode } from 'react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useCatalogueEspeces, facetCatalogue } from '../useCatalogueEspeces'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { encoderCatalogue } from '@/lib/especes/catalogueCompact'

function espece(partial: Partial<EspeceCatalogue>): EspeceCatalogue {
  return {
    cd_ref: 1,
    nom_valide: null,
    nom_vern: null,
    group1_inpn: null,
    group2_inpn: null,
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordre: 'Passeriformes',
    famille: 'Turdidae',
    cd_ref_regne: null,
    cd_ref_phylum: null,
    cd_ref_classe: null,
    cd_ref_ordre: null,
    cd_ref_famille: null,
    nb_obs: 10,
    nb_communes: 2,
    ...partial,
  }
}

const CATALOGUE: EspeceCatalogue[] = [
  espece({ cd_ref: 1, classe: 'Aves', famille: 'Turdidae' }),
  espece({ cd_ref: 2, classe: 'Aves', famille: 'Paridae' }),
  espece({ cd_ref: 3, classe: 'Mammalia', famille: 'Mustelidae' }),
]

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

// ─── facetCatalogue (fonction pure) ──────────────────────────────────────────

describe('facetCatalogue', () => {
  it('retourne le catalogue intégral si aucune facette active', () => {
    expect(facetCatalogue(CATALOGUE, {})).toBe(CATALOGUE)
    expect(facetCatalogue(CATALOGUE, { selectedClasse: null, selectedFamille: [] })).toBe(CATALOGUE)
  })

  it('filtre sur une facette simple (selectedClasse)', () => {
    const res = facetCatalogue(CATALOGUE, { selectedClasse: 'Aves' })
    expect(res.map((e) => e.cd_ref)).toEqual([1, 2])
  })

  it('filtre sur un array de valeurs (multi-sélection)', () => {
    const res = facetCatalogue(CATALOGUE, { selectedFamille: ['Turdidae', 'Mustelidae'] })
    expect(res.map((e) => e.cd_ref)).toEqual([1, 3])
  })

  it('intersecte plusieurs facettes (AND)', () => {
    const res = facetCatalogue(CATALOGUE, { selectedClasse: 'Aves', selectedFamille: 'Paridae' })
    expect(res.map((e) => e.cd_ref)).toEqual([2])
  })

  it('gère une valeur taxo null côté espèce (group2_inpn manquant)', () => {
    const cat = [espece({ cd_ref: 9, group2_inpn: null })]
    expect(facetCatalogue(cat, { selectedGroup2: 'Mammifères' })).toHaveLength(0)
  })
})

// ─── useCatalogueEspeces (hook) ──────────────────────────────────────────────

/**
 * ⛔ **Story B4 — le corps servi est ENCODÉ PAR LA FONCTION DU SERVEUR, jamais épelé à la
 * main.** Depuis B4 la route sert la forme compacte (`{ v, sp, l, e }`) et
 * `loadCatalogueEspeces` la décode. Un stub qui continuerait de servir la forme plate ferait
 * lever le décodeur — ici bruyamment, tant mieux ; mais un stub qui épellerait la forme
 * compacte **à la main** divergerait au premier changement de position, **en silence**. Même
 * discipline que la fixture E2E (D6).
 */
function stubFetchCatalogue(catalogue: EspeceCatalogue[]) {
  return stubFetch(encoderCatalogue(catalogue))
}

function stubFetch(body: unknown, status = 200) {
  const signals: AbortSignal[] = []
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.signal) signals.push(init.signal)
    return new Response(JSON.stringify(body), { status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, signals }
}

describe('useCatalogueEspeces', () => {
  it('fetch le catalogue une seule fois au montage', async () => {
    const { fetchMock } = stubFetchCatalogue(CATALOGUE)
    const { result } = renderHook(() => useCatalogueEspeces())

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.catalogue).toHaveLength(3)
    expect(result.current.error).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect((fetchMock.mock.calls[0][0] as string)).toContain('/api/especes/catalogue')
  })

  it('annule la requête (abort) au démontage', async () => {
    const { signals } = stubFetchCatalogue(CATALOGUE)
    const { unmount } = renderHook(() => useCatalogueEspeces())
    unmount()
    expect(signals.length).toBeGreaterThan(0)
    expect(signals.every((s) => s.aborted)).toBe(true)
  })

  it('expose un faceting client-side qui réduit le catalogue (sans refetch)', async () => {
    const { fetchMock } = stubFetchCatalogue(CATALOGUE)
    const { result } = renderHook(() => useCatalogueEspeces())
    await waitFor(() => expect(result.current.loading).toBe(false))

    const filtered = result.current.facet({ selectedClasse: 'Mammalia' })
    expect(filtered.map((e) => e.cd_ref)).toEqual([3])
    // Faceting = pur mémoire, aucun fetch supplémentaire.
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('passe en error sur échec réseau (HTTP 500)', async () => {
    stubFetch({ error: 'boom' }, 500)
    const { result } = renderHook(() => useCatalogueEspeces())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe('Erreur chargement du catalogue')
    expect(result.current.catalogue).toEqual([])
  })

  it('catalogue vide est un état légitime (pas une erreur)', async () => {
    stubFetchCatalogue([])
    const { result } = renderHook(() => useCatalogueEspeces())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.catalogue).toEqual([])
    expect(result.current.error).toBeNull()
  })

  it('fonctionne sous StrictMode (double-montage dev) sans casser', async () => {
    stubFetchCatalogue(CATALOGUE)
    const { result } = renderHook(() => useCatalogueEspeces(), { wrapper: StrictMode })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.catalogue).toHaveLength(3)
  })

  it('dédoublonne le fetch entre plusieurs montages simultanés (page /especes réelle)', async () => {
    // Reproduit le montage simultané réel de /especes : EspecesPageClient +
    // FiltresTaxoDropdowns + Zone5Especes montent chacun leur propre instance
    // du hook. Sans dédup module-level, ce serait 3 fetch réseau (398 Ko × 3).
    const { fetchMock } = stubFetchCatalogue(CATALOGUE)
    const a = renderHook(() => useCatalogueEspeces())
    const b = renderHook(() => useCatalogueEspeces())
    const c = renderHook(() => useCatalogueEspeces())

    await waitFor(() => expect(a.result.current.loading).toBe(false))
    await waitFor(() => expect(b.result.current.loading).toBe(false))
    await waitFor(() => expect(c.result.current.loading).toBe(false))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(a.result.current.catalogue).toHaveLength(3)
    expect(b.result.current.catalogue).toHaveLength(3)
    expect(c.result.current.catalogue).toHaveLength(3)

    a.unmount()
    b.unmount()
    c.unmount()
  })

  it('un nouveau montage après résolution refait bien un fetch (dédup = vol seulement, pas cache)', async () => {
    const { fetchMock } = stubFetchCatalogue(CATALOGUE)
    const first = renderHook(() => useCatalogueEspeces())
    await waitFor(() => expect(first.result.current.loading).toBe(false))
    first.unmount()

    const second = renderHook(() => useCatalogueEspeces())
    await waitFor(() => expect(second.result.current.loading).toBe(false))
    second.unmount()

    // Deux montages disjoints dans le temps → deux requêtes, la dédup ne porte
    // que sur des montages concurrents pendant qu'une requête est en vol.
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('démontage partiel : abort seulement quand le DERNIER consommateur en vol se démonte', async () => {
    const { fetchMock, signals } = stubFetchCatalogue(CATALOGUE)
    const a = renderHook(() => useCatalogueEspeces())
    const b = renderHook(() => useCatalogueEspeces())

    // a se démonte avant résolution : b est toujours monté → pas d'abort réseau.
    a.unmount()
    expect(signals.every((s) => s.aborted)).toBe(false)

    await waitFor(() => expect(b.result.current.loading).toBe(false))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(b.result.current.catalogue).toHaveLength(3)

    b.unmount()
  })

  it('n\'écrit JAMAIS le store Zustand (frontière données AD4 — garde grep)', () => {
    const source = readFileSync(
      join(__dirname, '..', 'useCatalogueEspeces.ts'),
      'utf-8'
    )
    // On cible le CÂBLAGE store réel (import / appel / setState), pas la prose
    // des commentaires qui peut légitimement mentionner store.speciesData.
    expect(source).not.toMatch(/from ['"]@\/store/)
    expect(source).not.toMatch(/useAppStore\s*\(/)
    expect(source).not.toMatch(/\.setState\s*\(/)
  })
})
