// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// ────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────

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

const mockCommuneData = new Map([
  ['80021', {
    insee: '80021',
    nom: 'Amiens',
    observations: [
      { 'Cd Ref': 'sp1', 'Nb Obs': 5, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp2', 'Nb Obs': 3, 'An Obs': 2021, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp3', 'Nb Obs': 2, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
    ],
    phenologie: [],
    totalObs: 10,
    totalEsp: 3,
  }],
])

const mockSpeciesData = new Map([
  ['sp1', {
    cdRef: 'sp1', nomValide: 'Espèce 1', nomComplet: 'Espèce 1 L.', nomVern: 'Espèce un',
    groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata',
    classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', listeRouge: { 'CD NOM (lists!rouges)': 'sp1', 'Code Statut': 'LC', 'Label Statut': 'LC', 'Lb Adm Tr': '', 'Lb Type Statut': 'LR' },
    statuts: [], observations: [],
  }],
])

// ────────────────────────────────────────────────
// Store & mocks
// ────────────────────────────────────────────────

let storeState: Record<string, unknown>

const setFilter = vi.fn()
const removeFilter = vi.fn()
const clearFilters = vi.fn()
const applyFilterEvent = vi.fn()

vi.mock('../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => storeState),
}))

// Le traducteur des valeurs taxonomiques reste RÉEL (story `backlog-libelles-fr-filtres-taxo`) :
// l'ancien stub `translateRegne` rendait ce fichier aveugle à la langue des menus. La preuve
// dédiée vit dans `FilterBarLibellesFr.test.tsx` (chaîne non mockée).
vi.mock('../../utils/formatters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/formatters')>()),
  // story 18-21 — le dropdown MOIS partagé (`MonthSelect`) dérive ses libellés de `formatMonthLong`
  // (ex-`MONTH_NAMES` local à FilterBar). Sans cette entrée, le mock écraserait la fonction → crash.
  formatMonthLong: (m: number) =>
    ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'][m - 1] ?? `Mois ${m}`,
}))

vi.mock('../../utils/filterHelpers', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>
  return {
    ...actual,
    getFilterDisplayValue: (val: unknown) => String(val),
  }
})

vi.mock('../../lib/filterConfig', async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>
  return {
    // `resolveTerritoireFilterSections` reste l'implémentation RÉELLE (pure, testée par
    // ailleurs) — seul le registre est réduit pour isoler ce fichier de test des 11
    // filtres réels (backlog-filtres-territoire-sections-avancees).
    ...actual,
    FILTER_REGISTRY: [
      { key: 'mois', label: "Mois d'observation", category: 'temporel', stateKey: 'selectedMois' },
      { key: 'annees', label: "Plage d'années", category: 'temporel' },
      { key: 'regne', label: 'Règne taxonomique', category: 'taxo', stateKey: 'selectedRegne' },
      { key: 'classe', label: 'Classe', category: 'taxo', stateKey: 'selectedClasse' },
      { key: 'liste_rouge', label: 'Statuts Liste Rouge', category: 'statut', stateKey: 'selectedRedListCategory' },
    ],
  }
})

// Mocking lucide-react
vi.mock('lucide-react', () => ({
  ChevronDown: ({ size }: { size: number }) => <span data-testid="chevron-down" data-size={size} />,
  Check: ({ size }: { size: number }) => <span data-testid="check-icon" data-size={size} />,
  X: ({ size }: { size: number }) => <span data-testid="x-icon" data-size={size} />,
  Search: ({ size }: { size: number }) => <span data-testid="search-icon" data-size={size} />,
}))

import FilterBar from '../FilterBar'

beforeEach(() => {
  vi.clearAllMocks()
  storeState = {
    filters: makeFilters(),
    setFilter,
    removeFilter,
    clearFilters,
    communeData: mockCommuneData,
    speciesData: mockSpeciesData,
    adminFiltersConfig: null,
    applyFilterEvent,
  }
})

