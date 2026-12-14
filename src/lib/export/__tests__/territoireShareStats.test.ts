// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import type { SpeciesData, CommuneData } from '@/utils/dataJoiner'
import type { FilterState } from '@/types'
import {
  computeActiveSpeciesData,
  computeFicheStats,
  computeSignaStats,
  computeTerrainStats,
} from '../territoireShareStats'

/**
 * Test de caractérisation golden (story 14-2a, commit 1).
 *
 * Ce que ce golden prouve — et ce qu'il ne prouve PAS. Le fixture a été capturé depuis les
 * fonctions APRÈS extraction, pas depuis le composant d'origine : il fossilise donc le
 * comportement *courant*, et vaut comme filet **anti-drift** (toute évolution des commits
 * suivants — ShareContext, branchement du tronc, 14-2b/14-3 — le casse). La preuve de parité
 * verbatim vs `bda18d0e:ShareExportModal.tsx:152-179 / 368-398 / 401-437 / 440-501` repose sur
 * la relecture ligne à ligne + `ShareExportModal.test.tsx` inchangé et vert, pas sur ce fichier.
 *
 * Le golden est versionné et **jamais régénéré automatiquement** : s'il manque, le test échoue
 * bruyamment (revue 14-2a). Un `write-if-absent` rendait le filet auto-cicatrisant — supprimer
 * le fixture faisait passer la suite au vert en ayant cessé de tester quoi que ce soit.
 * Pour le régénérer volontairement : `UPDATE_GOLDEN=1 npx vitest run <ce fichier>`.
 *
 * Cas couverts : shareMode='full' ; 'filtered' avec selectedMois=[] ET [3,4] (les deux branches
 * temporelles) ; plage anneeDebut/anneeFin ; règle D3 (selectedAnnee ignoré quand plage active).
 * Les nbObs de la fixture sont **volontairement distincts** pour que les `sort()` des agrégateurs
 * soient discriminants (à valeurs égales, un comparateur inversé produisait un golden identique).
 */

const GOLDEN_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '__fixtures__', 'territoire-share-stats.golden.json')

const baseFilters: FilterState = {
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
}

function sp(partial: Partial<SpeciesData> & Pick<SpeciesData, 'cdRef' | 'nomValide' | 'group2'>): SpeciesData {
  return {
    nomComplet: partial.nomValide,
    nomVern: '',
    groupe: partial.group2,
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordre: 'Passeriformes',
    famille: 'Fam',
    statuts: [],
    observations: [],
    phenologie: [],
    ...partial,
  } as SpeciesData
}

// Fixture déterministe : 3 espèces / 2 groupes, obs sur 2020–2023, phéno mars/avril/juin.
// ⚠️ Les totaux d'observations sont distincts DEUX À DEUX (Parus 20 > Hirundo 12 > Rana 7) et les
// totaux par groupe aussi (Oiseaux 32 > Amphibiens 7) : à valeurs égales, un comparateur de tri
// inversé (`a.nbObs - b.nbObs`) produisait une sortie byte-identique au golden — le tri, qui est
// précisément le risque n°1 d'une extraction par copie, n'était pas couvert.
const speciesData: Map<string, SpeciesData> = new Map([
  ['100', sp({
    cdRef: '100', nomValide: 'Hirundo rustica', nomVern: 'Hirondelle rustique', group2: 'Oiseaux',
    observations: [
      { 'Insee (Synthese!Insee)': '80001', 'An Obs': 2020, 'Cd Ref': '100', 'Nb Obs': 5 },
      { 'Insee (Synthese!Insee)': '80001', 'An Obs': 2023, 'Cd Ref': '100', 'Nb Obs': 7 },
    ],
    phenologie: [
      { 'Insee (Pheno!Mois!Insee)': '80001', 'Mois Obs': 3, 'CD REF (pheno!mois!insee)': '100', 'Nb Donnees': 4 },
      { 'Insee (Pheno!Mois!Insee)': '80001', 'Mois Obs': 6, 'CD REF (pheno!mois!insee)': '100', 'Nb Donnees': 8 },
    ],
  })],
  ['200', sp({
    cdRef: '200', nomValide: 'Rana temporaria', nomVern: 'Grenouille rousse', group2: 'Amphibiens',
    observations: [
      { 'Insee (Synthese!Insee)': '80002', 'An Obs': 2021, 'Cd Ref': '200', 'Nb Obs': 3 },
      { 'Insee (Synthese!Insee)': '80002', 'An Obs': 2022, 'Cd Ref': '200', 'Nb Obs': 4 },
    ],
    phenologie: [
      { 'Insee (Pheno!Mois!Insee)': '80002', 'Mois Obs': 4, 'CD REF (pheno!mois!insee)': '200', 'Nb Donnees': 6 },
    ],
  })],
  ['300', sp({
    cdRef: '300', nomValide: 'Parus major', nomVern: 'Mésange charbonnière', group2: 'Oiseaux',
    observations: [
      { 'Insee (Synthese!Insee)': '80001', 'An Obs': 2022, 'Cd Ref': '300', 'Nb Obs': 20 },
    ],
    phenologie: [
      { 'Insee (Pheno!Mois!Insee)': '80001', 'Mois Obs': 6, 'CD REF (pheno!mois!insee)': '300', 'Nb Donnees': 10 },
    ],
  })],
])

