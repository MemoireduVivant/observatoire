// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import type { CommuneData, SpeciesData } from '../../utils/dataJoiner'
import type { FilterState } from '../../types'
import {
  extractListeEspeces,
  // Story 7-18 AC4 — extracteurs prioritaires v0.1.0
  extractListePatrimoniale,
} from '../statDataExtractors'
import type { ListeRouge, Statut } from '../../types'
import { STATS_REGISTRY } from '../statsRegistry'
import { DEFINITION_PATRIMONIALE_DEFAUT, estPatrimoniale, type DefinitionPatrimoniale } from '@/lib/patrimoniale'
import { hasProtectionStatut } from '@/lib/statutProtection'

/**
 * Story `backlog-patrimoniale-definition-instance` : le verdict `patrimoniale` est tranché par
 * `joinSpeciesData`. Les fixtures fabriquées à la main le reçoivent ici, par la même règle, avec
 * la définition par défaut de l'instance (ou celle que le test passe).
 */
function verdicts<T extends { listeRouge?: { 'Code Statut': string }; statuts: Statut[] }>(
  map: Map<string, T>,
  def: DefinitionPatrimoniale = DEFINITION_PATRIMONIALE_DEFAUT
): Map<string, T & { patrimoniale: boolean }> {
  return new Map(
    [...map].map(([k, sp]) => [
      k,
      { ...sp, patrimoniale: estPatrimoniale({ lrCode: sp.listeRouge?.['Code Statut'], protegee: hasProtectionStatut(sp.statuts) }, def) },
    ])
  )
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeFilters(overrides: Partial<FilterState> = {}): FilterState {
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

function makeSpecies(cdRef: string, groupe: string, overrides: Partial<SpeciesData> = {}): SpeciesData {
  return {
    cdRef,
    nomValide: `Espece ${cdRef}`,
    nomComplet: `Espece ${cdRef} Author`,
    nomVern: `Vernaculaire ${cdRef}`,
    groupe,
    group2: groupe,
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordre: 'Passeriformes',
    famille: 'Famille',
    statuts: [],
    observations: [],
    ...overrides,
  }
}

function makeCommune(observations: CommuneData['observations']): CommuneData {
  return {
    insee: '80001',
    nom: 'TestCommune',
    observations,
    phenologie: [],
    totalObs: observations.reduce((s, o) => s + o['Nb Obs'], 0),
    totalEsp: new Set(observations.map(o => o['Cd Ref'])).size,
  }
}

function makeObs(cdRef: string, nbObs: number, year = 2022, mois?: number) {
  return {
    'Insee (Synthese!Insee)': '80001',
    'Cd Ref': cdRef,
    'Nb Obs': nbObs,
    'An Obs': year,
    ...(mois != null ? { 'Mois Obs': mois } : {}),
  }
}

// ─── extractListeEspeces ────────────────────────────────────────────────────

describe('extractListeEspeces', () => {
  it('sans filtres — retourne toutes les espèces', () => {
    const commune = makeCommune([
      makeObs('SP1', 10, 2022),
      makeObs('SP2', 5, 2022),
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
      ['SP2', makeSpecies('SP2', 'Mammifères')],
    ])

    const result = extractListeEspeces(commune, speciesData)
    expect(result.rows).toHaveLength(2)
  })

  it('avec filtre selectedGroupe — ne retourne que les espèces du groupe', () => {
    const commune = makeCommune([
      makeObs('SP1', 10, 2022),
      makeObs('SP2', 5, 2022),
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
      ['SP2', makeSpecies('SP2', 'Mammifères')],
    ])
    const filters = makeFilters({ selectedGroupe: 'Oiseaux' })

    const result = extractListeEspeces(commune, speciesData, filters)
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0][0]).toBe('Espece SP1 Author')
  })

  it('avec filtre anneeDebut — exclut les observations antérieures', () => {
    const commune = makeCommune([
      makeObs('SP1', 10, 2020),
      makeObs('SP1', 3, 2022),
      makeObs('SP2', 5, 2019),
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
      ['SP2', makeSpecies('SP2', 'Oiseaux')],
    ])
    const filters = makeFilters({ anneeDebut: 2021 })

    const result = extractListeEspeces(commune, speciesData, filters)
    // SP1 a une obs en 2022 (valide), SP2 n'en a qu'en 2019 (exclu)
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0][0]).toBe('Espece SP1 Author')
    // Seules les obs ≥ 2021 comptent : nbObs = 3
    expect(result.rows[0][4]).toBe(3)
  })

  it('avec filtres vides (null) — retourne toutes les espèces', () => {
    const commune = makeCommune([
      makeObs('SP1', 10, 2022),
      makeObs('SP2', 5, 2022),
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
      ['SP2', makeSpecies('SP2', 'Mammifères')],
    ])
    const filters = makeFilters()

    const result = extractListeEspeces(commune, speciesData, filters)
    expect(result.rows).toHaveLength(2)
  })

  it('headers corrects : celles d’avant, puis « Nom français » en dernier (backlog-noms-fr-4, D-N12)', () => {
    const result = extractListeEspeces(makeCommune([]), new Map())
    expect(result.headers).toEqual([
      'Nom scientifique', 'Nom vernaculaire', 'Groupe', 'Famille', 'Nb observations', 'grain_diffusion', 'Nom français',
    ])
  })

  it('Nom français (backlog-noms-fr-4) : « Citron » en dernier, la liste TaxRef brute reste en « Nom vernaculaire »', () => {
    const commune = makeCommune([makeObs('54383', 7), makeObs('999999', 2)])
    const speciesData = new Map<string, SpeciesData>([
      ['54383', makeSpecies('54383', 'Insectes', {
        nomValide: 'Gonepteryx rhamni', nomComplet: 'Gonepteryx rhamni (Linnaeus, 1758)',
        nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', famille: 'Pieridae',
      })],
      ['999999', makeSpecies('999999', 'Insectes', { nomValide: 'Xus yus', nomComplet: 'Xus yus Auteur', nomVern: '' })],
    ])
    const r = extractListeEspeces(commune, speciesData)
    expect(r.rows[0]).toEqual([
      'Gonepteryx rhamni (Linnaeus, 1758)', 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', 'Insectes', 'Pieridae', 7, 'precis', 'Citron',
    ])
    // Espèce sans nom : la colonne française est vide, jamais le latin une seconde fois (D-N1).
    expect(r.rows[1]).toEqual(['Xus yus Auteur', '', 'Insectes', 'Famille', 2, 'precis', ''])
  })

  // Story backlog-sensibilite-7 (AC8, critère négatif 2) : la colonne n'est jamais vide.
  it('grain_diffusion : precis, le grain cité, ou mixte, calculé sur les lignes filtrées', () => {
    const o = (cd: string, nb: number, dil: number, grain: string | null) =>
      ({ ...makeObs(cd, nb, 2022), 'Nb Obs Diluees': dil, 'Nb Obs Signalees': dil, 'Grain Dilue': grain })
    const commune = makeCommune([o('A', 3, 0, null), o('B', 2, 2, 'maille10'), o('C', 4, 1, 'commune')])
    const speciesData = new Map<string, SpeciesData>(['A', 'B', 'C'].map((c) => [c, makeSpecies(c, 'Oiseaux')]))
    const r = extractListeEspeces(commune, speciesData)
    const parNom = new Map(r.rows.map((row) => [String(row[0]), row[5]]))
    expect([...parNom.values()].every((v) => v !== '' && v !== undefined)).toBe(true)
    expect(r.rows.map((row) => row[5]).sort()).toEqual(['maille10', 'mixte', 'precis'])
  })
})

