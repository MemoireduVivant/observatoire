// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC11 — composant SpeciesTable (Story 8-2).
 * 6 cas : header "Fiche", liens /espece/, fromHref forward, pas de lien INPN,
 * stopPropagation icône fiche vs clic row (applyFilterEvent).
 */
import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Mocks déclarés avant les imports du module ───────────────────────────────

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

vi.mock('lucide-react', () => ({
  ClipboardList: () => <span data-testid="icon-clipboard" />,
  MousePointerClick: () => <span data-testid="icon-mouse" />,
  FileText: ({ size, ...rest }: { size?: number } & Record<string, unknown>) => (
    <span data-testid="icon-file-text" data-size={size} {...rest} />
  ),
  ArrowUpDown: () => <span data-testid="icon-sort" />,
  ArrowUp: () => <span data-testid="icon-sort-up" />,
  ArrowDown: () => <span data-testid="icon-sort-down" />,
}))

vi.mock('../NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => (
    <div data-testid="no-data">{message}</div>
  ),
}))

vi.mock('../SpeciesTableSortIcon', () => ({
  default: () => <span data-testid="sort-icon" />,
}))

vi.mock('../../hooks/useChartRamp', () => ({
  useChartRamp: () => ['#e8f5e9', '#2d5016'],
}))

vi.mock('../../utils/colors', () => ({
  hexToRgb: () => ({ r: 45, g: 80, b: 22 }),
}))

// Le traducteur reste RÉEL (story `backlog-libelles-fr-filtres-taxo`, AC6) : un stub d'identité
// rendait ce fichier aveugle à la langue de l'en-tête « • Filtre: … ».
vi.mock('../../utils/formatters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/formatters')>()),
  formatNumberFull: (n: number) => String(n),
}))

vi.mock('../../utils/filterHelpers', () => ({
  isValueInFilter: vi.fn(() => false),
}))

const mockApplyFilterEvent = vi.fn()

vi.mock('../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => ({
    communeData: new Map([
      ['80021', {
        nom: 'Amiens',
        observations: [],
        phenologie: [],
        totalObs: 10,
        totalEsp: 2,
      }],
    ]),
    filters: {
      selectedEspece: null,
      selectedGroupe: null,
      selectedRegne: null,
      activeFilters: [],
    },
    applyFilterEvent: mockApplyFilterEvent,
    removeFilter: vi.fn(),
    visibleStats: {},
  })),
}))

const mockRows = [
  {
    cdRef: '60630',
    nomValide: 'Lutra lutra',
    nomComplet: 'Lutra lutra (Linnaeus, 1758)',
    nomVern: "Loutre d'Europe",
    group1Inpn: 'Vertébrés',
    group2Inpn: 'Mammifères',
    nombreObservations: 5,
  },
  {
    cdRef: '67607',
    nomValide: 'Vulpes vulpes',
    nomComplet: 'Vulpes vulpes (Linnaeus, 1758)',
    nomVern: 'Renard roux',
    group1Inpn: 'Vertébrés',
    group2Inpn: 'Mammifères',
    nombreObservations: 12,
  },
]

vi.mock('../../hooks/useFilteredSpecies', () => ({
  useFilteredSpecies: vi.fn(() => ({
    rows: mockRows,
    maxObservations: 12,
  })),
}))

// ─── Import après mocks ───────────────────────────────────────────────────────

import SpeciesTable from '../SpeciesTable'
import { useAppStore } from '../../store/useAppStore'
import { useFilteredSpecies } from '../../hooks/useFilteredSpecies'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(useAppStore).mockReturnValue({
    communeData: new Map([
      ['80021', {
        nom: 'Amiens',
        observations: [],
        phenologie: [],
        totalObs: 10,
        totalEsp: 2,
      }],
    ]),
    filters: {
      selectedEspece: null,
      selectedGroupe: null,
      selectedRegne: null,
      activeFilters: [],
    },
    applyFilterEvent: mockApplyFilterEvent,
    removeFilter: vi.fn(),
    visibleStats: {},
  } as ReturnType<typeof useAppStore>)
})