describe('FilterBar — multi-select rendering', () => {
  it('affiche les filtres Mois en mode multi', () => {
    render(<FilterBar />)
    // Le span invisible de sizing peut aussi contenir le texte
    expect(screen.getAllByText("Mois d'observation").length).toBeGreaterThanOrEqual(1)
  })

  it('affiche le label condensé quand des mois sont sélectionnés', () => {
    storeState = {
      ...storeState,
      filters: makeFilters({ selectedMois: [1, 5] }),
    }
    render(<FilterBar />)
    // 2 valeurs → "Janvier, Mai"
    expect(screen.getByText('Janvier, Mai')).toBeTruthy()
  })

  it('affiche le compteur pour 3+ mois sélectionnés', () => {
    storeState = {
      ...storeState,
      filters: makeFilters({ selectedMois: [1, 3, 7] }),
    }
    render(<FilterBar />)
    expect(screen.getByText('3 mois')).toBeTruthy()
  })

  it('affiche la valeur sélectionnée pour un filtre single-select (classe)', () => {
    storeState = {
      ...storeState,
      filters: makeFilters({ selectedClasse: 'Aves' }),
    }
    render(<FilterBar />)
    // « Oiseaux » (libellé de `Aves`) apparaît dans le bouton du CustomSelect + la pilule de
    // filtre actif ; la valeur du store reste le latin (story backlog-libelles-fr-filtres-taxo).
    expect(screen.getAllByText('Oiseaux').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('Aves')).toBeNull()
  })

  it('affiche les inputs anneeDebut/anneeFin inchangés', () => {
    render(<FilterBar />)
    expect(screen.getByPlaceholderText("Depuis l'année")).toBeTruthy()
    expect(screen.getByPlaceholderText("Jusque l'année")).toBeTruthy()
  })

  it('les filtres taxonomiques sont en mode multi-sélection', () => {
    storeState = {
      ...storeState,
      filters: makeFilters({ selectedClasse: ['Aves', 'Amphibia'] }),
    }
    render(<FilterBar />)
    // Trigger du menu : libellé de chaque option sélectionnée. `Aves` est une option (libellé
    // français) ; `Amphibia` n'en est pas une dans ce jeu de données (valeur restaurée depuis
    // l'URL), et le trigger la traduit quand même par le registre (`libelleHorsOptions`), sinon
    // il dirait « Amphibia » pendant que la chip dit « Amphibiens » (revue adverse).
    expect(screen.getByText('Oiseaux, Amphibiens')).toBeTruthy()
  })
})

describe('FilterBar — pilules de filtres actifs (non-régression)', () => {
  it('affiche les pilules quand des filtres sont actifs', () => {
    storeState = {
      ...storeState,
      filters: makeFilters({ selectedClasse: 'Aves' }),
    }
    render(<FilterBar />)
    // story 18-21 — ponctuation unifiée `&nbsp;:` (le territoire converge vers la fiche, AC3).
    // Le normaliseur RTL réduit l'espace insécable à un espace normal → « Classe : ».
    expect(screen.getByText('Classe :')).toBeTruthy()
    expect(screen.getByText('Tout effacer')).toBeTruthy()
  })
})

describe('FilterBar — Lot 1 hardening URL (AC1) garde "Inconnu"', () => {
  // Code review patch (P4) — le test précédent rendait FilterBar sans ouvrir le
  // dropdown règnes. `queryByText('Inconnu')` passait trivialement (aucune option
  // n'était dans le DOM). On ouvre maintenant le dropdown pour vérifier que
  // (a) le règne légitime apparaît bien comme option, (b) `Inconnu` n'y est pas.
  it('le dropdown règnes ne propose pas "Inconnu" même si une espèce a regne null', () => {
    // Espèce avec regne null + espèce avec regne réel
    const speciesData = new Map([
      ['sp_with_regne', {
        cdRef: 'sp1', nomValide: 'Espèce 1', nomComplet: 'E. 1', nomVern: '',
        groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata',
        classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', listeRouge: null as unknown,
        statuts: [], observations: [],
      }],
      ['sp_no_regne', {
        cdRef: 'sp2', nomValide: 'Espèce 2', nomComplet: 'E. 2', nomVern: '',
        groupe: 'Plantes', group2: 'Plantes', regne: undefined, phylum: '',
        classe: '', ordre: '', famille: '', listeRouge: null as unknown,
        statuts: [], observations: [],
      }],
    ])
    storeState = {
      ...storeState,
      speciesData,
    }
    render(<FilterBar />)

    // Ouvrir le dropdown règnes : CustomSelect = button[role=combobox] avec
    // aria-label = placeholder ("Tous les règnes"). Cliquer expose les options
    // dans le listbox (rendu via createPortal).
    const regneTrigger = screen.getByRole('combobox', { name: 'Tous les règnes' })
    fireEvent.click(regneTrigger)

    // Au moins une option pour le règne légitime doit être rendue, en français
    // (traducteur réel : 'Animalia' ⇒ 'Animaux').
    const animalOptions = screen.queryAllByText('Animaux')
    expect(animalOptions.length).toBeGreaterThan(0)

    // 'Inconnu' ne doit jamais apparaître comme option
    // (`unique(regneSpecies, s => s.regne)` sans fallback `|| 'Inconnu'`).
    expect(screen.queryByText('Inconnu')).toBeNull()
  })
})