// ─── Top espèces (story backlog-vue-tableau-4 : projetée, `buildTopEspecesData`) ─────────────
//
// Les cas de l'ancien `extractTopEspeces` réécrits sur l'extracteur du registre (AC6). Écarts
// relus : ordre des colonnes (le nom vernaculaire de l'axe d'abord), « Sous-groupe » (la couleur
// des barres, `group2 || groupe`), mesure nommée par son unité, table vide sans observation.

const extracteurDe = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!.dataExtractor!

describe('Top espèces (extracteur du registre)', () => {
  const extraire = extracteurDe('topEspeces')

  it('sans filtres — retourne le top 15 complet', () => {
    const obs = Array.from({ length: 20 }, (_, i) => ({ ...makeObs(`SP${i}`, i + 1, 2022), 'Cd Ref Sp': `SP${i}` }))
    const commune = makeCommune(obs)
    const speciesData = new Map<string, SpeciesData>(
      obs.map((o) => [o['Cd Ref'], makeSpecies(o['Cd Ref'], 'Oiseaux')])
    )

    const result = extraire(commune, speciesData)
    expect(result.rows).toHaveLength(15)
    // #1 en tête, comme le graphique (colonne lue par son en-tête : « Nom français » s'est inséré, C4).
    expect(result.rows[0][result.headers.indexOf("Nb d'observations")]).toBe(20)
  })

  it('avec filtre selectedGroupe — ne retourne que les espèces du groupe', () => {
    const commune = makeCommune([
      { ...makeObs('BIRD1', 100, 2022), 'Cd Ref Sp': 'BIRD1' },
      { ...makeObs('MAMM1', 50, 2022), 'Cd Ref Sp': 'MAMM1' },
      { ...makeObs('BIRD2', 30, 2022), 'Cd Ref Sp': 'BIRD2' },
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['BIRD1', makeSpecies('BIRD1', 'Oiseaux')],
      ['MAMM1', makeSpecies('MAMM1', 'Mammifères')],
      ['BIRD2', makeSpecies('BIRD2', 'Oiseaux')],
    ])
    const filters = makeFilters({ selectedGroupe: 'Oiseaux' })

    const result = extraire(commune, speciesData, filters)
    expect(result.rows).toHaveLength(2)
    const groups = result.rows.map(r => r[result.headers.indexOf('Sous-groupe')])
    expect(groups.every(g => g === 'Oiseaux')).toBe(true)
  })

  it('headers corrects, table vide sans observation', () => {
    const commune = makeCommune([{ ...makeObs('SP1', 3, 2022), 'Cd Ref Sp': 'SP1' }])
    const result = extraire(commune, new Map([['SP1', makeSpecies('SP1', 'Oiseaux')]]))
    // backlog-noms-fr-4 (C4) : le nom français de l'espèce suit ses deux autres noms.
    expect(result.headers).toEqual([
      'Nom vernaculaire', 'Nom scientifique', 'Nom français', 'Sous-groupe', "Nb d'observations", 'grain_diffusion',
    ])
    expect(extraire(makeCommune([]), new Map())).toEqual({ headers: [], rows: [] })
  })
})