describe('SpeciesTable — AC11 Story 8-2', () => {
  // Test 1 — header colonne "Fiche" présent (pas "INPN")
  it('affiche "Fiche" dans le header de colonne (pas "INPN")', () => {
    render(<SpeciesTable codeZone="80021" />)
    const headers = screen.getAllByRole('columnheader')
    const texts = headers.map(h => h.textContent ?? '')
    expect(texts.some(t => t.includes('Fiche'))).toBe(true)
    expect(texts.every(t => !t.includes('INPN'))).toBe(true)
  })

  // Test 2 — chaque row contient un <a href^="/espece/">
  it('chaque row contient un lien href commençant par /espece/', () => {
    render(<SpeciesTable codeZone="80021" />)
    const links = screen.getAllByRole('link')
    expect(links.length).toBe(mockRows.length)
    links.forEach(link => {
      expect(link.getAttribute('href')!.startsWith('/espece/')).toBe(true)
    })
  })

  // Test 3 — fromHref forwardé : le ?from= apparaît dans les hrefs
  it('fromHref transmis : les liens incluent ?from= encodé', () => {
    render(<SpeciesTable codeZone="80021" fromHref="/territoire/com/80021" />)
    const links = screen.getAllByRole('link')
    links.forEach(link => {
      expect(link.getAttribute('href')).toContain('?from=')
      expect(link.getAttribute('href')).toContain('%2Fterritoire%2Fcom%2F80021')
    })
  })

  // Test 4 — aucun lien INPN externe (pas de https://inpn.mnhn.fr)
  it('aucun lien vers https://inpn.mnhn.fr dans le rendu', () => {
    render(<SpeciesTable codeZone="80021" />)
    const links = screen.getAllByRole('link')
    links.forEach(link => {
      expect(link.getAttribute('href')).not.toContain('inpn.mnhn.fr')
    })
  })

  // Test 5 — clic icône fiche : stopPropagation → applyFilterEvent NON appelé
  it('clic sur icône fiche : applyFilterEvent n\'est pas déclenché', () => {
    render(<SpeciesTable codeZone="80021" />)
    const links = screen.getAllByRole('link')
    fireEvent.click(links[0])
    expect(mockApplyFilterEvent).not.toHaveBeenCalled()
  })

  // Test 6 — clic row hors icône : applyFilterEvent appelé (comportement existant)
  it('clic sur la row hors icône : applyFilterEvent est déclenché', () => {
    render(<SpeciesTable codeZone="80021" />)
    const rows = screen.getAllByRole('row')
    // rows[0] = thead ; rows[1] = première data row
    fireEvent.click(rows[1])
    expect(mockApplyFilterEvent).toHaveBeenCalledTimes(1)
    expect(mockApplyFilterEvent).toHaveBeenCalledWith(
      expect.objectContaining({ filterKey: 'selectedEspece' })
    )
  })
})

/**
 * Story 28-3.6 — `aria-sort` sur les en-têtes triables.
 *
 * ⚠️ **Le harnais du fichier est RÉUTILISÉ, jamais dupliqué** : mocks (`next/link`,
 * `lucide-react`, `NoDataAnimation`, `SpeciesTableSortIcon`), store mocké dans le
 * `beforeEach` ci-dessus, et `mockRows`. Un second harnais divergerait en silence.
 *
 * ⛔ **AC4 (l'icône est décorative) N'EST PAS prouvable ici** : `SpeciesTableSortIcon` est
 * MOCKÉ en tête de fichier (`:38-40`), donc toute assertion `aria-hidden` posée ici
 * porterait sur le faux composant — verte, et fausse. Sa preuve vit dans le fichier dédié
 * `SpeciesTableSortIcon.test.tsx`, qui monte le composant réel.
 *
 * ⚠️ Les cinq `<th>` sont TOUS présents dans le DOM à tout gabarit : le petit gabarit en
 * masque deux par `hidden sm:table-cell` / `hidden lg:table-cell`, une classe Tailwind que
 * jsdom ne résout pas — et c'est précisément ce que la story mesure (F3, D3) : un seul arbre
 * DOM, l'attribut ne dépend jamais de la largeur.
 */
