// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { convertMonthNamesToNumbers, matchesSpeciesFilters, filterObservations, filterPhenologie, sommeNbObs, selectNbObsFiltres } from '../filterUtils'
import type { FilterState, SyntheseInsee, PhenoMoisInsee } from '../../types'
import type { SpeciesData } from '../dataJoiner'

const emptyFilters: FilterState = {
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
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: false,
  activeFilters: [],
}

describe('convertMonthNamesToNumbers', () => {
  it('retourne [] si null', () => {
    expect(convertMonthNamesToNumbers(null)).toEqual([])
  })

  it('retourne [] si tableau vide', () => {
    expect(convertMonthNamesToNumbers([])).toEqual([])
  })

  it('convertit Janvier → [1]', () => {
    expect(convertMonthNamesToNumbers('Janvier')).toEqual([1])
  })

  it('convertit Février → [2]', () => {
    expect(convertMonthNamesToNumbers('Février')).toEqual([2])
  })

  it('convertit Mars → [3]', () => {
    expect(convertMonthNamesToNumbers('Mars')).toEqual([3])
  })

  it('convertit Avril → [4]', () => {
    expect(convertMonthNamesToNumbers('Avril')).toEqual([4])
  })

  it('convertit Mai → [5]', () => {
    expect(convertMonthNamesToNumbers('Mai')).toEqual([5])
  })

  it('convertit Juin → [6]', () => {
    expect(convertMonthNamesToNumbers('Juin')).toEqual([6])
  })

  it('convertit Juillet → [7]', () => {
    expect(convertMonthNamesToNumbers('Juillet')).toEqual([7])
  })

  it('convertit Août → [8]', () => {
    expect(convertMonthNamesToNumbers('Août')).toEqual([8])
  })

  it('convertit Septembre → [9]', () => {
    expect(convertMonthNamesToNumbers('Septembre')).toEqual([9])
  })

  it('convertit Octobre → [10]', () => {
    expect(convertMonthNamesToNumbers('Octobre')).toEqual([10])
  })

  it('convertit Novembre → [11]', () => {
    expect(convertMonthNamesToNumbers('Novembre')).toEqual([11])
  })

  it('convertit Décembre → [12]', () => {
    expect(convertMonthNamesToNumbers('Décembre')).toEqual([12])
  })

  it('nom invalide → [0]', () => {
    expect(convertMonthNamesToNumbers('Foobar')).toEqual([0])
  })

  it('nombre déjà converti (passthrough) → [6]', () => {
    expect(convertMonthNamesToNumbers(6)).toEqual([6])
  })

  it('tableau de noms → tableau de numéros', () => {
    expect(convertMonthNamesToNumbers(['Mars', 'Avril'])).toEqual([3, 4])
  })

  it('tableau mixte string+number', () => {
    expect(convertMonthNamesToNumbers(['Janvier', 3] as any)).toEqual([1, 3])
  })
})