const communeData: Map<string, CommuneData> = new Map([
  ['80001', {
    insee: '80001', nom: 'Amiens', observations: [], totalObs: 0, totalEsp: 0,
    phenologie: [
      { 'Insee (Pheno!Mois!Insee)': '80001', 'Mois Obs': 4, 'CD REF (pheno!mois!insee)': '100', 'Nb Donnees': 4 },
      { 'Insee (Pheno!Mois!Insee)': '80001', 'Mois Obs': 4, 'CD REF (pheno!mois!insee)': '300', 'Nb Donnees': 11 },
      { 'Insee (Pheno!Mois!Insee)': '80001', 'Mois Obs': 6, 'CD REF (pheno!mois!insee)': '100', 'Nb Donnees': 8 },
    ],
  }],
])

const PERIODE_MAX = 2023
const CURRENT_MONTH = 4 // figé pour déterminisme (avril)

// Sérialise une Map<string, SpeciesData> par ses cd_refs triés (identité stable golden).
function serializeSpeciesMap(m: ReturnType<typeof computeActiveSpeciesData>): string[] | null {
  if (!m) return m === null ? null : []
  return Array.from(m.keys()).sort()
}

// Plage d'années : exerce les gardes `anneeDebut`/`anneeFin` (mortes avec les seuls filtres mois).
const filtersPlage: FilterState = { ...baseFilters, anneeDebut: 2021, anneeFin: 2022 }
// Règle D3 : `selectedAnnee` DOIT être ignoré quand une plage est active. Sans ce cas, la règle
// commentée trois fois dans le module n'était exercée par aucun test — la supprimer restait vert.
const filtersD3: FilterState = { ...baseFilters, anneeDebut: 2021, anneeFin: 2022, selectedAnnee: 2020 }

function buildActual() {
  const asdFull = computeActiveSpeciesData(speciesData, baseFilters, 'full')
  const filtersMoisEmpty: FilterState = { ...baseFilters, selectedMois: [] }
  const asdMoisEmpty = computeActiveSpeciesData(speciesData, filtersMoisEmpty, 'filtered')
  const filtersMois34: FilterState = { ...baseFilters, selectedMois: [3, 4] }
  const asdMois34 = computeActiveSpeciesData(speciesData, filtersMois34, 'filtered')
  const asdPlage = computeActiveSpeciesData(speciesData, filtersPlage, 'filtered')
  const asdD3 = computeActiveSpeciesData(speciesData, filtersD3, 'filtered')

  return {
    activeSpeciesData: {
      full: serializeSpeciesMap(asdFull),
      filteredMoisEmpty: serializeSpeciesMap(asdMoisEmpty),
      filteredMois34: serializeSpeciesMap(asdMois34),
      filteredPlage: serializeSpeciesMap(asdPlage),
      filteredD3: serializeSpeciesMap(asdD3),
    },
    ficheStats: {
      full: computeFicheStats(asdFull, PERIODE_MAX, baseFilters),
      filteredMois34: computeFicheStats(asdMois34, PERIODE_MAX, filtersMois34),
      filteredPlage: computeFicheStats(asdPlage, PERIODE_MAX, filtersPlage),
      filteredD3: computeFicheStats(asdD3, PERIODE_MAX, filtersD3),
    },
    signaStats: {
      full: computeSignaStats(asdFull, baseFilters),
      filteredMois34: computeSignaStats(asdMois34, filtersMois34),
      filteredPlage: computeSignaStats(asdPlage, filtersPlage),
      filteredD3: computeSignaStats(asdD3, filtersD3),
    },
    terrainStats: {
      full: computeTerrainStats(communeData, asdFull, CURRENT_MONTH),
      filteredMois34: computeTerrainStats(communeData, asdMois34, CURRENT_MONTH),
    },
  }
}