// ─── Groupes taxonomiques (story backlog-vue-tableau-4 : projetée, `construireGroupes`) ────────

describe('Groupes taxonomiques (extracteur du registre)', () => {
  it('avec filtre anneeDebut — comptage uniquement sur les obs de la plage', () => {
    const commune = makeCommune([
      { ...makeObs('SP1', 10, 2018), 'Cd Ref Sp': 'SP1' },
      { ...makeObs('SP1', 5, 2022), 'Cd Ref Sp': 'SP1' },
      { ...makeObs('SP2', 4, 2022), 'Cd Ref Sp': 'SP2' },
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
      ['SP2', makeSpecies('SP2', 'Mammifères')],
    ])
    const filters = makeFilters({ anneeDebut: 2020 })

    const result = extracteurDe('groupes')(commune, speciesData, filters)
    expect(result.headers).toEqual(['Groupe', "Nb d'observations", "Nb d'espèces"])
    expect(result.rows).toEqual([['Oiseaux', 5, 1], ['Mammifères', 4, 1]]) // seulement 2022
  })
})

// ─── Observations par année (story backlog-vue-tableau-5 : extracteur du registre) ─────

describe('observationsAnnuelles', () => {
  it('avec filtre anneeDebut — exclut les années antérieures', () => {
    const commune = makeCommune([
      makeObs('SP1', 10, 2019),
      makeObs('SP1', 8, 2021),
      makeObs('SP1', 6, 2023),
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
    ])
    const filters = makeFilters({ anneeDebut: 2021 })

    const result = extracteurDe('observationsAnnuelles')(commune, speciesData, filters)
    // Un segment par (année × groupe) dessiné, la colonne du niveau affiché.
    expect(result.headers).toEqual(['Année', 'Groupe', "Nb d'observations"])
    expect(result.rows).toEqual([[2021, 'Oiseaux', 8], [2023, 'Oiseaux', 6]])
  })
})

// ─── Évolution des groupes (story backlog-vue-tableau-5 : extracteur du registre) ──────