describe('matchesSpeciesFilters', () => {
  const makeSpecies = (overrides: Record<string, any> = {}) => ({
    regne: 'Animalia',
    groupe: 'Oiseaux',
    group2: 'Passereaux',
    ordre: 'Passeriformes',
    famille: 'Paridae',
    listeRouge: { 'Label Statut': 'LC' },
    statuts: [],
    ...overrides,
  })

  it('retourne true si aucun filtre actif', () => {
    expect(matchesSpeciesFilters(makeSpecies(), emptyFilters)).toBe(true)
  })

  it('retourne false si species est null', () => {
    expect(matchesSpeciesFilters(null, emptyFilters)).toBe(false)
  })

  it('filtre par règne — correspond', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedRegne: 'Animalia' })).toBe(true)
  })

  it('filtre par règne — ne correspond pas', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedRegne: 'Plantae' })).toBe(false)
  })

  it('filtre par groupe — correspond', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedGroupe: 'Oiseaux' })).toBe(true)
  })

  it('filtre par groupe — ne correspond pas', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedGroupe: 'Mammifères' })).toBe(false)
  })

  it('filtre par liste rouge scalaire — correspond', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedRedListCategory: 'LC' })).toBe(true)
  })

  it('filtre par liste rouge scalaire — ne correspond pas', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedRedListCategory: 'EN' })).toBe(false)
  })

  it('filtre par liste rouge tableau — correspond si au moins un match', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedRedListCategory: ['LC', 'NT'] })).toBe(true)
  })

  it('espèce sans liste rouge → statut "Non évalué"', () => {
    const species = makeSpecies({ listeRouge: null })
    expect(matchesSpeciesFilters(species, { ...emptyFilters, selectedRedListCategory: 'Non évalué' })).toBe(true)
    expect(matchesSpeciesFilters(species, { ...emptyFilters, selectedRedListCategory: 'LC' })).toBe(false)
  })

  it('filtre par Code Statut (compatibilité Sankey) — correspond quand Code ≠ Label', () => {
    const species = makeSpecies({ listeRouge: { 'Code Statut': 'VU', 'Label Statut': 'Vulnérable' } })
    expect(matchesSpeciesFilters(species, { ...emptyFilters, selectedRedListCategory: 'VU' })).toBe(true)
  })

  it('filtre par Label Statut (compatibilité Waffle) — correspond quand Code ≠ Label', () => {
    const species = makeSpecies({ listeRouge: { 'Code Statut': 'DD', 'Label Statut': 'DONNÉES INSUFFISANTES' } })
    expect(matchesSpeciesFilters(species, { ...emptyFilters, selectedRedListCategory: 'DONNÉES INSUFFISANTES' })).toBe(true)
  })

  it('filtre LR sur la catégorie affichée — couvre toutes les variantes de genre du libellé', () => {
    const masculin = makeSpecies({ listeRouge: { 'Code Statut': 'NT', 'Label Statut': 'Quasi menacé' } })
    const feminin = makeSpecies({ listeRouge: { 'Code Statut': 'NT', 'Label Statut': 'Quasi menacée' } })
    const filtre = { ...emptyFilters, selectedRedListCategory: 'Quasi menacée' }
    expect(matchesSpeciesFilters(masculin, filtre)).toBe(true)
    expect(matchesSpeciesFilters(feminin, filtre)).toBe(true)
  })

  it('filtre LR — ne correspond pas si ni Code ni Label ne matchent', () => {
    const species = makeSpecies({ listeRouge: { 'Code Statut': 'VU', 'Label Statut': 'Vulnérable' } })
    expect(matchesSpeciesFilters(species, { ...emptyFilters, selectedRedListCategory: 'LC' })).toBe(false)
  })

  it('statuts null — ne crash pas et traité comme vide', () => {
    const species = makeSpecies({ statuts: null })
    expect(matchesSpeciesFilters(species as any, { ...emptyFilters, selectedStatutReglementaire: 'Non réglementé' })).toBe(true)
  })

  it('statuts undefined — ne crash pas et traité comme vide', () => {
    const species = makeSpecies({ statuts: undefined })
    expect(matchesSpeciesFilters(species as any, { ...emptyFilters, selectedStatutReglementaire: 'Non réglementé' })).toBe(true)
  })

  it('filtre statut réglementaire — "Non réglementé" correspond si statuts vides', () => {
    const species = makeSpecies({ statuts: [] })
    expect(matchesSpeciesFilters(species, { ...emptyFilters, selectedStatutReglementaire: 'Non réglementé' })).toBe(true)
  })

  it('filtre statut réglementaire — "Non réglementé" échoue si statuts présents', () => {
    const species = makeSpecies({ statuts: [{ 'LABEL STATUT (statuts)': 'PN' }] })
    expect(matchesSpeciesFilters(species, { ...emptyFilters, selectedStatutReglementaire: 'Non réglementé' })).toBe(false)
  })

  it('filtre statut réglementaire — correspond si label présent', () => {
    const species = makeSpecies({ statuts: [{ 'LABEL STATUT (statuts)': 'PN' }] })
    expect(matchesSpeciesFilters(species, { ...emptyFilters, selectedStatutReglementaire: 'PN' })).toBe(true)
  })

  it('filtre statut réglementaire tableau — correspond si un label match', () => {
    const species = makeSpecies({ statuts: [{ 'LABEL STATUT (statuts)': 'PN' }] })
    expect(matchesSpeciesFilters(species, { ...emptyFilters, selectedStatutReglementaire: ['PN', 'DH'] })).toBe(true)
  })

  it('filtre statut réglementaire tableau — "Non réglementé" dans tableau + statuts vides', () => {
    const species = makeSpecies({ statuts: [] })
    expect(matchesSpeciesFilters(species, { ...emptyFilters, selectedStatutReglementaire: ['Non réglementé', 'PN'] })).toBe(true)
  })

  it('filtre par ordre — correspond', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedOrdre: 'Passeriformes' })).toBe(true)
  })

  it('filtre par ordre — ne correspond pas', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedOrdre: 'Falconiformes' })).toBe(false)
  })

  it('filtre par famille — correspond', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedFamille: 'Paridae' })).toBe(true)
  })

  it('filtre par famille — ne correspond pas', () => {
    expect(matchesSpeciesFilters(makeSpecies(), { ...emptyFilters, selectedFamille: 'Accipitridae' })).toBe(false)
  })
})