describe('FilterBar — handlers', () => {
  it('appelle applyFilterEvent au toggle d\'un mois', () => {
    render(<FilterBar />)

    // Ouvrir le dropdown mois — cibler le bouton, pas le span invisible
    const moisButtons = screen.getAllByText("Mois d'observation")
    const moisButton = moisButtons.find(el => el.closest('button'))!
    fireEvent.click(moisButton)
    // Cliquer sur "Janvier"
    fireEvent.click(screen.getByText('Janvier'))

    expect(applyFilterEvent).toHaveBeenCalledWith({
      filterKey: 'selectedMois',
      value: 1,
      source: 'FilterBar',
    })
  })

  it('retourne null quand isLocked=true et aucun filtre actif', () => {
    const { container } = render(<FilterBar isLocked />)
    expect(container.innerHTML).toBe('')
  })

  it('affiche des pastilles read-only quand isLocked=true avec filtres actifs', () => {
    storeState = {
      ...storeState,
      filters: makeFilters({ selectedMois: [3] }),
    }
    render(<FilterBar isLocked />)
    // story 18-21 — ponctuation `&nbsp;:` aussi dans la vue figée isLocked (normalisée « Mois : »).
    expect(screen.getByText('Mois :')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

// backlog-filtres-territoire-sections-avancees (AC12-18)
describe('FilterBar — sections « Filtres par défaut » / « Filtres avancés »', () => {
  const adminFiltersConfig = (overrides: Array<{ key: string; section?: 'default' | 'avance'; enabled?: boolean; order?: number }>) =>
    overrides.map((o, i) => ({ key: o.key, label: o.key, enabled: o.enabled ?? true, order: o.order ?? i, section: o.section }))

  // Le libellé (compteur inclus) vit dans un <span> ; le <button> ne porte que le
  // chevron, avec un aria-label dédié — la requête RTL passe donc par l'aria-label.
  const getToggleButton = () => screen.getByRole('button', { name: /les filtres avancés/i })
  const queryToggleButton = () => screen.queryByRole('button', { name: /les filtres avancés/i })

  it("aucun bouton « Filtres avancés » quand la section avancée est vide (config absente)", () => {
    render(<FilterBar />)
    expect(queryToggleButton()).toBeNull()
    expect(screen.queryByText(/Filtres avancés/)).toBeNull()
  })

  it('affiche le libellé avec le compte de filtres actifs quand la section avancée est non vide', () => {
    storeState = {
      ...storeState,
      adminFiltersConfig: adminFiltersConfig([
        { key: 'mois', section: 'default' },
        { key: 'classe', section: 'avance' },
      ]),
      filters: makeFilters({ selectedClasse: 'Aves' }),
    }
    render(<FilterBar />)
    expect(screen.getByText('Filtres avancés (1 actif)')).toBeTruthy()
    expect(getToggleButton()).toBeTruthy()
  })

  it('libellé nu (sans compte) quand aucun filtre avancé actif', () => {
    storeState = {
      ...storeState,
      adminFiltersConfig: adminFiltersConfig([
        { key: 'mois', section: 'default' },
        { key: 'classe', section: 'avance' },
      ]),
    }
    render(<FilterBar />)
    expect(screen.getByText('Filtres avancés')).toBeTruthy()
  })

  it("s'ouvre automatiquement quand un filtre avancé est actif (aria-expanded=true, région non hidden)", () => {
    storeState = {
      ...storeState,
      adminFiltersConfig: adminFiltersConfig([
        { key: 'mois', section: 'default' },
        { key: 'classe', section: 'avance' },
      ]),
      filters: makeFilters({ selectedClasse: 'Aves' }),
    }
    render(<FilterBar />)
    const bouton = getToggleButton()
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById('filterbar-avance-panel')?.hasAttribute('hidden')).toBe(false)
  })

  it('reste fermé par défaut quand aucun filtre avancé actif', () => {
    storeState = {
      ...storeState,
      adminFiltersConfig: adminFiltersConfig([
        { key: 'mois', section: 'default' },
        { key: 'classe', section: 'avance' },
      ]),
    }
    render(<FilterBar />)
    const bouton = getToggleButton()
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    expect(document.getElementById('filterbar-avance-panel')?.hasAttribute('hidden')).toBe(true)
  })

  it('un clic manuel ferme la section ouverte automatiquement, sans faire disparaître le chip actif', () => {
    storeState = {
      ...storeState,
      adminFiltersConfig: adminFiltersConfig([
        { key: 'mois', section: 'default' },
        { key: 'classe', section: 'avance' },
      ]),
      filters: makeFilters({ selectedClasse: 'Aves' }),
    }
    render(<FilterBar />)
    const bouton = getToggleButton()
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(bouton)
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    // Le chip actif reste visible/retirable via ActiveFilterChips (AC16)
    expect(screen.getByText('Classe :')).toBeTruthy()
  })

  it('un clic manuel ouvre la section quand aucun filtre avancé actif (navigation libre)', () => {
    storeState = {
      ...storeState,
      adminFiltersConfig: adminFiltersConfig([
        { key: 'mois', section: 'default' },
        { key: 'classe', section: 'avance' },
      ]),
    }
    render(<FilterBar />)
    const bouton = getToggleButton()
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(bouton)
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
  })

  it("guard combiné (AC18) : tout classé en avance ⇒ le composant se rend quand même (libellé visible)", () => {
    storeState = {
      ...storeState,
      adminFiltersConfig: adminFiltersConfig([
        { key: 'classe', section: 'avance' },
      ]),
    }
    const { container } = render(<FilterBar />)
    expect(container.innerHTML).not.toBe('')
    expect(screen.getByText('Filtres avancés')).toBeTruthy()
  })
})

// ─── Verrous de revue adverse (2026-09-01) — modes de panne MUETS de l'ouverture ──────
describe('FilterBar — ouverture de la section avancée : monotone et honnête', () => {
  const cfg = (rows: Array<{ key: string; section?: 'default' | 'avance' }>) =>
    rows.map((o, i) => ({ key: o.key, label: o.key, enabled: true, order: i, section: o.section }))
  const panneau = () => document.getElementById('filterbar-avance-panel')
  const bouton = () => screen.getByRole('button', { name: /les filtres avancés/i })

  it("effacer le DERNIER filtre avancé ne referme PAS le panneau sous le curseur", () => {
    // Avec `ouvert = manuel ?? (count > 0)`, désélectionner la dernière valeur DEPUIS le
    // panneau faisait retomber `count` à 0 et DÉMONTAIT le contrôle en cours d'édition,
    // focus rendu à <body> — impossible de saisir une 2ᵉ borne d'année sans rouvrir.
    storeState = {
      ...storeState,
      adminFiltersConfig: cfg([{ key: 'mois', section: 'default' }, { key: 'classe', section: 'avance' }]),
      filters: makeFilters({ selectedClasse: 'Aves' }),
    }
    const { rerender } = render(<FilterBar />)
    expect(panneau()?.hasAttribute('hidden')).toBe(false)

    // Le visiteur efface sa valeur : le store repasse à null, le panneau doit RESTER ouvert.
    storeState = { ...storeState, filters: makeFilters({ selectedClasse: null }) }
    rerender(<FilterBar />)
    expect(panneau()?.hasAttribute('hidden')).toBe(false)
  })

  it("un filtre avancé activé APRÈS une fermeture manuelle rouvre le panneau (AC15)", () => {
    // `manuel ?? …` figeait la branche dérivée dès le premier clic : un filtre posé ensuite
    // par un clic sur graphique filtrait les données et affichait son chip, mais son
    // contrôle restait invisible et rien ne le rouvrait.
    storeState = {
      ...storeState,
      adminFiltersConfig: cfg([{ key: 'mois', section: 'default' }, { key: 'classe', section: 'avance' }]),
      filters: makeFilters(),
    }
    const { rerender } = render(<FilterBar />)
    fireEvent.click(bouton())                                  // ouvre
    fireEvent.click(bouton())                                  // referme manuellement
    expect(panneau()?.hasAttribute('hidden')).toBe(true)

    storeState = { ...storeState, filters: makeFilters({ selectedClasse: 'Aves' }) }
    rerender(<FilterBar />)
    expect(panneau()?.hasAttribute('hidden')).toBe(false)
  })

  it("`annees` pré-rempli par `default_year_start` ne compte PAS comme actif", () => {
    // `adminDefaultAnneeDebut` est réinjecté dans `filters.anneeDebut` à l'init ET sur
    // `clearFilters`/changement de territoire. Un test `anneeDebut != null` rendait `annees`
    // éternellement actif : section ouverte d'office et libellé « (1 actif) » sans que le
    // visiteur ait rien fait — l'inverse exact de l'objectif de la story.
    storeState = {
      ...storeState,
      adminFiltersConfig: cfg([{ key: 'mois', section: 'default' }, { key: 'annees', section: 'avance' }]),
      adminDefaultAnneeDebut: 2000,
      filters: makeFilters({ anneeDebut: 2000 }),
    }
    render(<FilterBar />)
    expect(screen.getByText('Filtres avancés')).toBeTruthy()
    expect(screen.queryByText(/Filtres avancés \(/)).toBeNull()
    expect(panneau()?.hasAttribute('hidden')).toBe(true)
  })

  it("une borne d'année RÉELLEMENT posée par le visiteur compte, elle", () => {
    storeState = {
      ...storeState,
      adminFiltersConfig: cfg([{ key: 'mois', section: 'default' }, { key: 'annees', section: 'avance' }]),
      adminDefaultAnneeDebut: 2000,
      filters: makeFilters({ anneeDebut: 2015 }),
    }
    render(<FilterBar />)
    expect(screen.getByText('Filtres avancés (1 actif)')).toBeTruthy()
    expect(panneau()?.hasAttribute('hidden')).toBe(false)
  })
})