describe('evolutionGroupes', () => {
  it('avec filtre selectedGroupe — le niveau en dessous, le groupe en colonne ancêtre seulement', () => {
    const commune = makeCommune([
      makeObs('SP1', 10, 2022),
      makeObs('SP2', 5, 2022),
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
      ['SP2', makeSpecies('SP2', 'Mammifères')],
    ])
    const filters = makeFilters({ selectedGroupe: 'Oiseaux' })

    const result = extracteurDe('evolutionGroupes')(commune, speciesData, filters)
    expect(result.headers).toEqual(['Groupe', 'Année', 'Sous-groupe', "Nb d'observations"])
    expect(result.rows).toEqual([['Oiseaux', 2022, 'Oiseaux', 10]])
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// Story 7-18 AC4 — extracteurs prioritaires v0.1.0 (tests minimaux)
// Pattern : une donnée représentative + vérification shape + 1-2 valeurs clés.
// ═══════════════════════════════════════════════════════════════════════════

// Helpers partagés pour les nouveaux tests

function makeLR(code: string, label: string): ListeRouge {
  return {
    'CD NOM (lists!rouges)': '0',
    'Code Statut': code,
    'Label Statut': label,
    'Lb Adm Tr': 'France',
    'Lb Type Statut': 'LR France',
  }
}

// Mapping code réglementaire → regroupement `v_bdc_status` (story 20-5).
function regroupementFor(type: string): string {
  if (type === 'PN' || type === 'PR') return 'Protection'
  if (type === 'DH' || type === 'DO') return 'Directives européennes'
  if (type.startsWith('LR')) return 'Liste rouge'
  if (type === 'ZDET') return 'ZNIEFF'
  return ''
}

function makeStatut(type: string, label: string): Statut {
  return {
    'CD NOM (statuts)': '0',
    'CD TYPE STATUT (statuts)': type,
    'CODE STATUT (statuts)': 'PN',
    'LABEL STATUT (statuts)': label,
    'LB TYPE STATUT (statuts)': label,
    'REGROUPEMENT TYPE (statuts)': regroupementFor(type),
  }
}

// ─── Phénologie mensuelle (story backlog-vue-tableau-5 : extracteur du registre) ───────
// La courbe lit les observations filtrées, plus `commune.phenologie` (non filtrée).

describe('phenologie', () => {
  const speciesData = new Map<string, SpeciesData>([['SP1', makeSpecies('SP1', 'Oiseaux')]])

  it('agrège par mois (12 lignes toujours, ordre Janvier→Décembre, numéro puis nom)', () => {
    const commune = makeCommune([makeObs('SP1', 10, 2022, 1), makeObs('SP1', 5, 2022, 6), makeObs('SP1', 2, 2022, 12)])
    const result = extracteurDe('phenologie')(commune, speciesData, makeFilters())
    expect(result.headers).toEqual(['N° du mois', 'Mois', "Nb d'observations"])
    expect(result.rows).toHaveLength(12)
    expect(result.rows[0]).toEqual([1, 'Janvier', 10])
    expect(result.rows[5]).toEqual([6, 'Juin', 5])
    expect(result.rows[11]).toEqual([12, 'Décembre', 2])
  })

  it('ignore les mois hors plage 1-12', () => {
    const commune = makeCommune([makeObs('SP1', 99, 2022, 0), makeObs('SP1', 99, 2022, 13), makeObs('SP1', 3, 2022, 5)])
    const result = extracteurDe('phenologie')(commune, speciesData, makeFilters())
    expect(result.rows[4]).toEqual([5, 'Mai', 3])
    expect(result.rows.reduce((s, r) => s + Number(r[2]), 0)).toBe(3)
  })
})

// ─── Statuts listes rouges : constructeur partagé (story backlog-vue-tableau-7) ──
// Les cas « de NE à EX » et « NT fondu » sont réécrits sur la table projetée, filtres compris :
// `src/lib/charts/construire/__tests__/listesRouges.test.ts`.

// ─── Statuts réglementaires : constructeur partagé (story backlog-vue-tableau-7) ──
// Réécrit sur la table projetée, filtres compris et au libellé que le treemap affiche (`LABEL
// STATUT`, plus le type) : `src/lib/charts/construire/__tests__/statutsConservation.test.ts`.

// ─── Rose phénologique (story backlog-vue-tableau-5 : extracteur du registre) ──────────

describe('radialBarPheno', () => {
  it('retourne 12 mois (rose phénologique) avec totaux depuis observations', () => {
    const commune = makeCommune([
      makeObs('SP1', 5, 2023, 3),
      makeObs('SP1', 7, 2023, 3),
      makeObs('SP2', 2, 2023, 8),
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
      ['SP2', makeSpecies('SP2', 'Oiseaux')],
    ])
    const result = extracteurDe('radialBarPheno')(commune, speciesData, makeFilters())
    // Le cadran porte « Mar » : la table écrit le mois en toutes lettres (C5).
    expect(result.headers).toEqual(['N° du mois', 'Mois', "Nb d'observations"])
    expect(result.rows).toHaveLength(12)
    // Mars (index 2) = 5 + 7 = 12
    expect(result.rows[2]).toEqual([3, 'Mars', 12])
    // Août (index 7) = 2
    expect(result.rows[7]).toEqual([8, 'Août', 2])
    // Mois sans obs = 0
    expect(result.rows[0]).toEqual([1, 'Janvier', 0])
  })
})

// ─── Classement des familles (story backlog-vue-tableau-5 : extracteur du registre) ───

describe('bumpFamilles', () => {
  it('retourne [Année, Famille, Rang, Nb d’observations] trié par année puis rang', () => {
    // Trois années : sous ce seuil le graphique ne dessine rien, et la table non plus.
    const commune = makeCommune([
      makeObs('SP1', 100, 2022),
      makeObs('SP2', 50, 2022),
      makeObs('SP1', 80, 2023),
      makeObs('SP2', 90, 2023),
      makeObs('SP1', 70, 2024),
      makeObs('SP2', 60, 2024),
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux', { famille: 'Turdidae' })],
      ['SP2', makeSpecies('SP2', 'Oiseaux', { famille: 'Muscicapidae' })],
    ])
    const result = extracteurDe('bumpFamilles')(commune, speciesData, makeFilters())
    // backlog-noms-fr-4 (C4, AC3) : « Nom français » suit la famille.
    expect(result.headers).toEqual(['Année', 'Famille', 'Nom français', 'Rang', "Nb d'observations"])
    expect(result.rows.slice(0, 2)).toEqual([[2022, 'Turdidae', 'Turdidés', 1, 100], [2022, 'Muscicapidae', 'Muscicapidés', 2, 50]])
    // 2022 → Turdidae rang 1 (100 > 50)
    const row2022Turdidae = result.rows.find(r => r[0] === 2022 && r[1] === 'Turdidae')
    expect(row2022Turdidae?.[3]).toBe(1)
    // 2023 → Muscicapidae rang 1 (90 > 80)
    const row2023Muscicapidae = result.rows.find(r => r[0] === 2023 && r[1] === 'Muscicapidae')
    expect(row2023Muscicapidae?.[3]).toBe(1)
  })
})

// ─── Saisonnalité par groupe (story backlog-vue-tableau-5 : extracteur du registre) ───
// La Heatmap lit les observations filtrées, plus `commune.phenologie` (non filtrée).

describe('heatmapGroupe', () => {
  it('matrice groupe × mois — filtre les cases à 0', () => {
    const commune = makeCommune([
      makeObs('SP1', 10, 2022, 4), // Oiseaux avril
      makeObs('SP2', 5, 2022, 6), // Mammifères juin
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
      ['SP2', makeSpecies('SP2', 'Mammifères')],
    ])
    const result = extracteurDe('heatmapGroupe')(commune, speciesData, makeFilters())
    expect(result.headers).toEqual(['Groupe', 'N° du mois', 'Mois', "Nb d'observations"])
    expect(result.rows).toContainEqual(['Oiseaux', 4, 'Avril', 10])
    expect(result.rows).toContainEqual(['Mammifères', 6, 'Juin', 5])
    // Aucune ligne avec nb = 0
    expect(result.rows.every(r => (r[3] as number) > 0)).toBe(true)
  })
})

// ─── extractSunburstTaxo : retiré (story backlog-vue-tableau-6) ────────────
// Le Sunburst se tabule par le projecteur depuis son constructeur : voir
// `src/lib/charts/construire/__tests__/sunburstTaxo.test.ts`.

// ─── Richesse par année (story backlog-vue-tableau-5 : extracteur du registre) ─────────

describe('richesseAnnuelle', () => {
  it('compte les espèces distinctes par année/groupe', () => {
    const commune = makeCommune([
      makeObs('SP1', 10, 2022),
      makeObs('SP1', 5, 2022),   // doublon cd_ref → 1 seule espèce
      makeObs('SP2', 3, 2022),
      makeObs('SP1', 2, 2023),
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
      ['SP2', makeSpecies('SP2', 'Oiseaux')],
    ])
    const result = extracteurDe('richesseAnnuelle')(commune, speciesData, makeFilters())
    expect(result.headers).toEqual(['Année', 'Groupe', "Nb d'espèces"])
    // 2022 → Oiseaux : 2 espèces (SP1, SP2)
    expect(result.rows.find(r => r[0] === 2022 && r[1] === 'Oiseaux')?.[2]).toBe(2)
    // 2023 → Oiseaux : 1 espèce (SP1)
    expect(result.rows.find(r => r[0] === 2023 && r[1] === 'Oiseaux')?.[2]).toBe(1)
  })
})

// ─── Rythme de découverte (story backlog-vue-tableau-5 : extracteur du registre) ───────

describe('decouvertesAnnuelles', () => {
  it('compte les premières observations par année', () => {
    const commune = makeCommune([
      makeObs('SP1', 10, 2020),
      makeObs('SP1', 5, 2022),   // pas une première observation
      makeObs('SP2', 3, 2021),
      makeObs('SP3', 1, 2021),
      makeObs('SP4', 7, 2023),
    ])
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux')],
      ['SP2', makeSpecies('SP2', 'Oiseaux')],
      ['SP3', makeSpecies('SP3', 'Oiseaux')],
      ['SP4', makeSpecies('SP4', 'Oiseaux')],
    ])
    const result = extracteurDe('decouvertesAnnuelles')(commune, speciesData, makeFilters())
    expect(result.headers).toEqual(['Année', 'Nb de nouvelles espèces'])
    // 2020 → 1 (SP1), 2021 → 2 (SP2 + SP3), 2023 → 1 (SP4)
    expect(result.rows).toEqual([[2020, 1], [2021, 2], [2023, 1]])
  })
})

// ─── extractListePatrimoniale ───────────────────────────────────────────────

describe('extractListePatrimoniale', () => {
  it('inclut uniquement les espèces patrimoniales (LR menacée OU protégée)', () => {
    const speciesData = new Map<string, SpeciesData>([
      // Menacée (VU) — incluse
      ['SP1', makeSpecies('SP1', 'Oiseaux', { listeRouge: makeLR('VU', 'Vulnérable') })],
      // Protégée (PN, non LR) — incluse
      ['SP2', makeSpecies('SP2', 'Oiseaux', {
        statuts: [makeStatut('PN', 'Protection nationale')],
      })],
      // LC non menacée, non protégée — EXCLUE
      ['SP3', makeSpecies('SP3', 'Oiseaux', { listeRouge: makeLR('LC', 'Préoccupation mineure') })],
    ])
    const commune = makeCommune([
      makeObs('SP1', 5, 2023),
      makeObs('SP2', 8, 2023),
      makeObs('SP3', 100, 2023),
    ])
    const result = extractListePatrimoniale(commune, verdicts(speciesData), makeFilters())
    expect(result.headers).toEqual([
      'Nom scientifique', 'Nom vernaculaire', 'Groupe', 'Statut LR', 'Protection',
      'Nb observations', 'Dernière année', 'Nom français',
    ])
    expect(result.rows).toHaveLength(2)
    // backlog-noms-fr-4 (D-N12) : le nom français en dernier, `nomFrancaisEspece` sur la liste brute.
    expect(result.rows.map((r) => r[r.length - 1]).sort()).toEqual(['Vernaculaire SP1', 'Vernaculaire SP2'])
    // nomValide dans makeSpecies = `Espece ${cdRef}` (pas _Author_, qui est nomComplet)
    const scientificNames = result.rows.map(r => r[0])
    expect(scientificNames).toContain('Espece SP1')
    expect(scientificNames).toContain('Espece SP2')
    expect(scientificNames).not.toContain('Espece SP3')
  })

  it('tri par ordre LR (CR < EN < VU < NT < DD) puis par nb obs descendant', () => {
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux', { listeRouge: makeLR('VU', 'Vulnérable') })],
      ['SP2', makeSpecies('SP2', 'Oiseaux', { listeRouge: makeLR('CR', 'En danger critique') })],
      ['SP3', makeSpecies('SP3', 'Oiseaux', { listeRouge: makeLR('EN', 'En danger') })],
    ])
    const commune = makeCommune([
      makeObs('SP1', 5, 2023),
      makeObs('SP2', 1, 2023),
      makeObs('SP3', 3, 2023),
    ])
    const result = extractListePatrimoniale(commune, verdicts(speciesData), makeFilters())
    expect(result.rows[0][3]).toBe('CR') // d'abord
    expect(result.rows[1][3]).toBe('EN')
    expect(result.rows[2][3]).toBe('VU')
  })

  // Story 20-4 AC5/AC7 — l'ordre exporté suit le rang UICN COMPLET (LC < DD < NA),
  // identique à l'écran. Le bug A mettait LC/NA/NE à égalité (absents de la map de tri).
  it('tri par ordre LR complet incluant LC < DD < NA (parité écran ↔ export)', () => {
    const speciesData = new Map<string, SpeciesData>([
      // NA protégée — non-menacée, incluse via protection ; rang 6 (dernière).
      ['SP1', makeSpecies('SP1', 'Oiseaux', {
        listeRouge: makeLR('NA', 'Non applicable'),
        statuts: [makeStatut('PN', 'Protection nationale')],
      })],
      // LC protégée — incluse via protection ; rang 4 (avant DD/NA).
      ['SP2', makeSpecies('SP2', 'Oiseaux', {
        listeRouge: makeLR('LC', 'Préoccupation mineure'),
        statuts: [makeStatut('PN', 'Protection nationale')],
      })],
      // DD menacée — rang 5 (entre LC et NA).
      ['SP3', makeSpecies('SP3', 'Oiseaux', { listeRouge: makeLR('DD', 'Données insuffisantes') })],
      // VU menacée — rang 2 (avant LC).
      ['SP4', makeSpecies('SP4', 'Oiseaux', { listeRouge: makeLR('VU', 'Vulnérable') })],
    ])
    const commune = makeCommune([
      makeObs('SP1', 5, 2023),
      makeObs('SP2', 5, 2023),
      makeObs('SP3', 5, 2023),
      makeObs('SP4', 5, 2023),
    ])
    // DD n'est plus patrimoniale par défaut (D-LR3) : une instance qui la retient sert ce test
    // d'ordre, qui porte sur le rang, pas sur l'appartenance.
    const avecDD = { categoriesLr: new Set([...DEFINITION_PATRIMONIALE_DEFAUT.categoriesLr, 'DD']), protection: true }
    const result = extractListePatrimoniale(commune, verdicts(speciesData, avecDD), makeFilters())
    // Ordre attendu : VU (2) < LC (4) < DD (5) < NA (6).
    expect(result.rows.map(r => r[3])).toEqual(['VU', 'LC', 'DD', 'NA'])
  })

  // Story `backlog-patrimoniale-definition-instance` (AC4) — l'export LIT le verdict de la jointure.
  it('lit le verdict `patrimoniale` de la jointure, il ne le recalcule pas', () => {
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux', { listeRouge: makeLR('VU', 'Vulnérable'), patrimoniale: false })],
      ['SP2', makeSpecies('SP2', 'Oiseaux', { listeRouge: makeLR('LC', 'Préoccupation mineure'), patrimoniale: true })],
    ])
    const commune = makeCommune([makeObs('SP1', 5, 2023), makeObs('SP2', 5, 2023)])
    expect(extractListePatrimoniale(commune, speciesData, makeFilters()).rows.map(r => r[3])).toEqual(['LC'])
  })

  it('définition par défaut : une RE non protégée entre, une DD non protégée sort (D-LR3)', () => {
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux', { listeRouge: makeLR('RE', 'Disparue au niveau régional') })],
      ['SP2', makeSpecies('SP2', 'Oiseaux', { listeRouge: makeLR('DD', 'Données insuffisantes') })],
    ])
    const commune = makeCommune([makeObs('SP1', 5, 2023), makeObs('SP2', 5, 2023)])
    expect(extractListePatrimoniale(commune, verdicts(speciesData), makeFilters()).rows.map(r => r[3])).toEqual(['RE'])
  })

  // Story 20-5 bug B — parité export : colonne « Protégé » = regroupement Protection (PN/PR)
  // uniquement. Une espèce dont le seul statut non-LR est une directive → « Non » ET hors liste.
  it('colonne Protégé = Oui pour Protection (PN), directive-seule → Non et exclue', () => {
    const speciesData = new Map<string, SpeciesData>([
      // Protégée PN (regroupement Protection), sans LR → incluse, Protégé=Oui.
      ['SP1', makeSpecies('SP1', 'Oiseaux', {
        statuts: [makeStatut('PN', 'Protection nationale')],
      })],
      // Menacée VU + directive DO → incluse via LR, Protégé=Non (DO n'est pas Protection).
      ['SP2', makeSpecies('SP2', 'Oiseaux', {
        listeRouge: makeLR('VU', 'Vulnérable'),
        statuts: [makeStatut('DO', 'Directive Oiseaux')],
      })],
      // Directive-seule (DO), sans LR patrimonial → EXCLUE.
      ['SP3', makeSpecies('SP3', 'Oiseaux', {
        statuts: [makeStatut('DO', 'Directive Oiseaux')],
      })],
    ])
    const commune = makeCommune([
      makeObs('SP1', 5, 2023),
      makeObs('SP2', 8, 2023),
      makeObs('SP3', 100, 2023),
    ])
    const result = extractListePatrimoniale(commune, verdicts(speciesData), makeFilters())
    const byName = new Map(result.rows.map(r => [r[0], r]))
    // SP3 (directive-seule) exclue ; SP1 et SP2 présentes.
    expect(result.rows).toHaveLength(2)
    expect(byName.has('Espece SP3')).toBe(false)
    // Colonne « Protégé » = index 4. SP1 (PN) → Oui ; SP2 (VU + DO) → Non.
    expect(byName.get('Espece SP1')?.[4]).toBe('Oui')
    expect(byName.get('Espece SP2')?.[4]).toBe('Non')
  })

  // ── Story 20-9 — repli export par cd_ref_sp (miroir strict de l'écran) ──────

  // Une SSES et son espèce (même `Cd Ref Sp`) → UNE ligne, nbObs sommé, nom = ES.
  it('20-9 — replie SSES + ES sur une ligne export (nbObs sommé, nom = ES représentant)', () => {
    const speciesData = new Map<string, SpeciesData>([
      // ES patrimoniale (EN) — représentante (cd_ref === cd_ref_sp).
      ['SP-ES', makeSpecies('SP-ES', 'Oiseaux', { listeRouge: makeLR('EN', 'En danger') })],
      // SSES du même cd_ref_sp (présente dans speciesData → son obs compte).
      ['SP-SSES', makeSpecies('SP-SSES', 'Oiseaux', { listeRouge: makeLR('CR', 'En danger critique') })],
    ])
    const commune = makeCommune([
      { 'Insee (Synthese!Insee)': '80001', 'Cd Ref': 'SP-ES', 'Cd Ref Sp': 'SP-ES', 'Nb Obs': 5, 'An Obs': 2020 },
      { 'Insee (Synthese!Insee)': '80001', 'Cd Ref': 'SP-SSES', 'Cd Ref Sp': 'SP-ES', 'Nb Obs': 3, 'An Obs': 2023 },
    ])
    const result = extractListePatrimoniale(commune, verdicts(speciesData), makeFilters())
    expect(result.rows).toHaveLength(1)
    const row = result.rows[0]
    expect(row[0]).toBe('Espece SP-ES')   // nom scientifique = représentant
    expect(row[3]).toBe('EN')              // statut = ES (pas CR de la SSES)
    expect(row[5]).toBe(8)                 // nbObs sommé 5 + 3
    expect(row[6]).toBe(2023)             // dernière année = max
  })

  // Parité écran ↔ export (AC6) : même jeu foldé → même ligne unique, même nbObs, même
  // « Protégé », même ordre. On vérifie le miroir logique de Test 20-9.1 côté écran.
  it('20-9 — parité écran ↔ export : SSES protégée sous ES LC → hors liste (faux négatif D2)', () => {
    const speciesData = new Map<string, SpeciesData>([
      // ES représentante LC non protégée → foldée hors liste.
      ['SP-ES2', makeSpecies('SP-ES2', 'Oiseaux', { listeRouge: makeLR('LC', 'Préoccupation mineure') })],
      // SSES protégée (PN) — son statut n'est PAS hérité par l'ES.
      ['SP-SSES2', makeSpecies('SP-SSES2', 'Oiseaux', {
        statuts: [makeStatut('PN', 'Protection nationale')],
      })],
      // Un protégé indépendant présent dans la liste.
      ['SP-PNok', makeSpecies('SP-PNok', 'Oiseaux', {
        statuts: [makeStatut('PN', 'Protection nationale')],
      })],
    ])
    const commune = makeCommune([
      { 'Insee (Synthese!Insee)': '80001', 'Cd Ref': 'SP-ES2', 'Cd Ref Sp': 'SP-ES2', 'Nb Obs': 5, 'An Obs': 2022 },
      { 'Insee (Synthese!Insee)': '80001', 'Cd Ref': 'SP-SSES2', 'Cd Ref Sp': 'SP-ES2', 'Nb Obs': 3, 'An Obs': 2022 },
      { 'Insee (Synthese!Insee)': '80001', 'Cd Ref': 'SP-PNok', 'Cd Ref Sp': 'SP-PNok', 'Nb Obs': 2, 'An Obs': 2022 },
    ])
    const result = extractListePatrimoniale(commune, verdicts(speciesData), makeFilters())
    const names = result.rows.map(r => r[0])
    expect(result.rows).toHaveLength(1)
    expect(names).not.toContain('Espece SP-ES2')   // foldée hors liste (statut sur représentant)
    expect(names).toContain('Espece SP-PNok')
    expect(result.rows[0][4]).toBe('Oui')           // pas de faux positif protégé
  })

  // Repli gracieux : sans colonne `Cd Ref Sp` (fallback CSV), fold = identité (aucune régression).
  it('20-9 — sans Cd Ref Sp (fallback CSV) le fold est l\'identité (comportement pré-20-9)', () => {
    const speciesData = new Map<string, SpeciesData>([
      ['SP1', makeSpecies('SP1', 'Oiseaux', { listeRouge: makeLR('VU', 'Vulnérable') })],
      ['SP2', makeSpecies('SP2', 'Oiseaux', { listeRouge: makeLR('CR', 'En danger critique') })],
    ])
    const commune = makeCommune([
      makeObs('SP1', 5, 2023),
      makeObs('SP2', 3, 2023),
    ])
    const result = extractListePatrimoniale(commune, verdicts(speciesData), makeFilters())
    // Deux espèces distinctes sans cd_ref_sp → deux lignes (identité).
    expect(result.rows).toHaveLength(2)
    expect(result.rows.map(r => r[3])).toEqual(['CR', 'VU'])
  })
})