// --- Helpers pour filterObservations / filterPhenologie ---

const makeObs = (overrides: Partial<SyntheseInsee> = {}): SyntheseInsee => ({
  'Insee (Synthese!Insee)': '80001',
  'An Obs': 2020,
  'Cd Ref': 'sp1',
  'Nb Obs': 5,
  ...overrides,
})

const makePheno = (overrides: Partial<PhenoMoisInsee> = {}): PhenoMoisInsee => ({
  'Insee (Pheno!Mois!Insee)': '80001',
  'Mois Obs': 3,
  'CD REF (pheno!mois!insee)': 'sp1',
  'Nb Donnees': 10,
  ...overrides,
})

const makeSpeciesMap = (): Map<string, SpeciesData> => {
  const sp: SpeciesData = {
    cdRef: 'sp1',
    nomValide: 'Parus major',
    nomComplet: 'Parus major Linnaeus, 1758',
    nomVern: 'Mésange charbonnière',
    groupe: 'Oiseaux',
    group2: 'Passereaux',
    regne: 'Animalia',
    classe: 'Aves',
    ordre: 'Passeriformes',
    famille: 'Paridae',
    listeRouge: { 'CD NOM (lists!rouges)': 'sp1', 'Code Statut': 'LC', 'Label Statut': 'LC', 'Lb Adm Tr': '', 'Lb Type Statut': '' },
    statuts: [],
    observations: [],
  }
  return new Map([['sp1', sp]])
}

describe('filterObservations', () => {
  it('retourne toutes les obs si aucun filtre actif', () => {
    const obs = [makeObs(), makeObs({ 'An Obs': 2021 })]
    const result = filterObservations(obs, makeSpeciesMap(), emptyFilters)
    expect(result).toHaveLength(2)
  })

  it('filtre par anneeDebut', () => {
    const obs = [makeObs({ 'An Obs': 2018 }), makeObs({ 'An Obs': 2020 })]
    const result = filterObservations(obs, makeSpeciesMap(), { ...emptyFilters, anneeDebut: 2019 })
    expect(result).toHaveLength(1)
    expect(result[0]['An Obs']).toBe(2020)
  })

  it('filtre par anneeFin', () => {
    const obs = [makeObs({ 'An Obs': 2018 }), makeObs({ 'An Obs': 2022 })]
    const result = filterObservations(obs, makeSpeciesMap(), { ...emptyFilters, anneeFin: 2020 })
    expect(result).toHaveLength(1)
    expect(result[0]['An Obs']).toBe(2018)
  })

  it('filtre par plage anneeDebut + anneeFin', () => {
    const obs = [makeObs({ 'An Obs': 2018 }), makeObs({ 'An Obs': 2020 }), makeObs({ 'An Obs': 2022 })]
    const result = filterObservations(obs, makeSpeciesMap(), { ...emptyFilters, anneeDebut: 2019, anneeFin: 2021 })
    expect(result).toHaveLength(1)
    expect(result[0]['An Obs']).toBe(2020)
  })

  it('exclut les obs dont le Cd Ref est absent de speciesData', () => {
    const obs = [makeObs({ 'Cd Ref': 'unknown' })]
    const result = filterObservations(obs, makeSpeciesMap(), emptyFilters)
    expect(result).toHaveLength(0)
  })

  it('applique les filtres taxonomiques via matchesSpeciesFilters', () => {
    const obs = [makeObs()]
    const result = filterObservations(obs, makeSpeciesMap(), { ...emptyFilters, selectedGroupe: 'Mammifères' })
    expect(result).toHaveLength(0)
  })

  it('excludeIncompleteYear=true exclut les observations de l\'année en cours', () => {
    const currentYear = new Date().getFullYear()
    const obs = [
      makeObs({ 'An Obs': currentYear - 1 }),
      makeObs({ 'An Obs': currentYear }),
    ]
    const result = filterObservations(obs, makeSpeciesMap(), { ...emptyFilters, excludeIncompleteYear: true })
    expect(result).toHaveLength(1)
    expect(result[0]['An Obs']).toBe(currentYear - 1)
  })

  it('excludeIncompleteYear=false conserve les observations de l\'année en cours', () => {
    const currentYear = new Date().getFullYear()
    const obs = [
      makeObs({ 'An Obs': currentYear - 1 }),
      makeObs({ 'An Obs': currentYear }),
    ]
    const result = filterObservations(obs, makeSpeciesMap(), { ...emptyFilters, excludeIncompleteYear: false })
    expect(result).toHaveLength(2)
  })

  it('excludeIncompleteYear=true exclut aussi les années futures', () => {
    const currentYear = new Date().getFullYear()
    const obs = [
      makeObs({ 'An Obs': currentYear + 1 }),
      makeObs({ 'An Obs': currentYear - 2 }),
    ]
    const result = filterObservations(obs, makeSpeciesMap(), { ...emptyFilters, excludeIncompleteYear: true })
    expect(result).toHaveLength(1)
    expect(result[0]['An Obs']).toBe(currentYear - 2)
  })
})

