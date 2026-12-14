// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { renderHook } from '@testing-library/react'
import { vi } from 'vitest'
import { useFilteredSpecies } from '../useFilteredSpecies'
import { useAppStore } from '../../store/useAppStore'

vi.mock('../../store/useAppStore')

const mockedUseAppStore = vi.mocked(useAppStore)

const makeFilters = (overrides = {}) => ({
  selectedGroupe: null,
  selectedGroup2: null,
  selectedMois: null,

  selectedRegne: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedAnnee: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  anneeDebut: null,
  anneeFin: null,
  activeFilters: [],
  ...overrides,
})

const makeSpecies = (cdRef: string, overrides = {}) => ({
  cdRef,
  nomValide: `Espece ${cdRef}`,
  nomComplet: `Especia ${cdRef} L.`,
  nomVern: `Espèce vernaculaire ${cdRef}`,
  groupe: 'Oiseaux',
  group2: 'Oiseaux',
  regne: 'Animalia',
  ordre: 'Ordre1',
  famille: 'Famille1',
  listeRouge: undefined,
  statuts: [],
  observations: [],
  ...overrides,
})

const makeObs = (cdRef: string, nbObs = 5, anObs = 2022) => ({
  'Cd Ref': cdRef,
  'Nb Obs': nbObs,
  'An Obs': anObs,
  'Mois Obs': 3,
  'Insee (Synthese!Insee)': '80001',
})

const makePheno = (cdRef: string, moisObs = 3, nbDonnees = 10) => ({
  'CD REF (pheno!mois!insee)': cdRef,
  'Mois Obs': moisObs,
  'Nb Donnees': nbDonnees,
  'Insee (Pheno!mois!insee)': '80001',
})

const mockCommuneData = new Map([
  ['80001', {
    insee: '80001',
    nom: 'Commune Test',
    observations: [
      makeObs('1001', 10),
      makeObs('1002', 5),
      makeObs('1003', 3),
    ],
    phenologie: [
      makePheno('1001', 3, 10),
      makePheno('1002', 3, 5),
      makePheno('1001', 6, 8),
    ],
    totalObs: 18,
    totalEsp: 3,
  }],
])

const mockSpeciesData = new Map([
  ['1001', makeSpecies('1001', { groupe: 'Oiseaux', group2: 'Oiseaux', listeRouge: { 'Label Statut': 'EN', 'Cd Type Statut': 'LR' } as any })],
  ['1002', makeSpecies('1002', { groupe: 'Mammifères', group2: 'Mammifères', listeRouge: { 'Label Statut': 'LC', 'Cd Type Statut': 'LR' } as any })],
  ['1003', makeSpecies('1003', { groupe: 'Oiseaux', group2: 'Oiseaux', listeRouge: undefined })],
])

