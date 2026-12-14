// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// ────────────────────────────────────────────────
// Mocks portail (createPortal → rendu inline en test)
// ────────────────────────────────────────────────
vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal() as typeof import('react-dom')
  return { ...actual, createPortal: (node: React.ReactNode) => node }
})

vi.mock('lucide-react', () => ({
  ChevronDown: () => <span data-testid="chevron-down" />,
  Check: () => <span data-testid="check-icon" />,
  X: ({ size }: { size: number }) => <span data-testid="x-icon" data-size={size} />,
  Search: () => <span data-testid="search-icon" />,
}))

// ────────────────────────────────────────────────
// Données de test
// ────────────────────────────────────────────────

const makeSpeciesData = () => new Map([
  ['100', { cdRef: '100', nomValide: 'Turdus merula', nomVern: 'Merle noir', nomComplet: 'Turdus merula L.', groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', listeRouge: null, statuts: [], observations: [] }],
  ['200', { cdRef: '200', nomValide: 'Erithacus rubecula', nomVern: 'Rougegorge familier', nomComplet: 'Erithacus rubecula (L.)', groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Muscicapidae', listeRouge: null, statuts: [], observations: [] }],
  ['300', { cdRef: '300', nomValide: 'Capreolus capreolus', nomVern: 'Chevreuil européen', nomComplet: 'Capreolus capreolus (L.)', groupe: 'Mammifères', group2: 'Mammifères', regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Artiodactyla', famille: 'Cervidae', listeRouge: null, statuts: [], observations: [] }],
  ['400', { cdRef: '400', nomValide: 'Rana temporaria', nomVern: '', nomComplet: 'Rana temporaria L.', groupe: 'Amphibiens', group2: 'Grenouilles', regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae', listeRouge: null, statuts: [], observations: [] }],
])

import SpeciesAutocomplete from '../SpeciesAutocomplete'

const onToggle = vi.fn()
const onClear = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
})

// ────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────

describe('SpeciesAutocomplete — état initial', () => {
  it('affiche le placeholder quand aucune espèce sélectionnée', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={[]} onToggle={onToggle} onClear={onClear} />)
    expect(screen.getAllByText('Rechercher une espèce').length).toBeGreaterThanOrEqual(1)
  })

  it('affiche le nom vernaculaire pour 1 espèce sélectionnée', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={['100']} onToggle={onToggle} onClear={onClear} />)
    expect(screen.getAllByText('Merle noir').length).toBeGreaterThanOrEqual(1)
  })

  it('affiche le compte pour plusieurs espèces sélectionnées', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={['100', '200']} onToggle={onToggle} onClear={onClear} />)
    expect(screen.getAllByText('2 espèces').length).toBeGreaterThanOrEqual(1)
  })

  it('n\'affiche pas le bouton × quand rien n\'est sélectionné', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={[]} onToggle={onToggle} onClear={onClear} />)
    const clearBtn = screen.queryByRole('button', { name: /effacer le filtre espèce/i })
    expect(clearBtn).toBeNull()
  })
})

describe('SpeciesAutocomplete — ouverture du dropdown', () => {
  it('ouvre le dropdown au clic sur le bouton', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={[]} onToggle={onToggle} onClear={onClear} />)
    const button = screen.getByRole('button', { name: /rechercher une espèce/i })
    fireEvent.click(button)
    expect(screen.getByPlaceholderText('Nom vernaculaire ou scientifique…')).toBeTruthy()
  })

  it('affiche le message "2 caractères" avant de saisir', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={[]} onToggle={onToggle} onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: /rechercher une espèce/i }))
    expect(screen.getByText(/saisir au moins 2 caractères/i)).toBeTruthy()
  })
})

describe('SpeciesAutocomplete — recherche et suggestions', () => {
  it('filtre les espèces par nom vernaculaire', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={[]} onToggle={onToggle} onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: /rechercher une espèce/i }))
    fireEvent.change(screen.getByPlaceholderText('Nom vernaculaire ou scientifique…'), { target: { value: 'merle' } })
    expect(screen.getByText('Merle noir')).toBeTruthy()
    expect(screen.queryByText('Rougegorge familier')).toBeNull()
  })

  it('filtre les espèces par nom scientifique', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={[]} onToggle={onToggle} onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: /rechercher une espèce/i }))
    fireEvent.change(screen.getByPlaceholderText('Nom vernaculaire ou scientifique…'), { target: { value: 'erithacus' } })
    expect(screen.getByText('Rougegorge familier')).toBeTruthy()
    expect(screen.queryByText('Merle noir')).toBeNull()
  })

  it('affiche le nom scientifique quand il n\'y a pas de nom vernaculaire', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={[]} onToggle={onToggle} onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: /rechercher une espèce/i }))
    fireEvent.change(screen.getByPlaceholderText('Nom vernaculaire ou scientifique…'), { target: { value: 'rana' } })
    expect(screen.getByText('Rana temporaria')).toBeTruthy()
  })

  it('affiche un message "aucune espèce" si aucun résultat', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={[]} onToggle={onToggle} onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: /rechercher une espèce/i }))
    fireEvent.change(screen.getByPlaceholderText('Nom vernaculaire ou scientifique…'), { target: { value: 'zzznope' } })
    expect(screen.getByText(/aucune espèce trouvée/i)).toBeTruthy()
  })

  it('la recherche est insensible à la casse', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={[]} onToggle={onToggle} onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: /rechercher une espèce/i }))
    fireEvent.change(screen.getByPlaceholderText('Nom vernaculaire ou scientifique…'), { target: { value: 'MERLE' } })
    expect(screen.getByText('Merle noir')).toBeTruthy()
  })
})

