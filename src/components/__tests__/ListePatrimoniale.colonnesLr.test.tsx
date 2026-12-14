// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-liste-patrimoniale-colonnes-lr` (AC4, AC5) : colonnes de Listes rouges du
 * tableau des espèces patrimoniales. Une colonne montre ce que dit SA liste
 * (`SpeciesData.lrParListe`), la colonne « Statut LR » reste le verdict.
 */
import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ListeRouge } from '@/types'
import type { ColonneLr } from '@/lib/colonnesLr'

const ligne = (cdRef: string, code: string, type: string, sig: string): ListeRouge => ({
  'CD NOM (lists!rouges)': cdRef,
  'Code Statut': code,
  'Label Statut': code,
  'Lb Adm Tr': sig,
  'Lb Type Statut': `Liste rouge ${type}`,
  'CD TYPE STATUT (lists!rouges)': type,
  'REGROUPEMENT TYPE (lists!rouges)': 'Liste rouge',
})

const espece = (
  cdRef: string,
  nomVern: string,
  verdict: ListeRouge,
  lrParListe: Record<string, ListeRouge>
) => ({
  cdRef,
  nomValide: `Espèce ${cdRef}`,
  nomComplet: `Espèce ${cdRef} L.`,
  nomVern,
  groupe: 'Oiseaux',
  group2: 'Oiseaux',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Passeriformes',
  famille: 'Laniidae',
  listeRouge: verdict,
  lrParListe,
  statuts: [],
  patrimoniale: true,
  observations: [],
})

const PG_LRR = ligne('3814', 'RE', 'LRR', 'INSEER31')
const PG_LRN = ligne('3814', 'EN', 'LRN', 'TERFXFR')
const BU_LRR = ligne('2473', 'CR', 'LRR', 'INSEER31')
const BU_LRN = ligne('2473', 'VU', 'LRN', 'TERFXFR')
const BL_LRN = ligne('9999', 'DD', 'LRN', 'TERFXFR')
const BL_LRE = ligne('9999', 'EN', 'LRE', 'EUROPE')

const speciesData = new Map([
  ['3814', espece('3814', 'Pie-grièche grise', PG_LRR, { 'LRR|INSEER31': PG_LRR, 'LRN|TERFXFR': PG_LRN })],
  ['2473', espece('2473', 'Butor étoilé', BU_LRR, { 'LRR|INSEER31': BU_LRR, 'LRN|TERFXFR': BU_LRN })],
  // Présente sur la seule nationale : « Pas sur cette liste » dans la colonne régionale.
  ['9999', espece('9999', 'Blongios nain', BL_LRE, { 'LRN|TERFXFR': BL_LRN, 'LRE|EUROPE': BL_LRE })],
])

const observations = [
  { 'Cd Ref': '3814', 'Nb Obs': 3, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': '2473', 'Nb Obs': 9, 'An Obs': 2023, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': '9999', 'Nb Obs': 5, 'An Obs': 2021, 'Insee (Synthese!Insee)': '80021' },
]

const store = {
  communeData: new Map([['80021', { nom: 'Amiens', observations, phenologie: [], totalObs: 17, totalEsp: 3 }]]),
  speciesData,
  filters: {
    selectedMois: null, anneeDebut: null, anneeFin: null, selectedGroupe: null, selectedGroup2: null,
    selectedRegne: null, selectedPhylum: null, selectedClasse: null, selectedOrdre: null,
    selectedFamille: null, selectedRedListCategory: null, selectedStatutReglementaire: null,
    selectedEspece: null, selectedAnnee: null,
  },
  applyFilterEvent: vi.fn(),
}

