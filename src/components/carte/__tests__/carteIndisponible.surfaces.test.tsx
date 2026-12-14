// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les cinq cartes affichées, quand MapLibre ne peut pas les créer (constructeur qui lève, comme
 * sans WebGL2) : le message prend la place de la carte, l'écran de chargement s'efface, aucune
 * erreur ne remonte à une barrière et le voisin reste à l'écran. Une carte créée n'ajoute rien au
 * DOM. Simulation propre à ce fichier : les autres tests des cartes gardent la leur, inchangée.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { essaiCarte } from './helpers/carteQuiLeve'
import { etatStore } from './helpers/storeSimule'
import { SURFACES, preparerSurfaces, rendreAvecVoisin } from './helpers/surfacesCarte'
import ObsMap from '@/components/ObsMap'
import ApercuFondCarte from '@/components/admin/ApercuFondCarte'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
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
  // En cours de chargement : le voile « Mise à jour… » de la fiche doit s'effacer devant le message.
  useFicheMaillesData: () => ({ geojson: null, isFetching: true, truncated: false }),
  useGeoJsonDebounce: () => ({ geojson: null, isFetching: false, truncated: false }),
}))

beforeEach(() => {
  essaiCarte.reinitialiser()
  preparerSurfaces()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe.each(SURFACES)('$nom', ({ element, chargement, admin }) => {
  const texteNavigateur = admin ? TEXTES_CARTE_INDISPONIBLE.apercuAdmin : TEXTES_CARTE_INDISPONIBLE.navigateur

  it('constructeur qui lève : le message à la place de la carte, sans chargement, sans erreur remontée, le voisin reste', () => {
    essaiCarte.leve = true
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})

    rendreAvecVoisin(element())

    expect(screen.getByRole('alert')).toHaveTextContent(texteNavigateur)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    if (chargement) expect(screen.queryByText(chargement)).toBeNull()
    expect(screen.queryByText(/Ce graphique n'a pas pu s'afficher/)).toBeNull()
    expect(screen.getByText('Graphique voisin')).toBeInTheDocument()
    expect(journal.mock.calls.some(([premier]) => String(premier).includes('DashboardErrorBoundary'))).toBe(false)
  })

  it('carte créée : aucun message, et les surcouches d’avant (dont l’écran de chargement) toujours rendues', () => {
    const { container } = rendreAvecVoisin(element())
    expect(essaiCarte.cartes).toHaveLength(1)
    expect(container.querySelector('[data-carte-indisponible]')).toBeNull()
    expect(screen.queryByText(texteNavigateur)).toBeNull()
    if (chargement) expect(screen.getByText(chargement)).toBeInTheDocument()
  })
})

describe.each(SURFACES.slice(0, 2))('$nom en panne : un changement du store', ({ element }) => {
  it('ne lève pas, et le message reste', () => {
    essaiCarte.leve = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { rerender } = rendreAvecVoisin(element())

    // Ce que règlent l'accueil et la fiche territoire : type de territoire, sélection, filtres, choroplèthe.
    etatStore.courant = {
      ...etatStore.courant,
      activeTerritoireType: 'znieff',
      selectedCommune: '80021',
      choroplethEnabled: true,
      filters: { ...(etatStore.courant.filters as object), selectedMois: [5], activeFilters: ['selectedMois'] },
    }
    rerender(
      <>
        <DashboardErrorBoundary statKey="carte">{element()}</DashboardErrorBoundary>
        <p>Graphique voisin</p>
      </>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(TEXTES_CARTE_INDISPONIBLE.navigateur)
    expect(screen.queryByText(/Ce graphique n'a pas pu s'afficher/)).toBeNull()
    expect(screen.getByText('Graphique voisin')).toBeInTheDocument()
  })
})

describe('carte des observations : une nouvelle tentative au changement de fond', () => {
  it('la création réussie au fond suivant lève le message', () => {
    essaiCarte.leve = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { rerender } = render(<ObsMap type="com" code="80021" />)
    expect(screen.getByRole('alert')).toHaveTextContent(TEXTES_CARTE_INDISPONIBLE.navigateur)

    essaiCarte.leve = false
    etatStore.courant = { ...etatStore.courant, mapStyle: 'ign' }
    rerender(<ObsMap type="com" code="80021" />)

    expect(essaiCarte.cartes).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('aperçu d’un fond dans l’admin : le cadre garde son nom', () => {
  it('en panne, un groupe nommé qui porte le message ; carte créée, une image', () => {
    essaiCarte.leve = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { unmount } = render(<ApercuFondCarte url="https://tuiles.exemple.org/{z}/{x}/{y}.png" credits={[]} />)
    const groupe = screen.getByRole('group', { name: 'Aperçu du fond de plan saisi' })
    expect(groupe).toContainElement(screen.getByRole('alert'))
    unmount()

    essaiCarte.leve = false
    render(<ApercuFondCarte url="https://tuiles.exemple.org/{z}/{x}/{y}.png" credits={[]} />)
    const image = screen.getByRole('img', { name: 'Aperçu du fond de plan saisi' })
    expect(image).toBeEmptyDOMElement()
    expect(image.className).not.toMatch(/\brelative\b/)
  })
})
