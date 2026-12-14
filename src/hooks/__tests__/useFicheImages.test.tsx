// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — hook unique `useFicheImages` (spec `spec-parite-carrousels-photos-cadre-fiche`).
 *
 * Ce hook est le SEUL endroit où se décide la source photo d'une cible. Avant lui, le
 * cadre d'aperçu de l'arbre (`CadreTaxonInline`) et la fiche (`FicheEnQuelquesMotsDuo`)
 * arbitraient chacun de leur côté — et divergeaient : la fiche tirait 10 espèces filles
 * (`/enfants-media`), le cadre les photos de l'unique espèce représentative (`/media`).
 * D'où Aphididae vide et Arthropodes à 5 photos d'un seul Vulcain.
 *
 * ⚠️ Le test qui MORD ici est celui du **grain taxon** : il exige `/enfants-media` et
 * interdit `/media`. C'est lui qui rougirait si quelqu'un rebranchait la source d'un côté
 * seulement. Les autres couvrent la matrice I/O de la spec.
 *
 * Miroir strict des conventions de `useTaxonMedia.test.tsx` / `useEnfantsMedia.test.tsx`
 * (mock global `fetch` via `vi.stubGlobal`).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useFicheImages } from '../useFicheImages'
import type { MediaTarget } from '../useTaxonMedia'
import type { MediaPhoto } from '@/lib/taxonMedia'

const PHOTO: MediaPhoto = {
  url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/medium.jpg',
  license: 'cc-by-sa',
  attribution: '(c) Gilles San Martin',
  author: 'Gilles San Martin',
  source_url: 'https://www.inaturalist.org/photos/1',
}

function enfant(over: Record<string, unknown> = {}) {
  return {
    cd_ref: 54468,
    nom: 'Vulcain',
    nom_valide: 'Vanessa atalanta',
    nb_obs: 11195,
    photo: PHOTO,
    ...over,
  }
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return Promise.resolve({ ok, status, json: () => Promise.resolve(body) } as Response)
}