describe('SpeciesAutocomplete — sélection / désélection', () => {
  it('appelle onToggle avec le cdRef au clic sur une suggestion', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={[]} onToggle={onToggle} onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: /rechercher une espèce/i }))
    fireEvent.change(screen.getByPlaceholderText('Nom vernaculaire ou scientifique…'), { target: { value: 'merle' } })
    const suggestion = screen.getByText('Merle noir').closest('button')!
    fireEvent.click(suggestion)
    expect(onToggle).toHaveBeenCalledWith('100')
  })

  it('appelle onClear au clic sur le bouton ×', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={['100']} onToggle={onToggle} onClear={onClear} />)
    const clearBtn = screen.getByRole('button', { name: /effacer le filtre espèce/i })
    fireEvent.click(clearBtn)
    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('affiche la puce de sélection dans le pied du dropdown pour une espèce sélectionnée', () => {
    render(<SpeciesAutocomplete speciesData={makeSpeciesData()} selected={['100']} onToggle={onToggle} onClear={onClear} />)
    // Le bouton principal affiche "1 espèce" ou "Merle noir" (nom vern pour 1 sélection)
    const mainBtn = screen.getAllByRole('button')[0]
    fireEvent.click(mainBtn)
    // Le nom doit apparaître dans la zone tags du dropdown (pied)
    const merleTexts = screen.getAllByText('Merle noir')
    expect(merleTexts.length).toBeGreaterThanOrEqual(1)
  })
})

describe('SpeciesAutocomplete — speciesData null', () => {
  it('affiche le placeholder sans erreur quand speciesData est null', () => {
    render(<SpeciesAutocomplete speciesData={null} selected={[]} onToggle={onToggle} onClear={onClear} />)
    expect(screen.getAllByText('Rechercher une espèce').length).toBeGreaterThanOrEqual(1)
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : la suggestion nomme l'espèce par son nom français
 * (`nomFrancaisEspece`, D-N4), le latin en sous-ligne, en italique (D-N11, D-N10) ; sans nom
 * français, le latin seul, une fois, en italique. La recherche porte toujours sur le `nom_vern`
 * COMPLET : un nom secondaire trouvé s'affiche en « aussi : X » (D-N6). La valeur posée reste le
 * `cd_ref` (D-N2).
 */
describe('SpeciesAutocomplete — noms français (backlog-noms-fr)', () => {
  const avecCitron = () => new Map([
    ...makeSpeciesData(),
    ['54383', { cdRef: '54383', nomValide: 'Gonepteryx rhamni', nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', nomComplet: 'Gonepteryx rhamni (L., 1758)', groupe: 'Arthropodes', group2: 'Insectes', regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Lepidoptera', famille: 'Pieridae', listeRouge: null, statuts: [], observations: [] }],
  ])
  const chercher = (speciesData: ReturnType<typeof avecCitron>, saisie: string) => {
    render(<SpeciesAutocomplete speciesData={speciesData} selected={[]} onToggle={onToggle} onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: /rechercher une espèce/i }))
    fireEvent.change(screen.getByPlaceholderText('Nom vernaculaire ou scientifique…'), { target: { value: saisie } })
  }

  it('« Citron » en titre, *Gonepteryx rhamni* en sous-ligne italique, jamais la liste brute', () => {
    chercher(avecCitron(), 'citron')
    expect(screen.getByText('Citron')).not.toHaveClass('italic')
    expect(screen.getByText('Gonepteryx rhamni')).toHaveClass('italic')
    expect(screen.queryByText(/Limon \(Le\)/)).toBeNull()
    expect(screen.queryByText(/aussi :/)).toBeNull()
    fireEvent.click(screen.getByText('Citron'))
    expect(onToggle).toHaveBeenCalledWith('54383')
  })

  it('la saisie d’un nom secondaire trouve toujours l’espèce, et la ligne dit « aussi : Piéride du Nerprun »', () => {
    chercher(avecCitron(), 'piéride du')
    expect(screen.getByText('Citron')).toBeInTheDocument()
    expect(screen.getByText('aussi : Piéride du Nerprun')).toBeInTheDocument()
  })

  it('espèce sans nom français : le latin seul, une fois, en italique', () => {
    chercher(avecCitron(), 'rana')
    const latins = screen.getAllByText('Rana temporaria')
    expect(latins).toHaveLength(1)
    expect(latins[0]).toHaveClass('italic')
  })

  it('déclencheur et pastille de l’espèce choisie : « Citron », pas la liste brute', () => {
    render(<SpeciesAutocomplete speciesData={avecCitron()} selected={['54383']} onToggle={onToggle} onClear={onClear} />)
    expect(screen.getAllByText('Citron').length).toBeGreaterThanOrEqual(1)
    fireEvent.click(screen.getByRole('button', { name: /Citron/ }))
    expect(screen.getAllByTitle('Citron').length).toBeGreaterThanOrEqual(1)
    expect(document.body.textContent).not.toMatch(/Limon/)
  })
})