describe('SpeciesTable : aria-sort (story 28-3.6)', () => {
  /** Les cinq colonnes, dans l'ordre du `<thead>` : 4 triables, la 5ᵉ ne l'est pas. */
  const IDX_GROUPE = 0
  const IDX_NOM_SCIENTIFIQUE = 1
  const IDX_NOM_VERNACULAIRE = 2
  const IDX_OBSERVATIONS = 3
  const IDX_FICHE = 4

  // AC1 — état initial : `sortField = 'nombreObservations'`, `sortDirection = 'desc'`.
  it('au montage : "Observations" est descending, les trois autres colonnes triables sont none', () => {
    render(<SpeciesTable codeZone="80021" />)
    const th = screen.getAllByRole('columnheader')

    expect(th[IDX_OBSERVATIONS].getAttribute('aria-sort')).toBe('descending')
    expect(th[IDX_GROUPE].getAttribute('aria-sort')).toBe('none')
    expect(th[IDX_NOM_SCIENTIFIQUE].getAttribute('aria-sort')).toBe('none')
    expect(th[IDX_NOM_VERNACULAIRE].getAttribute('aria-sort')).toBe('none')
  })

  // AC2 — transitions, sur la mécanique EXISTANTE (D4) : une colonne neuve part en `desc`,
  // puis alterne. ⛔ Ce test DÉCRIT `handleSort`, il ne le change pas.
  it('clic sur une colonne neuve : elle passe descending, la precedente revient a none', () => {
    render(<SpeciesTable codeZone="80021" />)
    const th = screen.getAllByRole('columnheader')

    fireEvent.click(th[IDX_GROUPE])
    expect(th[IDX_GROUPE].getAttribute('aria-sort')).toBe('descending')
    expect(th[IDX_OBSERVATIONS].getAttribute('aria-sort')).toBe('none')
  })

  it('second clic sur la meme colonne : descending devient ascending', () => {
    render(<SpeciesTable codeZone="80021" />)
    const th = screen.getAllByRole('columnheader')

    fireEvent.click(th[IDX_GROUPE])
    fireEvent.click(th[IDX_GROUPE])
    expect(th[IDX_GROUPE].getAttribute('aria-sort')).toBe('ascending')
  })

  // AC2 — vérifié sur une seconde colonne, dont une (« Groupe ») est masquée sous 640 : la
  // valeur ne dépend pas du gabarit (D3).
  it('la colonne "Espèce" suit la meme mecanique', () => {
    render(<SpeciesTable codeZone="80021" />)
    const th = screen.getAllByRole('columnheader')

    fireEvent.click(th[IDX_NOM_SCIENTIFIQUE])
    expect(th[IDX_NOM_SCIENTIFIQUE].getAttribute('aria-sort')).toBe('descending')
    fireEvent.click(th[IDX_NOM_SCIENTIFIQUE])
    expect(th[IDX_NOM_SCIENTIFIQUE].getAttribute('aria-sort')).toBe('ascending')
    expect(th[IDX_GROUPE].getAttribute('aria-sort')).toBe('none')
  })

  /**
   * AC3 — **AC NÉGATIF**. La colonne « Fiche » n'a pas de `onClick` : lui poser un
   * `aria-sort`, fût-il `"none"`, annoncerait une colonne triable qui ne l'est pas.
   *
   * Sonde de mutation exécutée le 2026-09-06 : ajouter `aria-sort="none"` sur le `<th>`
   * « Fiche » de `SpeciesTable.tsx:177` fait rougir CE test, et lui seul.
   */
  it('la colonne "Fiche", non triable, n expose AUCUN aria-sort (pas meme none)', () => {
    render(<SpeciesTable codeZone="80021" />)
    const th = screen.getAllByRole('columnheader')

    expect(th[IDX_FICHE].textContent).toContain('Fiche')
    expect(th[IDX_FICHE].hasAttribute('aria-sort')).toBe(false)
  })
})