const TAXON: MediaTarget = { kind: 'taxon', rang: 'famille', cdRef: 184379 }
const ESPECE: MediaTarget = { kind: 'espece', cdRef: 54468 }

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useFicheImages — arbitrage de la source par grain', () => {
  it('⭐ cible TAXON ⇒ /enfants-media, JAMAIS /media (le bug Aphididae/Arthropodes)', async () => {
    // `_url` typé : sans lui, `mock.calls` est un tuple vide et `c[0]` ne compile pas.
    const fetchMock = vi.fn((_url: string) =>
      jsonResponse({ especes: [enfant()], nbEspecesTotal: 199 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useFicheImages(TAXON))
    await waitFor(() => expect(result.current.loading).toBe(false))

    const urls = fetchMock.mock.calls.map((c) => String(c[0]))
    expect(urls).toEqual(['/api/taxons/famille/184379/enfants-media/'])
    // La route « espèce représentative » ne doit plus être sollicitée par AUCUNE surface.
    expect(urls.some((u) => /\/api\/taxons\/[^/]+\/\d+\/media$/.test(u))).toBe(false)

    expect(result.current.kind).toBe('enfants')
    if (result.current.kind !== 'enfants') throw new Error('grain attendu: enfants')
    expect(result.current.especes).toHaveLength(1)
    expect(result.current.especes[0].nomValide).toBe('Vanessa atalanta')
    expect(result.current.nbEspecesTotal).toBe(199)
    expect(result.current.hasContent).toBe(true)
  })

  it('cible ESPÈCE ⇒ /api/especes/[cd_ref]/media, toutes les photos (inchangé)', async () => {
    const fetchMock = vi.fn((_url: string) =>
      jsonResponse({ photos: [PHOTO, { ...PHOTO, url: 'b.jpg' }] }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useFicheImages(ESPECE))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual(['/api/especes/54468/media/'])
    expect(result.current.kind).toBe('photos')
    if (result.current.kind !== 'photos') throw new Error('grain attendu: photos')
    expect(result.current.photos).toHaveLength(2)
    expect(result.current.hasContent).toBe(true)
  })

  it('cible null ⇒ état de repos, AUCUN fetch', () => {
    const fetchMock = vi.fn(() => jsonResponse({ photos: [] }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useFicheImages(null))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.current.loading).toBe(false)
    expect(result.current.hasContent).toBe(false)
  })

  it('taxon sans aucune fille illustrée ⇒ hasContent false (moitié photo masquée)', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({ especes: [], nbEspecesTotal: 199 })))

    const { result } = renderHook(() => useFicheImages(TAXON))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.hasContent).toBe(false)
    expect(result.current.kind).toBe('enfants')
  })

  it('instance non seedée (route dégradée 42P01) ⇒ hasContent false, aucune erreur', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({ especes: [], nbEspecesTotal: 0 })))

    const { result } = renderHook(() => useFicheImages(TAXON))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.hasContent).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('⭐⭐⭐ changement de cible ⇒ AUCUN RENDU n\'associe la galerie précédente à la nouvelle identité', async () => {
    // ⚠️ **Ce test observe la SUITE DES RENDUS, pas l'état final.** Lire `result.current`
    // après un `rerender` ne prouve RIEN ici : `act()` a déjà vidé les effets, donc l'état
    // fautif a disparu avant l'assertion. Or `useEffect` s'exécute APRÈS le paint — la frame
    // où l'ancienne galerie est peinte sous le nouveau nom est donc RÉELLE, et invisible à
    // une lecture post-effet. On enregistre donc (cible, contenu) à chaque rendu.
    // Le cadre de l'arbre déclenche ce cas à CHAQUE clic de nœud ; la fiche jamais (son
    // identité ne bouge pas sans remontage) — d'où un défaut resté latent jusqu'ici.
    const rendus: Array<{ cdRef: number; nbEspeces: number; loading: boolean }> = []

    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => jsonResponse({ especes: [enfant()], nbEspecesTotal: 199 }))
      .mockImplementationOnce(() => new Promise<Response>(() => {})) // jamais résolue
    vi.stubGlobal('fetch', fetchMock)

    const { result, rerender } = renderHook(
      ({ t }: { t: MediaTarget }) => {
        const state = useFicheImages(t)
        rendus.push({
          cdRef: t.cdRef,
          nbEspeces: state.kind === 'enfants' ? state.especes.length : state.photos.length,
          loading: state.loading,
        })
        return state
      },
      { initialProps: { t: TAXON } },
    )
    await waitFor(() => expect(result.current.hasContent).toBe(true))

    const AUTRE: MediaTarget = { kind: 'taxon', rang: 'famille', cdRef: 999999 }
    rerender({ t: AUTRE })

    // ⚠️ On assertie sur le DERNIER rendu de la nouvelle cible, pas sur tous : le patron
    // « ajuster l'état pendant le rendu » fait re-rendre React immédiatement et **jette** la
    // première passe — jamais commitée, donc jamais peinte, mais bien exécutée (nos `push`
    // la voient). Le dernier rendu avant commit est, lui, exactement ce qui atteint l'écran.
    const derniers = rendus.filter((r) => r.cdRef === AUTRE.cdRef)
    expect(derniers.length, 'la nouvelle cible doit avoir été rendue').toBeGreaterThan(0)
    expect(
      derniers[derniers.length - 1],
      'le rendu peint a exposé la galerie de la cible précédente sous la nouvelle identité',
    ).toEqual({ cdRef: AUTRE.cdRef, nbEspeces: 0, loading: true })
    expect(result.current.loading).toBe(true)
  })

  it('démontage pendant le fetch ⇒ abort, aucun setState après démontage', async () => {
    const abortSpy = vi.fn()
    const fetchMock = vi.fn((_url: string, init?: { signal?: AbortSignal }) => {
      init?.signal?.addEventListener('abort', abortSpy)
      return new Promise<Response>(() => {})
    })
    vi.stubGlobal('fetch', fetchMock)

    const { unmount } = renderHook(() => useFicheImages(TAXON))
    unmount()

    expect(abortSpy).toHaveBeenCalled()
  })
})