describe('filterPhenologie', () => {
  it('retourne toute la phéno si aucun filtre actif', () => {
    const pheno = [makePheno({ 'Mois Obs': 3 }), makePheno({ 'Mois Obs': 6 })]
    const result = filterPhenologie(pheno, makeSpeciesMap(), emptyFilters)
    expect(result).toHaveLength(2)
  })

  it('filtre par selectedMois scalaire', () => {
    const pheno = [makePheno({ 'Mois Obs': 3 }), makePheno({ 'Mois Obs': 6 })]
    const result = filterPhenologie(pheno, makeSpeciesMap(), { ...emptyFilters, selectedMois: 3 })
    expect(result).toHaveLength(1)
    expect(result[0]['Mois Obs']).toBe(3)
  })

  it('filtre par selectedMois tableau', () => {
    const pheno = [makePheno({ 'Mois Obs': 3 }), makePheno({ 'Mois Obs': 6 }), makePheno({ 'Mois Obs': 9 })]
    const result = filterPhenologie(pheno, makeSpeciesMap(), { ...emptyFilters, selectedMois: [3, 9] })
    expect(result).toHaveLength(2)
  })

  it('exclut les phéno dont le CD REF est absent de speciesData', () => {
    const pheno = [makePheno({ 'CD REF (pheno!mois!insee)': 'unknown' })]
    const result = filterPhenologie(pheno, makeSpeciesMap(), emptyFilters)
    expect(result).toHaveLength(0)
  })

  it('applique les filtres taxonomiques via matchesSpeciesFilters', () => {
    const pheno = [makePheno()]
    const result = filterPhenologie(pheno, makeSpeciesMap(), { ...emptyFilters, selectedGroupe: 'Mammifères' })
    expect(result).toHaveLength(0)
  })
})

/**
 * Story 28-3.3 — AC10 : le pied du panneau de filtres et le bandeau de chiffres clés comptent
 * la MÊME chose. La preuve porte sur la PARITÉ des deux portes, pas sur une valeur en dur : ce
 * qui doit être impossible, c'est qu'elles divergent.
 */
