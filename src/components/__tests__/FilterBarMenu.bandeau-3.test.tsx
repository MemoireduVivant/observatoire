// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La barre de filtres du territoire dans le menu de la page (story backlog-bandeau-3, AC10, AC11,
 * D3-9, D3-10) : le résumé, l'écran « Filtres » qui porte LE corps de la feuille, la vue figée,
 * et le nombre publié pour le badge du menu.
 */
import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Gabarit } from '../../hooks/useGabarit'
import { FeuilleEcranSuivant } from '../filters/FeuilleEcranSuivant'
import type { EtatFiltresActifs } from '../filters/ResumeFiltresMenu'

const makeFilters = (overrides: Record<string, unknown> = {}) => ({
  selectedMois: null,
  anneeDebut: null,
  anneeFin: null,
  selectedGroupe: null,
  selectedGroup2: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedEspece: null,
  selectedAnnee: null,
  excludeIncompleteYear: true,
  activeFilters: [],
  ...overrides,
})

const mockSpeciesData = new Map([
  ['sp1', {
    cdRef: 'sp1', nomValide: 'Espèce 1', nomComplet: 'Espèce 1 L.', nomVern: 'Espèce un',
    groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata',
    classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
    listeRouge: { 'CD NOM (lists!rouges)': 'sp1', 'Code Statut': 'LC', 'Label Statut': 'LC', 'Lb Adm Tr': '', 'Lb Type Statut': 'LR' },
    statuts: [], observations: [],
  }],
])

let storeState: Record<string, unknown>
let gabaritCourant: Gabarit | null = null

const setFilter = vi.fn()
const removeFilter = vi.fn()
const clearFilters = vi.fn()
const applyFilterEvent = vi.fn()

vi.mock('../../store/useAppStore', () => ({ useAppStore: vi.fn(() => storeState) }))
vi.mock('../../hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))

// Registre réduit — même patron que `FilterBar.test.tsx` : le résolveur admin reste RÉEL.
// ⚠️ AUCUNE entrée `geo` : c'est l'état réel du territoire (F10), et c'est ce que teste AC6.
vi.mock('../../lib/filterConfig', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>
  return {
    ...actual,
    FILTER_REGISTRY: [
      { key: 'regne', label: 'Règne taxonomique', category: 'taxo', stateKey: 'selectedRegne' },
      { key: 'classe', label: 'Classe', category: 'taxo', stateKey: 'selectedClasse' },
      { key: 'liste_rouge', label: 'Statuts Liste Rouge', category: 'statut', stateKey: 'selectedRedListCategory' },
      { key: 'mois', label: "Mois d'observation", category: 'temporel', stateKey: 'selectedMois' },
      { key: 'annees', label: "Plage d'années", category: 'temporel' },
    ],
  }
})

import FilterBar from '../FilterBar'

beforeEach(() => {
  vi.clearAllMocks()
  gabaritCourant = null
  storeState = {
    filters: makeFilters(),
    setFilter,
    removeFilter,
    clearFilters,
    communeData: new Map(),
    speciesData: mockSpeciesData,
    adminFiltersConfig: null,
    adminDefaultAnneeDebut: null,
    applyFilterEvent,
  }
})


/** Le menu de la page fournit l'écran suivant : la barre y est rendue dans une feuille positionnée. */
function DansLeMenu(props: React.ComponentProps<typeof FilterBar>) {
  return (
    <div className="fixed inset-0 flex flex-col" data-testid="menu">
      <FeuilleEcranSuivant>
        <FilterBar {...props} rendu="menu" />
      </FeuilleEcranSuivant>
    </div>
  )
}

/** Les en-têtes des groupes (boutons repliables) d'un conteneur, dans l'ordre. */
const groupes = (racine: HTMLElement) =>
  within(racine).getAllByRole('button').filter((b) => b.hasAttribute('aria-expanded')).map((b) => b.textContent)

