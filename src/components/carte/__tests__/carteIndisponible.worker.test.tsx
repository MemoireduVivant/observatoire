// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les cinq cartes affichées, quand le worker de MapLibre ne se charge pas (fichier introuvable
 * après une mise à jour du site) : la carte créée émet l'erreur du worker, le message de
 * chargement prend sa place, l'écran de chargement s'efface, et aucun autre panneau ne s'y ajoute.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, act, cleanup } from '@testing-library/react'
import { essaiCarte } from './helpers/carteQuiLeve'
import { etatStore } from './helpers/storeSimule'
import { SURFACES, preparerSurfaces, rendreAvecVoisin } from './helpers/surfacesCarte'
import ObsMap from '@/components/ObsMap'
import { TEXTES_CARTE_INDISPONIBLE } from '../carteIndisponibleTextes'

vi.mock('maplibre-gl', () => import('./helpers/carteQuiLeve'))
vi.mock('@/store/useAppStore', () => import('./helpers/storeSimule'))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}))
vi.mock('@/utils/csvLoader', () => ({
  loadTerritoirePoints: vi.fn(async () => ({ type: 'FeatureCollection', features: [], meta: {} })),
}))
vi.mock('@/hooks/useFicheMaillesData', () => ({
  useFicheMaillesData: () => ({ geojson: null, isFetching: true, truncated: false }),
  useGeoJsonDebounce: () => ({ geojson: null, isFetching: false, truncated: false }),
}))

/** L'événement que MapLibre émet sur la carte quand un worker ne se charge pas. */
const echecDuWorker = () => ({ type: 'error', error: new Error('Worker failed to load. Check that the worker URL is correct.') })

beforeEach(() => {
  essaiCarte.reinitialiser()
  preparerSurfaces()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe.each(SURFACES)('$nom', ({ element, chargement, admin }) => {
  const texteChargement = admin ? TEXTES_CARTE_INDISPONIBLE.apercuAdminChargement : TEXTES_CARTE_INDISPONIBLE.chargement

  it('worker qui ne se charge pas : le message de chargement à la place de la carte, seul, le voisin reste', () => {
    rendreAvecVoisin(element())
    expect(essaiCarte.cartes).toHaveLength(1)

    act(() => essaiCarte.cartes[0].emettre('error', echecDuWorker()))

    expect(screen.getByRole('alert')).toHaveTextContent(texteChargement)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    if (chargement) expect(screen.queryByText(chargement)).toBeNull()
    expect(screen.getByText('Graphique voisin')).toBeInTheDocument()
  })

  it('une autre erreur de carte ne pose pas le message de chargement', () => {
    rendreAvecVoisin(element())

    act(() => essaiCarte.cartes[0].emettre('error', { type: 'error', error: new Error('404'), sourceId: 'openmaptiles' }))

    expect(screen.queryByText(texteChargement)).toBeNull()
  })
})

describe('carte des observations : un changement de fond après l’échec du worker', () => {
  it('le message de chargement reste : la réserve de workers est partagée, la carte recréée ne la reçoit plus', () => {
    const { rerender } = render(<ObsMap type="com" code="80021" />)
    act(() => essaiCarte.cartes[0].emettre('error', echecDuWorker()))
    expect(screen.getByRole('alert')).toHaveTextContent(TEXTES_CARTE_INDISPONIBLE.chargement)

    etatStore.courant = { ...etatStore.courant, mapStyle: 'ign' }
    rerender(<ObsMap type="com" code="80021" />)

    expect(essaiCarte.cartes).toHaveLength(2)
    expect(screen.getByRole('alert')).toHaveTextContent(TEXTES_CARTE_INDISPONIBLE.chargement)
    expect(screen.queryByText(/Chargement de la carte/)).toBeNull()
  })
})
