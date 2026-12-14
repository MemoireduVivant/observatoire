// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.3 — le panneau de filtres plein écran, côté TERRITOIRE.
 *
 * ⚠️ `window.matchMedia` est `undefined` en jsdom (vérifié par sonde le 2026-09-05) : sans mock,
 * `useGabarit()` rend `null` pour toujours et la feuille ne se monte JAMAIS. C'est ce qui rend
 * les 23 tests historiques de `FilterBar.test.tsx` verts sans modification — et c'est aussi
 * pourquoi CE fichier doit mocker le hook pour atteindre la branche.
 */
import React from 'react'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { auditA11y } from '../../test/axe'
import type { Gabarit } from '../../hooks/useGabarit'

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

const trigger = () => screen.queryByTestId('filter-sheet-trigger')
const ouvrir = () => fireEvent.click(screen.getByTestId('filter-sheet-trigger'))

/* ─────────────────────────────── AC3 ─────────────────────────────── */

describe('28-3.3 / AC3 — le prédicat de gabarit est POSITIF', () => {
  it('gabarit `null` (SSR + premier rendu client) ⇒ AUCUN dialog, AUCUN déclencheur', () => {
    gabaritCourant = null
    render(<FilterBar />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger()).toBeNull()
    // TÉMOIN (rétro Epic 25, B2) — sans lui, ces deux absences resteraient vertes le jour où
    // `FilterBar` ne rendrait plus rien du tout.
    expect(screen.getByText('Filtres')).toBeInTheDocument()
    expect(screen.getAllByRole('combobox').length).toBeGreaterThan(0)
  })

  it('gabarit `large` ⇒ AUCUN dialog, AUCUN déclencheur — TÉMOIN : la barre historique est là', () => {
    gabaritCourant = 'large'
    render(<FilterBar />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger()).toBeNull()
    expect(screen.getAllByRole('combobox').length).toBeGreaterThan(0)
  })

  it.each(['petit', 'moyen'] as const)('gabarit `%s` ⇒ déclencheur monté, panneau encore FERMÉ', (g) => {
    gabaritCourant = g
    render(<FilterBar />)
    expect(trigger()).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    // La barre historique a cédé la place : plus de dropdowns dans le flux.
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
  })
})

/* ─────────────────────────────── AC4 ─────────────────────────────── */

describe('28-3.3 / AC4 — le déclencheur dit COMBIEN', () => {
  beforeEach(() => { gabaritCourant = 'petit' })

  it('aucun filtre ⇒ pas de pastille, mais l’annonce est faite', () => {
    render(<FilterBar />)
    expect(screen.queryByTestId('filter-sheet-trigger-count')).toBeNull()
    expect(trigger()).toHaveAttribute('aria-label', 'Filtres : aucun filtre actif')
    expect(screen.getByText('aucun filtre actif')).toHaveClass('sr-only')
  })

  it('deux filtres ⇒ pastille « 2 » et annonce au pluriel', () => {
    storeState.filters = makeFilters({ selectedRegne: 'Animalia', selectedMois: [3] })
    render(<FilterBar />)
    expect(screen.getByTestId('filter-sheet-trigger-count')).toHaveTextContent('2')
    expect(trigger()).toHaveAttribute('aria-label', 'Filtres : 2 filtres actifs')
  })

  it('un seul filtre ⇒ annonce au singulier', () => {
    storeState.filters = makeFilters({ selectedRegne: 'Animalia' })
    render(<FilterBar />)
    expect(trigger()).toHaveAttribute('aria-label', 'Filtres : 1 filtre actif')
  })

  it('porte `aria-haspopup="dialog"`, `aria-expanded`, et `aria-controls` SEULEMENT ouvert', () => {
    render(<FilterBar />)
    expect(trigger()).toHaveAttribute('aria-haspopup', 'dialog')
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(trigger()).not.toHaveAttribute('aria-controls')

    ouvrir()
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
    const controls = trigger()!.getAttribute('aria-controls')
    expect(controls).toBeTruthy()
    expect(screen.getByRole('dialog')).toHaveAttribute('id', controls!)
  })

  it('la cible tactile fait au moins 44 px (classe `min-h-11`, R4)', () => {
    render(<FilterBar />)
    expect(trigger()!.className).toContain('min-h-11')
  })
})

/* ─────────────────────────────── AC5 ─────────────────────────────── */