describe('SpeciesTable : AC6 story backlog-libelles-fr-filtres-taxo', () => {
  const avecRegne = (selectedRegne: unknown) =>
    vi.mocked(useAppStore).mockReturnValue({
      communeData: new Map([['80021', { nom: 'Amiens', observations: [], phenologie: [], totalObs: 10, totalEsp: 2 }]]),
      filters: { selectedEspece: null, selectedGroupe: null, selectedRegne, activeFilters: [] },
      applyFilterEvent: mockApplyFilterEvent,
      removeFilter: vi.fn(),
      visibleStats: {},
    } as unknown as ReturnType<typeof useAppStore>)

  it('l’en-tête « • Filtre: … » affiche le règne en français', () => {
    avecRegne(['Animalia'])
    render(<SpeciesTable codeZone="80021" />)
    expect(screen.getByText('• Filtre: Animaux')).toBeInTheDocument()
  })

  it('règne multi-valeurs : chaque membre traduit (plus de « Animalia,Plantae »)', () => {
    avecRegne(['Animalia', 'Plantae'])
    render(<SpeciesTable codeZone="80021" />)
    expect(screen.getByText('• Filtre: Animaux, Plantes')).toBeInTheDocument()
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : la ligne nomme l'espèce par son nom français
 * (`nomFrancaisEspece`, D-N4), le latin en sous-ligne italique (D-N11, D-N10) ; sans nom français,
 * le latin seul, une fois, en italique. La colonne « Aussi appelé » porte les autres noms TaxRef :
 * la liste `nom_vern` brute n'est plus affichée. Le clic pose toujours le `cd_ref` (D-N2).
 */
describe('SpeciesTable : noms français (backlog-noms-fr)', () => {
  const lignes = [
    {
      cdRef: '54383',
      nomComplet: 'Gonepteryx rhamni (Linnaeus, 1758)',
      nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)',
      group1Inpn: 'Arthropodes',
      group2Inpn: 'Insectes',
      nombreObservations: 40,
      etiquette: null,
    },
    {
      cdRef: '999',
      nomComplet: 'Xus yus Auct.',
      nomVern: '',
      group1Inpn: 'Arthropodes',
      group2Inpn: 'Insectes',
      nombreObservations: 3,
      etiquette: null,
    },
  ]
  beforeEach(() => {
    vi.mocked(useFilteredSpecies).mockReturnValue({ rows: lignes, maxObservations: 40 })
  })

  it('« Citron » en principal, le latin en sous-ligne italique, les autres noms en « Aussi appelé »', () => {
    render(<SpeciesTable codeZone="80021" />)
    const ligne = screen.getAllByRole('row')[1]
    const principal = within(ligne).getByText('Citron')
    expect(principal).not.toHaveClass('italic')
    expect(within(ligne).getByText('Gonepteryx rhamni (Linnaeus, 1758)')).toHaveClass('italic')
    expect(within(ligne).getByText('Limon, Piéride du Nerprun')).toBeInTheDocument()
    expect(ligne.textContent).not.toContain('(Le)')
    expect(within(ligne).getByRole('link').getAttribute('aria-label')).toBe('Ouvrir la fiche de Citron')
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('Espèce'), expect.stringContaining('Aussi appelé')]),
    )
  })

  it('espèce sans nom français : le latin seul, une fois, en italique ; « - » en « Aussi appelé »', () => {
    render(<SpeciesTable codeZone="80021" />)
    const ligne = screen.getAllByRole('row')[2]
    const latins = within(ligne).getAllByText('Xus yus Auct.')
    expect(latins).toHaveLength(1)
    expect(latins[0]).toHaveClass('italic')
    expect(within(ligne).getByRole('link').getAttribute('aria-label')).toBe('Ouvrir la fiche de Xus yus Auct.')
  })

  it('D-N2 : le clic sur la ligne pose le `cd_ref`, pas le nom', () => {
    render(<SpeciesTable codeZone="80021" />)
    fireEvent.click(screen.getAllByRole('row')[1])
    expect(mockApplyFilterEvent).toHaveBeenCalledWith(
      expect.objectContaining({ filterKey: 'selectedEspece', value: '54383' }),
    )
  })
})

describe('SpeciesTable : tri de la colonne « Espèce » sur le nom affiché (backlog-noms-fr, suite « tris »)', () => {
  const ligne = (cdRef: string, nomComplet: string, nomVern: string) => ({
    cdRef, nomComplet, nomVern, group1Inpn: 'Vertébrés', group2Inpn: 'Oiseaux', nombreObservations: 1, etiquette: null,
  })
  beforeEach(() => {
    // Latin : Abax < Pica < Turdus ; affiché : Abax ater (sans nom) < Merle noir < Pie bavarde.
    vi.mocked(useFilteredSpecies).mockReturnValue({
      rows: [ligne('1', 'Pica pica (Linnaeus, 1758)', 'Pie bavarde, Agasse'), ligne('2', 'Turdus merula Linnaeus, 1758', 'Merle noir (Le)'), ligne('3', 'Abax ater (Villers, 1789)', '')],
      maxObservations: 1,
    })
  })
  const principaux = () =>
    screen.getAllByRole('row').slice(1).map((tr) => tr.querySelector('[data-nom-principal]')?.textContent)

  it('premier clic : décroissant sur le nom affiché ; second clic : croissant', () => {
    render(<SpeciesTable codeZone="80021" />)
    const entete = screen.getAllByRole('columnheader').find((th) => th.textContent?.includes('Espèce'))!
    fireEvent.click(entete)
    expect(principaux()).toEqual(['Pie bavarde', 'Merle noir', 'Abax ater (Villers, 1789)'])
    fireEvent.click(entete)
    expect(principaux()).toEqual(['Abax ater (Villers, 1789)', 'Merle noir', 'Pie bavarde'])
  })
})