describe('territoireShareStats — caractérisation golden (14-2a)', () => {
  it('les 4 agrégateurs produisent la sortie golden fossilisée', () => {
    const actual = buildActual()

    // Régénération EXPLICITE uniquement (jamais implicite) : le drift doit être un acte volontaire,
    // visible dans le diff du fixture à la revue.
    if (process.env.UPDATE_GOLDEN) {
      writeFileSync(GOLDEN_PATH, JSON.stringify(actual, null, 2) + '\n', 'utf-8')
    }

    // Pas de write-if-absent : un filet qui se régénère depuis le code qu'il surveille ne
    // protège plus. Fixture manquante (rebase, git clean, .gitignore trop large) ⇒ échec net.
    expect(
      existsSync(GOLDEN_PATH),
      `Fixture golden absente : ${GOLDEN_PATH}\n` +
        'Elle est versionnée — la restaurer (git checkout) plutôt que de la laisser se recréer. ' +
        'Régénération volontaire après un changement de comportement ASSUMÉ : UPDATE_GOLDEN=1 npx vitest run.'
    ).toBe(true)

    const golden = JSON.parse(readFileSync(GOLDEN_PATH, 'utf-8'))
    expect(actual).toEqual(golden)
  })

  it('selectedMois=[] laisse passer toutes les espèces (pheno non contraint)', () => {
    const asd = computeActiveSpeciesData(speciesData, { ...baseFilters, selectedMois: [] }, 'filtered')
    expect(Array.from(asd!.keys()).sort()).toEqual(['100', '200', '300'])
  })

  it('selectedMois=[3,4] ne garde que les espèces avec pheno en mars ou avril', () => {
    const asd = computeActiveSpeciesData(speciesData, { ...baseFilters, selectedMois: [3, 4] }, 'filtered')
    // 100 (mars), 200 (avril) — 300 (juin seul) exclu
    expect(Array.from(asd!.keys()).sort()).toEqual(['100', '200'])
  })

  it('le tri de ficheStats.top5 est décroissant (fixture à valeurs distinctes)', () => {
    const asd = computeActiveSpeciesData(speciesData, baseFilters, 'full')
    const { top5, groupeDominant, nbObs } = computeFicheStats(asd, PERIODE_MAX, baseFilters)
    expect(top5.map((e) => e.nomValide)).toEqual(['Parus major', 'Hirundo rustica', 'Rana temporaria'])
    expect(top5.map((e) => e.nbObs)).toEqual([20, 12, 7])
    expect(groupeDominant).toBe('Oiseaux') // 32 vs 7
    expect(nbObs).toBe(39)
  })

  it('le tri de signaStats.topGroupes est décroissant', () => {
    const asd = computeActiveSpeciesData(speciesData, baseFilters, 'full')
    const { topGroupes } = computeSignaStats(asd, baseFilters)
    expect(topGroupes.map((g) => [g.groupe, g.nbObs])).toEqual([['Oiseaux', 32], ['Amphibiens', 7]])
  })

  it('plage anneeDebut/anneeFin : les obs hors plage sont exclues du comptage', () => {
    const asd = computeActiveSpeciesData(speciesData, filtersPlage, 'filtered')
    // Hirundo (2020+2023) n'a aucune obs dans 2021–2022 → exclue de activeSpeciesData
    expect(Array.from(asd!.keys()).sort()).toEqual(['200', '300'])
    // Rana 2021(3)+2022(4) = 7 ; Parus 2022(20) = 20
    expect(computeFicheStats(asd, PERIODE_MAX, filtersPlage).nbObs).toBe(27)
  })

  it('règle D3 : selectedAnnee est ignoré quand une plage anneeDebut/anneeFin est active', () => {
    // selectedAnnee=2020 est hors plage : s'il était appliqué, tout tomberait à 0.
    const asdD3 = computeActiveSpeciesData(speciesData, filtersD3, 'filtered')
    const asdPlage = computeActiveSpeciesData(speciesData, filtersPlage, 'filtered')
    expect(Array.from(asdD3!.keys()).sort()).toEqual(Array.from(asdPlage!.keys()).sort())
    expect(computeFicheStats(asdD3, PERIODE_MAX, filtersD3).nbObs).toBe(27)
    expect(computeSignaStats(asdD3, filtersD3).topGroupes).toEqual(
      computeSignaStats(asdPlage, filtersPlage).topGroupes
    )
  })
})