describe('28-3.3 / AC5 — contrat de modale COMPLET', () => {
  beforeEach(() => { gabaritCourant = 'petit' })

  it('role/aria-modal/aria-label + ancre de focus sur le CONTENEUR (jamais le premier tabbable)', () => {
    render(<FilterBar />)
    ouvrir()
    const dlg = screen.getByRole('dialog')
    expect(dlg).toHaveAttribute('aria-modal', 'true')
    expect(dlg).toHaveAttribute('aria-label', 'Filtres')
    // docs/accessibility.md §3 : cible par défaut = le conteneur `role="dialog"` lui-même.
    expect(dlg).toHaveAttribute('data-autofocus')
    expect(dlg).toHaveAttribute('tabindex', '-1')
    expect(dlg.className).toContain('focus:outline-none')
  })

  it('Escape ferme le panneau', () => {
    render(<FilterBar />)
    ouvrir()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('la croix ferme, et sa cible fait au moins 44 px', () => {
    render(<FilterBar />)
    ouvrir()
    const croix = screen.getByTestId('filter-sheet-close')
    expect(croix).toHaveAttribute('aria-label', 'Fermer les filtres')
    expect(croix.className).toMatch(/\bh-11\b/)
    expect(croix.className).toMatch(/\bw-11\b/)
    fireEvent.click(croix)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('la hauteur est en `dvh`, JAMAIS en `vh` (G4)', () => {
    render(<FilterBar />)
    ouvrir()
    const cls = screen.getByRole('dialog').className
    expect(cls).toContain('h-[100dvh]')
    expect(cls).not.toMatch(/\[\d+vh\]|\bh-screen\b/)
  })
})

/* ─────────────────────────────── AC6 ─────────────────────────────── */

describe('28-3.3 / AC6 — les groupes, et l’absence de groupe vide', () => {
  beforeEach(() => { gabaritCourant = 'petit' })

  it('le groupe « Où » est ABSENT côté territoire — TÉMOIN : « Quelles espèces » est présent', () => {
    render(<FilterBar />)
    ouvrir()
    expect(screen.queryByRole('button', { name: /^Où/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Quelles espèces/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Statuts/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Quand/ })).toBeInTheDocument()
  })

  it('les groupes sortent dans l’ordre canonique QUOI → STATUT → QUAND', () => {
    render(<FilterBar />)
    ouvrir()
    const titres = screen.getAllByTestId('filter-group').map(
      (section) => section.querySelector('h3 button')?.textContent ?? '',
    )
    expect(titres.map((t) => t.replace(/\d+/g, '').trim())).toEqual(['Quelles espèces', 'Statuts', 'Quand'])
  })

  it('un groupe replié DÉMONTE son contenu (jamais un contrôle caché mais atteignable)', () => {
    // Aucun filtre actif + aucune config admin ⇒ tous les filtres sont en section « défaut »,
    // donc tous les groupes sont ouverts (D4). On en replie un et on vérifie le démontage.
    render(<FilterBar />)
    ouvrir()
    const groupeStatut = screen.getByRole('button', { name: /Statuts/ })
    expect(groupeStatut).toHaveAttribute('aria-expanded', 'true')
    const regionId = groupeStatut.getAttribute('aria-controls')!
    expect(document.getElementById(regionId)!.children.length).toBeGreaterThan(0)

    fireEvent.click(groupeStatut)
    expect(groupeStatut).toHaveAttribute('aria-expanded', 'false')
    const region = document.getElementById(regionId)!
    expect(region.children.length).toBe(0)
    expect(region).toHaveAttribute('hidden')
  })

  it('un groupe porteur d’une valeur affiche son compte', () => {
    storeState.filters = makeFilters({ selectedRegne: 'Animalia', selectedClasse: 'Aves' })
    render(<FilterBar />)
    ouvrir()
    expect(screen.getByRole('button', { name: /Quelles espèces/ }).textContent).toContain('2')
  })

  it('AUCUN filtre rendable ⇒ ni panneau, ni déclencheur (AC6b)', () => {
    // `filters_config` où tout est désactivé : `resolveTerritoireFilterSections` rend deux
    // sections vides et `FilterBar` retourne `null` — cette story ne contourne pas ce chemin.
    storeState.adminFiltersConfig = [
      { key: 'regne', enabled: false, order: 0 },
      { key: 'classe', enabled: false, order: 1 },
      { key: 'liste_rouge', enabled: false, order: 2 },
      { key: 'mois', enabled: false, order: 3 },
      { key: 'annees', enabled: false, order: 4 },
    ]
    const { container } = render(<FilterBar />)
    expect(trigger()).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(container).toBeEmptyDOMElement()
  })

  it('le panneau ne rend QUE les filtres autorisés par l’admin (F12 — le réglage reste vivant)', () => {
    storeState.adminFiltersConfig = [
      { key: 'regne', enabled: true, order: 0 },
      { key: 'classe', enabled: false, order: 1 },
      { key: 'liste_rouge', enabled: false, order: 2 },
      { key: 'mois', enabled: false, order: 3 },
      { key: 'annees', enabled: false, order: 4 },
    ]
    render(<FilterBar />)
    ouvrir()
    expect(screen.getByRole('button', { name: /Quelles espèces/ })).toBeInTheDocument()
    // Les trois autres groupes n'ont plus aucun membre : ils ne sont pas rendus.
    expect(screen.queryByRole('button', { name: /Statuts/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Quand/ })).toBeNull()
  })

  it('repli initial (D4) : un groupe SANS valeur et SANS membre « défaut » est REPLIÉ', () => {
    // L'admin range `liste_rouge` en section avancée : son groupe « Statuts » n'a ni valeur
    // active ni membre en section défaut ⇒ replié. Les autres restent ouverts (témoin).
    storeState.adminFiltersConfig = [
      { key: 'regne', enabled: true, order: 0 },
      { key: 'classe', enabled: true, order: 1 },
      { key: 'liste_rouge', enabled: true, order: 2, section: 'avance' },
      { key: 'mois', enabled: true, order: 3 },
      { key: 'annees', enabled: true, order: 4 },
    ]
    render(<FilterBar />)
    ouvrir()
    expect(screen.getByRole('button', { name: /Statuts/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: /Quelles espèces/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('repli initial (D4) : un groupe avancé PORTEUR d’une valeur est OUVERT', () => {
    storeState.adminFiltersConfig = [
      { key: 'regne', enabled: true, order: 0 },
      { key: 'classe', enabled: true, order: 1 },
      { key: 'liste_rouge', enabled: true, order: 2, section: 'avance' },
      { key: 'mois', enabled: true, order: 3 },
      { key: 'annees', enabled: true, order: 4 },
    ]
    storeState.filters = makeFilters({ selectedRedListCategory: ['LC'] })
    render(<FilterBar />)
    ouvrir()
    expect(screen.getByRole('button', { name: /Statuts/ })).toHaveAttribute('aria-expanded', 'true')
  })
})

/* ─────────────────────────────── AC7 ─────────────────────────────── */

describe('28-3.3 / AC7 — les filtres actifs cessent de disparaître', () => {
  beforeEach(() => {
    gabaritCourant = 'petit'
    storeState.filters = makeFilters({ selectedRegne: 'Animalia' })
  })

  it('panneau FERMÉ : le compte reste lisible sur le déclencheur (fermeture du défaut F2)', () => {
    render(<FilterBar />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('filter-sheet-trigger-count')).toHaveTextContent('1')
  })

  it('panneau OUVERT : les pastilles sont EN TÊTE, chacune avec sa croix nommée', () => {
    render(<FilterBar />)
    ouvrir()
    const retrait = screen.getByRole('button', { name: /^Retirer le filtre / })
    expect(retrait).toBeInTheDocument()
    fireEvent.click(retrait)
    expect(removeFilter).toHaveBeenCalledWith('selectedRegne')
  })
})

/* ─────────────────────────────── AC8 ─────────────────────────────── */

describe('28-3.3 / AC8 — application IMMÉDIATE, prouvée par le comportement', () => {
  beforeEach(() => { gabaritCourant = 'petit' })

  it('cocher une valeur appelle `applyFilterEvent` UNE FOIS, sans fermer le panneau', () => {
    render(<FilterBar />)
    ouvrir()
    // Depuis backlog-smartphone-5, un menu de la feuille est une LIGNE qui ouvre un écran de
    // choix dans la même feuille (plus de liste déroulante portalisée) : toucher la ligne
    // « Règnes », puis cocher la première option de l'écran. Même exigence qu'avant.
    fireEvent.click(screen.getByRole('button', { name: /^Règnes : / }))
    const option = within(screen.getByTestId('ecran-de-choix')).getAllByRole('option')[0]
    fireEvent.click(option)

    expect(applyFilterEvent).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // Choix multiple : l'écran RESTE (P6-5).
    expect(screen.getByTestId('ecran-de-choix')).toBeInTheDocument()
  })

  it('AC NÉGATIF — aucun bouton « Appliquer », aucun libellé « Voir les N résultats »', () => {
    render(<FilterBar />)
    ouvrir()
    expect(screen.queryByRole('button', { name: /appliquer/i })).toBeNull()
    expect(screen.queryByText(/voir les/i)).toBeNull()
    expect(screen.queryByText(/résultats?$/i)).toBeNull()
  })
})

/* ─────────────────────────────── AC9 / AC10 ─────────────────────────────── */

describe('28-3.3 / AC9 — le pied', () => {
  beforeEach(() => { gabaritCourant = 'petit' })

  it.each([
    [0, '0 observation'],
    [1, '1 observation'],
    [2, '2 observations'],
  ])('pluriel `> 1` : %i ⇒ « %s »', (n, attendu) => {
    render(<FilterBar nbObsFiltrees={n} />)
    ouvrir()
    expect(screen.getByTestId('filter-sheet-close-footer').textContent).toContain(attendu)
  })

  it('formate avec `formatNumberFull` (espace fine française), jamais un nombre brut', () => {
    render(<FilterBar nbObsFiltrees={26042} />)
    ouvrir()
    const texte = screen.getByTestId('filter-sheet-close-footer').textContent!
    expect(texte).toContain((26042).toLocaleString('fr-FR'))
    expect(texte).not.toContain('26042')
  })

  it('dit « Fermer », JAMAIS « Voir » (AC9)', () => {
    render(<FilterBar nbObsFiltrees={12} />)
    ouvrir()
    const bouton = screen.getByTestId('filter-sheet-close-footer')
    expect(bouton.textContent).toMatch(/^Fermer/)
    expect(bouton.textContent!.toLowerCase()).not.toContain('voir')
  })

  it('le bouton du pied ferme le panneau', () => {
    render(<FilterBar nbObsFiltrees={12} />)
    ouvrir()
    fireEvent.click(screen.getByTestId('filter-sheet-close-footer'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('« Tout effacer » est à gauche et appelle `clearFilters`', () => {
    storeState.filters = makeFilters({ selectedRegne: 'Animalia' })
    render(<FilterBar nbObsFiltrees={12} />)
    ouvrir()
    // ⚠️ Le nom accessible CONTIENT le libellé visible « Tout effacer » (WCAG 2.5.3) : un
    // `aria-label="Effacer tous les filtres"` rendait la commande vocale inopérante sur le
    // seul bouton destructeur du panneau.
    const bouton = within(screen.getByTestId('filter-sheet-footer')).getByRole('button', { name: 'Tout effacer les filtres' })
    expect(bouton.textContent).toBe('Tout effacer')
    fireEvent.click(bouton)
    expect(clearFilters).toHaveBeenCalledTimes(1)
  })

  /**
   * ⛔ RÉGRESSION FERMÉE EN REVUE — la grille de comparaison (`ComparisonHeader.tsx:63`/`:77`)
   * monte `FilterBar` SANS `nbObsFiltrees`, parce qu'elle filtre DEUX territoires à la fois et
   * qu'un chiffre unique y désignerait un territoire que rien ne nomme. Un `nbObs ?? 0` au
   * call-site y peignait « Fermer · 0 observation » sur une page qui en affiche des milliers :
   * un nombre FAUX, plausible et stable, exactement le mode d'échec que cette story existe pour
   * tuer — et la docstring de la prop promettait déjà l'inverse.
   */
  it('AC10 — prop ABSENTE ⇒ « Fermer » NU, jamais « Fermer · 0 observation »', () => {
    render(<FilterBar />)
    ouvrir()
    const bouton = screen.getByTestId('filter-sheet-close-footer')
    expect(bouton.textContent).toBe('Fermer')
    expect(bouton.textContent).not.toMatch(/observation/)
  })

  it("TÉMOIN de l'AC ci-dessus — `nbObsFiltrees={0}` dit bien « 0 observation »", () => {
    render(<FilterBar nbObsFiltrees={0} />)
    ouvrir()
    expect(screen.getByTestId('filter-sheet-close-footer').textContent).toContain('0 observation')
  })

  it('« Tout effacer » est ABSENT quand il n’y a rien à effacer (parité barre large)', () => {
    render(<FilterBar nbObsFiltrees={12} />)
    ouvrir()
    expect(
      within(screen.getByTestId('filter-sheet-footer')).queryByRole('button', { name: /tout effacer/i }),
    ).toBeNull()
  })

  it('le pied est `sticky bottom-0` et ajoute `env(safe-area-inset-bottom)` (première du dépôt)', () => {
    render(<FilterBar nbObsFiltrees={12} />)
    ouvrir()
    const cls = screen.getByTestId('filter-sheet-footer').className
    expect(cls).toContain('sticky')
    expect(cls).toContain('bottom-0')
    expect(cls).toContain('env(safe-area-inset-bottom)')
  })

  it('AC10 — N est la valeur REÇUE en prop, jamais un compte de pastilles ni de lignes', () => {
    storeState.filters = makeFilters({ selectedRegne: 'Animalia', selectedMois: [3] })
    render(<FilterBar nbObsFiltrees={26042} />)
    ouvrir()
    // 2 filtres actifs, 26 042 observations : le pied ne doit surtout pas afficher « 2 ».
    expect(screen.getByTestId('filter-sheet-close-footer').textContent).toContain((26042).toLocaleString('fr-FR'))
  })
})

/* ─────────────────────────────── AC11 ─────────────────────────────── */

describe('28-3.3 / AC11 — sous `?lock=1`, la story n’existe pas', () => {
  it.each([null, 'petit', 'moyen', 'large'] as const)('gabarit `%s` : aucun déclencheur, aucun dialog, aucun « Tout effacer »', (g) => {
    gabaritCourant = g
    storeState.filters = makeFilters({ selectedRegne: 'Animalia' })
    render(<FilterBar isLocked />)
    expect(trigger()).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: /tout effacer|effacer tous/i })).toBeNull()
    // TÉMOIN — la branche lecture seule est rendue INCHANGÉE : ses pastilles sans croix.
    expect(screen.getByText('Filtres actifs')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Retirer le filtre / })).toBeNull()
  })
})

/* ─────────────────────────────── AC5 (suite) ─────────────────────────────── */

/**
 * ⛔ L'AC5 exigeait, mot pour mot, « audit `axe-core` sans violation `critical`/`serious`,
 * panneau ouvert ». Il ne figurait dans aucun des deux fichiers de test livrés : les assertions
 * à la main (`role`, `aria-modal`, `aria-label`, `data-autofocus`, `tabindex`) ne recouvrent pas
 * ce qu'axe attrape — `id` dupliqués, `aria-controls` pendant, structure de titres, rôles
 * incompatibles. L'outillage existait pourtant déjà (`src/test/axe.ts`) et sert ailleurs.
 *
 * ⚠️ `color-contrast` est hors de portée de jsdom (le helper le désactive) : le contraste reste
 * la charge du gate visuel AC17 et de `e2e/a11y/axe-pages.spec.ts`.
 */
describe('28-3.3 / AC5 — audit axe-core, panneau OUVERT', () => {
  beforeEach(() => { gabaritCourant = 'petit' })

  it('aucune violation critical/serious, panneau ouvert avec des filtres actifs', async () => {
    storeState.filters = makeFilters({ selectedRegne: 'Animalia', selectedMois: [3] })
    const { container } = render(<FilterBar nbObsFiltrees={26042} />)
    ouvrir()
    // Le dialog est PORTALISÉ sur `document.body` (F20) : auditer `container` ne verrait rien.
    const dialog = screen.getByRole('dialog')
    expect(await auditA11y(dialog, { disableRules: ['region', 'landmark-one-main', 'page-has-heading-one'] })).toEqual([])
    // TÉMOIN — l'audit a bien porté sur un panneau peuplé, pas sur une boîte vide.
    expect(within(dialog).getAllByTestId('filter-group').length).toBeGreaterThan(0)
    expect(container).toBeTruthy()
  })
})

/* ───────────────── Sortie du gabarit — régression fermée en revue ───────────────── */

/**
 * ⚠️ `useGabarit` est VIVANT (il écoute `change`) : `enFeuille` retombe dès qu'une tablette
 * ouverte en portrait passe en paysage, qu'un écran est branché, ou qu'un clavier logiciel
 * redimensionne le viewport. Sans remise à zéro, deux défauts s'enchaînaient — le dialog était
 * retiré en pleine interaction sans que rien ne le ferme, et le RETOUR au gabarit étroit
 * ROUVRAIT le panneau spontanément, sans clic, sur un repli de groupes périmé.
 */
describe('28-3.3 — la feuille ne survit pas à la sortie de son gabarit', () => {
  it('ouvert en `moyen` puis passage en `large` : le panneau ne se rouvre PAS au retour', () => {
    gabaritCourant = 'moyen'
    const { rerender } = render(<FilterBar nbObsFiltrees={12} />)
    ouvrir()
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    // Rotation vers le paysage : la branche feuille disparaît.
    gabaritCourant = 'large'
    act(() => { rerender(<FilterBar nbObsFiltrees={12} />) })
    expect(screen.queryByRole('dialog')).toBeNull()

    // Retour au portrait : le déclencheur est là, FERMÉ — et non le panneau.
    gabaritCourant = 'moyen'
    act(() => { rerender(<FilterBar nbObsFiltrees={12} />) })
    expect(trigger()).toBeInTheDocument()
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