describe('28-3.3 / AC10 — sommeNbObs & selectNbObsFiltres', () => {
  it('sommeNbObs additionne `Nb Obs` (et vaut 0 sur un jeu vide)', () => {
    expect(sommeNbObs([])).toBe(0)
    expect(sommeNbObs([makeObs({ 'Nb Obs': 5 }), makeObs({ 'Nb Obs': 7 })])).toBe(12)
  })

  it("selectNbObsFiltres === sommeNbObs(filterObservations(...)) — les deux portes, mêmes filtres", () => {
    const obs = [
      makeObs({ 'An Obs': 2018, 'Nb Obs': 3 }),
      makeObs({ 'An Obs': 2020, 'Nb Obs': 5 }),
      makeObs({ 'An Obs': 2022, 'Nb Obs': 11 }),
    ]
    const sp = makeSpeciesMap()
    /**
     * ⛔ **Chaque cas porte sa valeur ATTENDUE, calculée à la main.** La première version de ce
     * test comparait `selectNbObsFiltres(…)` à `sommeNbObs(filterObservations(…))`, c'est-à-dire
     * à son propre corps réécrit à l'identique : l'assertion était vraie PAR CONSTRUCTION, quel
     * que soit le comportement de `filterObservations`, et ne pouvait pas rougir. Elle prétendait
     * pourtant porter la garantie de non-divergence d'AC10. La parité des deux portes est
     * toujours vérifiée — mais contre un troisième témoin, seul capable de les départager si les
     * DEUX se trompaient ensemble.
     */
    const cas: Array<{ filters: FilterState; attendu: number; quoi: string }> = [
      { filters: emptyFilters, attendu: 19, quoi: 'aucun filtre : 3 + 5 + 11' },
      { filters: { ...emptyFilters, anneeDebut: 2019 }, attendu: 16, quoi: 'depuis 2019 : 5 + 11' },
      { filters: { ...emptyFilters, anneeFin: 2019 }, attendu: 3, quoi: "jusqu'à 2019 : 3 seul" },
      { filters: { ...emptyFilters, anneeDebut: 2019, anneeFin: 2021 }, attendu: 5, quoi: '2019-2021 : 5 seul' },
      { filters: { ...emptyFilters, anneeDebut: 2100 }, attendu: 0, quoi: 'aucun résultat' },
    ]
    for (const { filters, attendu, quoi } of cas) {
      expect(selectNbObsFiltres(obs, sp, filters), quoi).toBe(attendu)
      expect(sommeNbObs(filterObservations(obs, sp, filters)), `${quoi} (porte primitive)`).toBe(attendu)
    }
  })

  it("compte les OBSERVATIONS, jamais les LIGNES (deux lignes de 5 font 10, pas 2)", () => {
    // Le mode d'échec voisin : un pied qui afficherait `filtered.length` serait plausible,
    // stable, et faux — c'est la même famille que le `count` de combinaisons de la fiche (F8).
    const obs = [makeObs({ 'Nb Obs': 5 }), makeObs({ 'An Obs': 2021, 'Nb Obs': 5 })]
    expect(selectNbObsFiltres(obs, makeSpeciesMap(), emptyFilters)).toBe(10)
  })

  it('un retrait de filtre remonte le compte (le pied suit, il ne fige pas)', () => {
    const obs = [makeObs({ 'An Obs': 2018, 'Nb Obs': 3 }), makeObs({ 'An Obs': 2022, 'Nb Obs': 11 })]
    const sp = makeSpeciesMap()
    const filtre = selectNbObsFiltres(obs, sp, { ...emptyFilters, anneeDebut: 2020 })
    const sansFiltre = selectNbObsFiltres(obs, sp, emptyFilters)
    expect(filtre).toBe(11)
    expect(sansFiltre).toBe(14)
  })
})

// ─── Story backlog-sensibilite-7 : « Afficher : observées ici seulement » (D-R21) ─────────────

describe('selectedDiffusion = ici : le filtre vit dans filterObservations', () => {
  const ici: FilterState = { ...emptyFilters, selectedDate: null, selectedDiffusion: 'ici' }
  const toutes: FilterState = { ...emptyFilters, selectedDate: null, selectedDiffusion: null }
  const rows = () => [
    // 5 observations dont 2 signalées : 3 restent (valeur attendue écrite à la main).
    makeObs({ 'An Obs': 2020, 'Nb Obs': 5, 'Nb Obs Diluees': 3, 'Nb Obs Signalees': 2, 'Grain Dilue': 'maille10' }),
    // Toutes signalées : la ligne disparaît.
    makeObs({ 'An Obs': 2021, 'Nb Obs': 2, 'Nb Obs Diluees': 2, 'Nb Obs Signalees': 2, 'Grain Dilue': 'maille5' }),
    // Diluées mais contenues : faites ici, la ligne reste entière.
    makeObs({ 'An Obs': 2022, 'Nb Obs': 4, 'Nb Obs Diluees': 4, 'Nb Obs Signalees': 0, 'Grain Dilue': 'commune' }),
  ]

  it('chaque ligne perd ses signalées, une ligne à 0 disparaît', () => {
    const r = filterObservations(rows(), makeSpeciesMap(), ici)
    expect(r.map((o) => o['Nb Obs'])).toEqual([3, 4])
    expect(sommeNbObs(r)).toBe(7)
  })

  it('sans le filtre : rien ne change, les lignes du store sont rendues telles quelles', () => {
    const src = rows()
    const r = filterObservations(src, makeSpeciesMap(), toutes)
    expect(r).toHaveLength(3)
    expect(r[0]).toBe(src[0])
    expect(sommeNbObs(r)).toBe(11)
  })

  it('feed sans les champs (CSV, VM d’avant la couche) : le filtre ne retire rien', () => {
    const r = filterObservations([makeObs({ 'Nb Obs': 6 })], makeSpeciesMap(), ici)
    expect(sommeNbObs(r)).toBe(6)
  })

  it('les autres filtres s’appliquent d’abord, le filtre « Afficher » ensuite', () => {
    const r = filterObservations(rows(), makeSpeciesMap(), { ...ici, anneeDebut: 2021 })
    expect(r.map((o) => o['Nb Obs'])).toEqual([4])
  })
})
