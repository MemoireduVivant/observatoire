// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fixtures partagées des constructeurs territoire (story `backlog-vue-tableau-6`) : une commune et
 * son catalogue, au format du feed (`CommuneData`, `SpeciesData`), sans store ni DB.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'

export function filtres(overrides: Partial<FilterState> = {}): FilterState {
  return {
    selectedGroupe: null,
    selectedGroup2: null,
    selectedMois: null,
    selectedRegne: null,
    selectedPhylum: null,
    selectedClasse: null,
    selectedOrdre: null,
    selectedFamille: null,
    selectedAnnee: null,
    selectedRedListCategory: null,
    selectedStatutReglementaire: null,
    selectedLrPortee: null,
    selectedLrRegion: null,
    selectedTriEspeces: null,
    selectedObservationEspeces: null,
    selectedRaccourcisEspeces: null,
    selectedEspece: null,
    selectedDate: null,
    anneeDebut: null,
    anneeFin: null,
    excludeIncompleteYear: false,
    activeFilters: [],
    ...overrides,
  }
}

type Lignee = Pick<SpeciesData, 'regne' | 'phylum' | 'classe' | 'ordre' | 'famille'>

export function espece(cdRef: string, nomValide: string, nomVern: string, lignee: Lignee): SpeciesData {
  return {
    cdRef,
    nomValide,
    nomComplet: nomValide,
    nomVern,
    groupe: 'Groupe',
    group2: 'Groupe',
    ...lignee,
    lrParListe: {},
    statuts: [],
    patrimoniale: false,
    observations: [],
  }
}

export function obs(cdRef: string, nbObs: number, cdRefSp?: string | null): SyntheseInsee {
  return {
    'Insee (Synthese!Insee)': '80001',
    'Cd Ref': cdRef,
    ...(cdRefSp !== undefined ? { 'Cd Ref Sp': cdRefSp } : {}),
    'Nb Obs': nbObs,
    'An Obs': 2022,
  }
}

export function commune(observations: SyntheseInsee[]): CommuneData {
  return {
    insee: '80001',
    nom: 'Commune',
    observations,
    phenologie: [],
    totalObs: observations.reduce((s, o) => s + o['Nb Obs'], 0),
    totalEsp: new Set(observations.map((o) => o['Cd Ref'])).size,
  }
}

const OISEAU = { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves' }

/**
 * Catalogue commun aux deux mondes (AC3) : deux passereaux (une sous-espèce repliée sur son
 * espèce), un ansériforme, un mammifère, un genre (pas une espèce, `Cd Ref Sp` NULL), une
 * plante sans classe (rang vide).
 */
export const CATALOGUE = new Map<string, SpeciesData>([
  ['4117', espece('4117', 'Turdus merula', 'Merle noir', { ...OISEAU, ordre: 'Passeriformes', famille: 'Turdidae' })],
  ['4118', espece('4118', 'Turdus merula merula', 'Merle noir', { ...OISEAU, ordre: 'Passeriformes', famille: 'Turdidae' })],
  ['3967', espece('3967', 'Erithacus rubecula', 'Rougegorge familier', { ...OISEAU, ordre: 'Passeriformes', famille: 'Muscicapidae' })],
  ['1966', espece('1966', 'Anas platyrhynchos', 'Canard colvert', { ...OISEAU, ordre: 'Anseriformes', famille: 'Anatidae' })],
  ['60015', espece('60015', 'Vulpes vulpes', 'Renard roux', { regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae' })],
  ['190000', espece('190000', 'Anas', '', { ...OISEAU, ordre: 'Anseriformes', famille: 'Anatidae' })],
  ['80000', espece('80000', 'Equisetum arvense', 'Prêle des champs', { regne: 'Plantae', phylum: '', classe: '', ordre: 'Equisetales', famille: 'Equisetaceae' })],
])

/** Observations de la commune (`9999` n'est pas au catalogue : écarté comme dans le graphique). */
export const OBSERVATIONS: SyntheseInsee[] = [
  obs('4117', 10, '4117'),
  obs('4118', 2, '4117'),
  obs('3967', 5, '3967'),
  obs('1966', 7, '1966'),
  obs('190000', 1, null),
  obs('60015', 3, '60015'),
  obs('80000', 4, '80000'),
  obs('9999', 50, '9999'),
]