describe('backlog-bandeau-3 · le résumé des filtres dans le menu', () => {
  it('titre, compte, « Tout effacer », pastilles (les mêmes que la feuille) et « Modifier les filtres »', () => {
    gabaritCourant = 'petit'
    storeState = { ...storeState, filters: makeFilters({ selectedMois: [5], selectedClasse: 'Aves' }) }
    render(<DansLeMenu />)
    const resume = screen.getByTestId('menu-filtres-resume')
    expect(within(resume).getByRole('heading', { level: 3 })).toHaveTextContent('Filtres2')
    expect(within(resume).getByRole('button', { name: 'Tout effacer les filtres' })).toBeTruthy()
    const retraits = within(resume).getAllByRole('button', { name: /^Retirer le filtre/ }).map((b) => b.getAttribute('aria-label'))
    expect(retraits).toHaveLength(2)
    expect(screen.getByTestId('menu-filtres-modifier')).toHaveTextContent('Modifier les filtres')
    // Le menu ne rend NI le bouton « Filtres » ni la feuille.
    expect(screen.queryByTestId('filter-sheet-trigger')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(within(resume).getByRole('button', { name: 'Tout effacer les filtres' }))
    expect(clearFilters).toHaveBeenCalledTimes(1)
  })

  it('sans filtre actif : ni « Tout effacer », ni pastille', () => {
    render(<DansLeMenu />)
    const resume = screen.getByTestId('menu-filtres-resume')
    expect(within(resume).queryByRole('button', { name: 'Tout effacer les filtres' })).toBeNull()
    expect(within(resume).queryAllByRole('button', { name: /^Retirer le filtre/ })).toHaveLength(0)
  })

  it('« Modifier les filtres » ouvre l’écran « Filtres » : les MÊMES groupes que la feuille, dans le même ordre', () => {
    gabaritCourant = 'petit'
    const feuille = render(<FilterBar />)
    fireEvent.click(screen.getByTestId('filter-sheet-trigger'))
    const groupesFeuille = groupes(screen.getByRole('dialog'))
    feuille.unmount()

    render(<DansLeMenu />)
    fireEvent.click(screen.getByTestId('menu-filtres-modifier'))
    const ecran = screen.getByTestId('menu-filtres-ecran')
    expect(screen.getByRole('region', { name: 'Filtres' })).toBe(ecran)
    expect(groupesFeuille.length).toBeGreaterThan(0)
    expect(groupes(ecran)).toEqual(groupesFeuille)
    // Retour (en-tête) : l'écran se ferme, le résumé reste.
    fireEvent.click(within(ecran).getAllByRole('button', { name: /Retour/ })[0])
    expect(screen.queryByTestId('menu-filtres-ecran')).toBeNull()
    expect(screen.getByTestId('menu-filtres-resume')).toBeTruthy()
  })

  it('vue figée (`?lock=1`) : pastilles en lecture seule, ni ×, ni « Tout effacer », ni « Modifier »', () => {
    storeState = { ...storeState, filters: makeFilters({ selectedClasse: 'Aves' }) }
    render(<DansLeMenu isLocked />)
    const resume = screen.getByTestId('menu-filtres-resume')
    expect(resume).toHaveTextContent('Filtres actifs')
    expect(resume).toHaveTextContent('Classe')
    expect(within(resume).queryAllByRole('button')).toHaveLength(0)
  })
})

describe('backlog-bandeau-3 · le nombre publié pour le menu de la page', () => {
  it('le nombre du bouton « Filtres », et s’il reste à effacer', () => {
    const publier = vi.fn<(e: EtatFiltresActifs) => void>()
    storeState = { ...storeState, filters: makeFilters({ selectedMois: [5], selectedClasse: 'Aves' }) }
    render(<FilterBar onEtatFiltres={publier} />)
    expect(publier).toHaveBeenLastCalledWith({ nb: 2, effacable: true })
  })

  it('seule l’année de début par défaut du tenant : comptée (comme le bouton), mais rien à effacer', () => {
    const publier = vi.fn<(e: EtatFiltresActifs) => void>()
    storeState = { ...storeState, adminDefaultAnneeDebut: 2000, filters: makeFilters({ anneeDebut: 2000 }) }
    render(<FilterBar onEtatFiltres={publier} />)
    expect(publier).toHaveBeenLastCalledWith({ nb: 1, effacable: false })
  })

  it('publié aussi sous la vue figée (avant tout retour anticipé)', () => {
    const publier = vi.fn<(e: EtatFiltresActifs) => void>()
    storeState = { ...storeState, filters: makeFilters({ selectedClasse: 'Aves' }) }
    render(<FilterBar isLocked onEtatFiltres={publier} />)
    expect(publier).toHaveBeenLastCalledWith({ nb: 1, effacable: true })
  })

  it('le bouton « Filtres » de la feuille ne porte plus l’ancre de visite : elle est au bouton « Menu »', () => {
    gabaritCourant = 'petit'
    render(<FilterBar />)
    expect(screen.getByTestId('filter-sheet-trigger').hasAttribute('data-tour')).toBe(false)
  })
})