vi.mock('../../store/useAppStore', () => ({ useAppStore: vi.fn(() => store) }))
vi.mock('../../utils/filterUtils', () => ({ filterObservations: vi.fn((obs: unknown[]) => obs) }))
vi.mock('../NoDataAnimation', () => ({ default: () => <div data-testid="no-data" /> }))
vi.mock('lucide-react', () => ({
  Shield: () => <span data-testid="icon-shield" />,
  MousePointerClick: () => <span />,
  FileText: () => <span />,
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

import ListePatrimoniale from '../ListePatrimoniale'

/** Seul le Blongios y figure : trier sur elle n'a pas l'ordre du verdict (RE, CR, EN). */
const EUROPE: ColonneLr = { cle: 'LRE|EUROPE', libelle: 'Liste rouge Europe' }

const COLONNES: ColonneLr[] = [
  { cle: 'LRR|INSEER31', libelle: 'Liste rouge Nord-Pas-de-Calais' },
  { cle: 'LRN|TERFXFR', libelle: 'Liste rouge France métropolitaine' },
]

/** Les noms vernaculaires des lignes, dans l'ordre affiché. */
const ordreNoms = (): string[] =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((tr) => (tr.querySelector('td')?.firstChild?.textContent ?? '').trim())

/** Le texte de la cellule de la colonne `libelle` pour la ligne `nom`. */
function cellule(nom: string, libelle: string): HTMLElement {
  const entetes = screen.getAllByRole('columnheader')
  const index = entetes.findIndex((th) => th.textContent?.includes(libelle))
  const tr = screen.getAllByRole('row').find((r) => r.textContent?.includes(nom))!
  return within(tr).getAllByRole('cell')[index]
}

beforeEach(() => store.applyFilterEvent.mockReset())

describe('ListePatrimoniale : colonnes de Listes rouges', () => {
  it('sans réglage : aucune colonne de plus, aucune colonne figée', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.queryByText(/Liste rouge Nord/)).toBeNull()
    expect(screen.getAllByRole('columnheader')).toHaveLength(8)
    expect(document.body.innerHTML).not.toMatch(/sticky|@container/)
  })

  it('les colonnes réglées REMPLACENT « Statut LR », après « Groupe », dans l’ordre réglé', () => {
    render(<ListePatrimoniale codeZone="80021" colonnesLr={COLONNES} />)
    const entetes = screen.getAllByRole('columnheader').map((th) => th.textContent ?? '')
    expect(entetes.some((t) => /Statut LR|^LR/.test(t))).toBe(false)
    const iGroupe = entetes.findIndex((t) => t.includes('Groupe'))
    expect(entetes[iGroupe + 1]).toContain('Liste rouge Nord-Pas-de-Calais')
    expect(entetes[iGroupe + 2]).toContain('Liste rouge France métropolitaine')
    expect(entetes).toHaveLength(8 - 1 + COLONNES.length)
    expect(document.body.textContent).not.toMatch(/INSEE|TERFXFR/)
  })

  it('chaque cellule montre le code de SA liste', () => {
    render(<ListePatrimoniale codeZone="80021" colonnesLr={COLONNES} />)
    expect(within(cellule('Butor étoilé', 'Nord-Pas-de-Calais')).getByTitle('CR')).toBeTruthy()
    expect(within(cellule('Butor étoilé', 'France métropolitaine')).getByTitle('VU')).toBeTruthy()
    expect(within(cellule('Pie-grièche grise', 'France métropolitaine')).getByTitle('EN')).toBeTruthy()
    // `DD` a son badge comme tout autre code.
    expect(within(cellule('Blongios nain', 'France métropolitaine')).getByTitle('DD')).toBeTruthy()
  })

  it('une cellule n’est jamais vide : « Pas sur cette liste »', () => {
    render(<ListePatrimoniale codeZone="80021" colonnesLr={COLONNES} />)
    expect(cellule('Blongios nain', 'Nord-Pas-de-Calais').textContent).toBe('Pas sur cette liste')
  })

  it('le tri par défaut suit la PREMIÈRE colonne réglée', () => {
    render(<ListePatrimoniale codeZone="80021" colonnesLr={[...COLONNES].reverse()} />)
    const th = screen.getAllByRole('columnheader').find((t) => t.textContent?.includes('France métropolitaine'))!
    expect(th.getAttribute('aria-sort')).toBe('ascending')
    // EN (Pie-grièche) < VU (Butor) < DD (Blongios)
    expect(ordreNoms()).toEqual(['Pie-grièche grise', 'Butor étoilé', 'Blongios nain'])
  })

  it('le tri par défaut ne suit plus le verdict : la colonne Europe met le Blongios en tête', () => {
    render(<ListePatrimoniale codeZone="80021" colonnesLr={[EUROPE]} />)
    // EN (Blongios), puis les absents par nombre d'observations décroissant : Butor (9), Pie-grièche (3).
    expect(ordreNoms()).toEqual(['Blongios nain', 'Butor étoilé', 'Pie-grièche grise'])
  })

  it('chaque colonne trie par gravité, « Pas sur cette liste » en dernier, aria-sort posé', () => {
    render(<ListePatrimoniale codeZone="80021" colonnesLr={COLONNES} />)
    const th = screen.getAllByRole('columnheader').find((t) => t.textContent?.includes('France métropolitaine'))!
    expect(th.getAttribute('aria-sort')).toBe('none')
    fireEvent.click(th)
    expect(th.getAttribute('aria-sort')).toBe('ascending')
    // EN (Pie-grièche) < VU (Butor) < DD (Blongios)
    expect(ordreNoms()).toEqual(['Pie-grièche grise', 'Butor étoilé', 'Blongios nain'])

    const thRegion = screen.getAllByRole('columnheader').find((t) => t.textContent?.includes('Nord-Pas-de-Calais'))!
    fireEvent.click(thRegion)
    expect(thRegion.getAttribute('aria-sort')).toBe('ascending')
    // La rampe de gravité classe les disparues devant les menacées : RE (Pie-grièche) < CR
    // (Butor). L'absence de ligne vient après tout code.
    expect(ordreNoms()).toEqual(['Pie-grièche grise', 'Butor étoilé', 'Blongios nain'])
    fireEvent.click(thRegion)
    expect(thRegion.getAttribute('aria-sort')).toBe('descending')
  })

  it('AC5 : avec des colonnes, la colonne du nom est figée à gauche, en-tête compris', () => {
    render(<ListePatrimoniale codeZone="80021" colonnesLr={COLONNES} />)
    const premiereEntete = screen.getAllByRole('columnheader')[0]
    // Figée quand le TABLEAU est étroit (requête de conteneur), là où il défile : mobile, et les
    // deux tableaux côte à côte de la comparaison ; à pleine largeur il tient sans défiler.
    expect(premiereEntete.closest('.\\@container')).not.toBeNull()
    expect(premiereEntete.className).toMatch(/@max-5xl:sticky/)
    expect(premiereEntete.className).toMatch(/@max-5xl:left-0/)
    expect(premiereEntete.className).toMatch(/@max-5xl:bg-white/)
    for (const tr of screen.getAllByRole('row').slice(1)) {
      expect(within(tr).getAllByRole('cell')[0].className).toMatch(/@max-5xl:sticky/)
    }
  })

  it('AC5 : les colonnes choisies restent visibles sous `sm`', () => {
    render(<ListePatrimoniale codeZone="80021" colonnesLr={COLONNES} />)
    const th = screen.getAllByRole('columnheader').find((t) => t.textContent?.includes('France métropolitaine'))!
    expect(th.className).not.toMatch(/\bhidden\b/)
    expect(cellule('Butor étoilé', 'France métropolitaine').className).not.toMatch(/\bhidden\b/)
  })
})

// ─── AC7 : l'export CSV a les mêmes colonnes que l'écran ────────────────────
import { extractListePatrimoniale } from '../../lib/statDataExtractors'

describe('extractListePatrimoniale : colonnes de Listes rouges (AC7)', () => {
  const zone = store.communeData.get('80021') as never

  // Série backlog-noms-fr, story 4 (D-N12) : « Nom français » s'ajoute en dernier, après les
  // colonnes de l'écran ; aucune ne change de nom ni de place.
  it('sans colonne : les 7 colonnes d’avant, puis « Nom français »', () => {
    expect(extractListePatrimoniale(zone, speciesData as never).headers).toHaveLength(8)
    expect(extractListePatrimoniale(zone, speciesData as never, undefined, []).headers).toHaveLength(8)
  })

  it('6 + n colonnes, mêmes en-têtes que l’écran : les colonnes réglées remplacent « Statut LR »', () => {
    const { headers, rows } = extractListePatrimoniale(zone, speciesData as never, undefined, COLONNES)
    expect(headers).toEqual([
      'Nom scientifique', 'Nom vernaculaire', 'Groupe',
      'Liste rouge Nord-Pas-de-Calais', 'Liste rouge France métropolitaine',
      'Protection', 'Nb observations', 'Dernière année', 'Nom français',
    ])
    const parNom = new Map(rows.map((r) => [r[1], r]))
    expect(parNom.get('Butor étoilé')?.slice(3, 5)).toEqual(['CR', 'VU'])
    expect(parNom.get('Blongios nain')?.slice(3, 5)).toEqual(['Pas sur cette liste', 'DD'])
    expect(parNom.get('Butor étoilé')?.[6]).toBe(9)
    expect(JSON.stringify({ headers, rows })).not.toMatch(/INSEE|TERFXFR/)
  })

  it('le tri suit la première colonne, « Pas sur cette liste » en dernier, départagé par le nombre d’observations', () => {
    const { rows } = extractListePatrimoniale(zone, speciesData as never, undefined, COLONNES)
    // RE (Pie-grièche) < CR (Butor) < absent (Blongios)
    expect(rows.map((r) => r[1])).toEqual(['Pie-grièche grise', 'Butor étoilé', 'Blongios nain'])
    const parNational = extractListePatrimoniale(zone, speciesData as never, undefined, [...COLONNES].reverse()).rows
    // EN (Pie-grièche) < VU (Butor) < DD (Blongios)
    expect(parNational.map((r) => r[1])).toEqual(['Pie-grièche grise', 'Butor étoilé', 'Blongios nain'])
    // Le verdict dirait RE, CR, EN : la colonne Europe met le Blongios devant, les absents ensuite.
    const parEurope = extractListePatrimoniale(zone, speciesData as never, undefined, [EUROPE]).rows
    expect(parEurope.map((r) => r[1])).toEqual(['Blongios nain', 'Butor étoilé', 'Pie-grièche grise'])
  })

  it('le départage lit bien le NOMBRE d’observations, pas la dernière année, avec ou sans colonne', () => {
    // Deux absents de la liste Europe, et deux verdicts de même rang (CR) : le plus observé
    // (Pie-grièche, 20) est aussi le plus ancien (2020), l'année classerait à l'envers.
    const PG_CR = ligne('3814', 'CR', 'LRR', 'INSEER31')
    const especes = new Map([
      ['3814', espece('3814', 'Pie-grièche grise', PG_CR, { 'LRR|INSEER31': PG_CR })],
      ['2473', espece('2473', 'Butor étoilé', BU_LRR, { 'LRR|INSEER31': BU_LRR })],
    ])
    const z = {
      nom: 'Amiens',
      observations: [
        { 'Cd Ref': '3814', 'Nb Obs': 20, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
        { 'Cd Ref': '2473', 'Nb Obs': 2, 'An Obs': 2024, 'Insee (Synthese!Insee)': '80021' },
      ],
    } as never
    const attendu = ['Pie-grièche grise', 'Butor étoilé']
    expect(extractListePatrimoniale(z, especes as never).rows.map((r) => r[1])).toEqual(attendu)
    expect(extractListePatrimoniale(z, especes as never, undefined, [EUROPE]).rows.map((r) => r[1])).toEqual(attendu)
  })
})