describe('useFilteredSpecies', () => {
  it('retourne toutes les espèces de la commune sans filtre', () => {
    mockedUseAppStore.mockReturnValue({
      speciesData: mockSpeciesData,
      communeData: mockCommuneData,
      filters: makeFilters(),
    } as any)

    const { result } = renderHook(() => useFilteredSpecies('80001'))
    expect(result.current.rows.length).toBe(3)
  })

  it('retourne uniquement les oiseaux avec filtre selectedGroupe = Oiseaux', () => {
    mockedUseAppStore.mockReturnValue({
      speciesData: mockSpeciesData,
      communeData: mockCommuneData,
      filters: makeFilters({ selectedGroupe: 'Oiseaux' }),
    } as any)

    const { result } = renderHook(() => useFilteredSpecies('80001'))
    const groups = result.current.rows.map(r => r.group1Inpn)
    expect(groups.every(g => g === 'Oiseaux')).toBe(true)
    expect(result.current.rows.length).toBe(2)
  })

  it('retourne uniquement les espèces EN avec filtre selectedRedListCategory = EN', () => {
    mockedUseAppStore.mockReturnValue({
      speciesData: mockSpeciesData,
      communeData: mockCommuneData,
      filters: makeFilters({ selectedRedListCategory: 'EN' }),
    } as any)

    const { result } = renderHook(() => useFilteredSpecies('80001'))
    expect(result.current.rows.length).toBe(1)
    expect(result.current.rows[0].cdRef).toBe('1001')
  })

  it('filtre par mois 3 (Mars) via observations', () => {
    mockedUseAppStore.mockReturnValue({
      speciesData: mockSpeciesData,
      communeData: mockCommuneData,
      filters: makeFilters({ selectedMois: 3 }),
    } as any)

    const { result } = renderHook(() => useFilteredSpecies('80001'))
    // Mois 3 : les 3 espèces ont des observations en mars (Mois Obs = 3)
    expect(result.current.rows.length).toBe(3)
    const cdRefs = result.current.rows.map(r => r.cdRef)
    expect(cdRefs).toContain('1001')
    expect(cdRefs).toContain('1002')
    expect(cdRefs).toContain('1003')
  })

  it('filtre combiné mois + groupe retourne l\'intersection correcte', () => {
    mockedUseAppStore.mockReturnValue({
      speciesData: mockSpeciesData,
      communeData: mockCommuneData,
      filters: makeFilters({ selectedMois: 3, selectedGroupe: 'Oiseaux' }),
    } as any)

    const { result } = renderHook(() => useFilteredSpecies('80001'))
    // Mois 3 ET Oiseaux : 1001 et 1003 (les deux Oiseaux observés en mars)
    expect(result.current.rows.length).toBe(2)
    const cdRefs = result.current.rows.map(r => r.cdRef)
    expect(cdRefs).toContain('1001')
    expect(cdRefs).toContain('1003')
  })

  it('ne retourne pas d\'erreur si cdRef absent dans speciesData', () => {
    const communeDataWithUnknownRef = new Map([
      ['80001', {
        ...mockCommuneData.get('80001')!,
        observations: [
          makeObs('9999', 5), // cdRef inconnu
          makeObs('1001', 10),
        ],
      }],
    ])

    mockedUseAppStore.mockReturnValue({
      speciesData: mockSpeciesData,
      communeData: communeDataWithUnknownRef,
      filters: makeFilters(),
    } as any)

    const { result } = renderHook(() => useFilteredSpecies('80001'))
    // 9999 ignoré, seulement 1001 retourné
    expect(result.current.rows.length).toBe(1)
    expect(result.current.rows[0].cdRef).toBe('1001')
  })

  it('retourne tableau vide sans erreur si selectedGroupe = valeur inexistante', () => {
    mockedUseAppStore.mockReturnValue({
      speciesData: mockSpeciesData,
      communeData: mockCommuneData,
      filters: makeFilters({ selectedGroupe: 'ValeurInexistante' }),
    } as any)

    const { result } = renderHook(() => useFilteredSpecies('80001'))
    expect(result.current.rows).toEqual([])
    expect(result.current.maxObservations).toBe(1)
  })

  it('retourne maxObservations = 1 quand rows est vide', () => {
    mockedUseAppStore.mockReturnValue({
      speciesData: mockSpeciesData,
      communeData: mockCommuneData,
      filters: makeFilters({ selectedGroupe: 'Aucun' }),
    } as any)

    const { result } = renderHook(() => useFilteredSpecies('80001'))
    expect(result.current.maxObservations).toBe(1)
  })

  it('retourne tableau vide si communeData est null', () => {
    mockedUseAppStore.mockReturnValue({
      speciesData: mockSpeciesData,
      communeData: null,
      filters: makeFilters(),
    } as any)

    const { result } = renderHook(() => useFilteredSpecies('80001'))
    expect(result.current.rows).toEqual([])
  })

  it('retourne tableau vide sans erreur si speciesData est null', () => {
    mockedUseAppStore.mockReturnValue({
      speciesData: null,
      communeData: mockCommuneData,
      filters: makeFilters(),
    } as any)

    const { result } = renderHook(() => useFilteredSpecies('80001'))
    expect(result.current.rows).toEqual([])
    expect(result.current.maxObservations).toBe(1)
  })
})
