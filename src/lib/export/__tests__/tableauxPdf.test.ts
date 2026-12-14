// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-2` (AC5, D2-4) : le tableau du PDF est calculé avec les filtres sous
 * lesquels les graphiques ont été capturés. Avant, `ShareExportModal` appelait l'extracteur SANS
 * filtres : un tableau non filtré sous un graphique filtré.
 */
import { describe, it, expect } from 'vitest'
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState } from '@/types'
import { construireTableauxPdf } from '../tableauxPdf'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { CATALOGUE_CAPTURE, COMMUNE_CAPTURE, FILTRES_CAPTURE } from '@/lib/charts/construire/__tests__/fixtureCapture'

function filtres(overrides: Partial<FilterState> = {}): FilterState {
  return {
    selectedGroupe: null, selectedGroup2: null, selectedMois: null, selectedRegne: null,
    selectedPhylum: null, selectedClasse: null, selectedOrdre: null, selectedFamille: null,
    selectedAnnee: null, selectedRedListCategory: null, selectedStatutReglementaire: null,
    selectedLrPortee: null, selectedLrRegion: null, selectedTriEspeces: null,
    selectedObservationEspeces: null, selectedRaccourcisEspeces: null, selectedEspece: null,
    selectedDate: null, anneeDebut: null, anneeFin: null, excludeIncompleteYear: false,
    activeFilters: [],
    ...overrides,
  }
}

function espece(cdRef: string, groupe: string): SpeciesData {
  return {
    cdRef, nomValide: `Espece ${cdRef}`, nomComplet: `Espece ${cdRef}`, nomVern: `Vern ${cdRef}`,
    groupe, group2: groupe, regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
    ordre: 'Ordre', famille: 'Famille', statuts: [], observations: [],
  }
}

const obs = (cdRef: string, nb: number) => ({ 'Insee (Synthese!Insee)': '80001', 'Cd Ref': cdRef, 'Nb Obs': nb, 'An Obs': 2022 })

const COMMUNE = {
  insee: '80001', nom: 'Test', phenologie: [], totalObs: 15, totalEsp: 2,
  observations: [obs('SP1', 10), obs('SP2', 5)],
} as unknown as CommuneData
const ESPECES = new Map([['SP1', espece('SP1', 'Oiseaux')], ['SP2', espece('SP2', 'Mammifères')]])

describe('construireTableauxPdf (AC5)', () => {
  it('un filtre de groupe réduit les lignes du tableau groupes', () => {
    const sans = construireTableauxPdf({ commune: COMMUNE, speciesData: ESPECES, statsOrder: ['groupes'], filters: filtres() })
    expect(sans.groupes.rows).toHaveLength(2)

    const avec = construireTableauxPdf({
      commune: COMMUNE, speciesData: ESPECES, statsOrder: ['groupes'],
      filters: filtres({ selectedGroupe: 'Oiseaux' }),
    })
    expect(avec.groupes.rows).toHaveLength(1)
    expect(avec.groupes.rows[0][0]).toBe('Oiseaux')
  })

  it('seules les stats `viz+table` avec extracteur reçoivent un tableau', () => {
    const r = construireTableauxPdf({
      commune: COMMUNE, speciesData: ESPECES, statsOrder: ['groupes', 'cartePointages', 'inconnue'],
      filters: filtres(),
    })
    expect(Object.keys(r)).toEqual(['groupes'])
  })
})

describe('ShareExportModal câble les filtres (AC5)', () => {
  it('le modal construit ses tableaux par construireTableauxPdf, filtres compris', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/components/export/ShareExportModal.tsx', 'utf8')
    expect(src).toMatch(/construireTableauxPdf\(\{[^}]*\bfilters\b[^}]*\}\)/)
    expect(src).not.toMatch(/dataExtractor\(\s*commune\s*,\s*speciesData\s*\)/)
  })
})

/**
 * Story `backlog-vue-tableau-4` (AC4) : les cinq stats `viz+table` portées par la story ont, au PDF,
 * EXACTEMENT la Vue tableau, à filtres égaux (C9 : table = CSV = PDF). Fixture : la capture
 * « Chordés » (Liste rouge CR + groupe Chordés).
 */
describe('construireTableauxPdf : PDF = Vue tableau (backlog-vue-tableau-4, AC4)', () => {
  const CLES = ['groupes', 'pieGroupes', 'scatterRichesse', 'networkGalaxie', 'swarmplotEspeces']

  it('les cinq stats sont `viz+table` et projetées', () => {
    for (const k of CLES) {
      const s = STATS_REGISTRY.find((x) => x.key === k)!
      expect(s.exportProfile?.pdfLayout, k).toBe('viz+table')
      expect(s.table.mode, k).toBe('projetee')
    }
  })

  it('chaque tableau PDF est la Vue tableau de la stat, sous les mêmes filtres', () => {
    const pdf = construireTableauxPdf({ commune: COMMUNE_CAPTURE, speciesData: CATALOGUE_CAPTURE, statsOrder: CLES, filters: FILTRES_CAPTURE })
    expect(Object.keys(pdf)).toEqual(CLES)
    for (const k of CLES) {
      const vueTableau = STATS_REGISTRY.find((x) => x.key === k)!.dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
      expect(pdf[k], k).toEqual(vueTableau)
      expect(pdf[k].rows.length, k).toBeGreaterThan(0)
    }
  })

  it('le tableau PDF de groupes suit le drill : les sous-groupes de Chordés, jamais « Chordés » seul', () => {
    const pdf = construireTableauxPdf({ commune: COMMUNE_CAPTURE, speciesData: CATALOGUE_CAPTURE, statsOrder: ['groupes'], filters: FILTRES_CAPTURE })
    expect(pdf.groupes.headers.slice(0, 2)).toEqual(['Groupe', 'Sous-groupe'])
    expect(pdf.groupes.rows.map((r) => r[1])).toEqual(['Oiseaux', 'Poissons', 'Mammifères', 'Amphibiens'])
  })
})

/**
 * Story `backlog-vue-tableau-7` (AC4) : les trois stats de conservation remises au PDF avec leur
 * tableau ignoraient tous les filtres (relevé 0, É2 : 15 types et 2 195 espèces, 4 200 espèces,
 * 28 lignes). Leur tableau PDF est désormais leur Vue tableau, sous les mêmes filtres.
 */
describe('construireTableauxPdf : PDF = Vue tableau (backlog-vue-tableau-7, AC4)', () => {
  const CLES = ['statutsReglementaires', 'chordStatuts', 'radarComparaison']

  it('les trois stats sont `viz+table` et projetées', () => {
    for (const k of CLES) {
      const s = STATS_REGISTRY.find((x) => x.key === k)!
      expect(s.exportProfile?.pdfLayout, k).toBe('viz+table')
      expect(s.table.mode, k).toBe('projetee')
    }
  })

  it('chaque tableau PDF est la Vue tableau de la stat, et suit les filtres', () => {
    const pdf = construireTableauxPdf({ commune: COMMUNE_CAPTURE, speciesData: CATALOGUE_CAPTURE, statsOrder: CLES, filters: FILTRES_CAPTURE })
    const sansFiltre = construireTableauxPdf({ commune: COMMUNE_CAPTURE, speciesData: CATALOGUE_CAPTURE, statsOrder: CLES, filters: filtres() })
    expect(Object.keys(pdf)).toEqual(CLES)
    for (const k of CLES) {
      const vueTableau = STATS_REGISTRY.find((x) => x.key === k)!.dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
      expect(pdf[k], k).toEqual(vueTableau)
      expect(pdf[k].rows.length, k).toBeGreaterThan(0)
      expect(pdf[k], `${k} : le filtre change le tableau`).not.toEqual(sansFiltre[k])
    }
  })
})
