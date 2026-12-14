// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Module du niveau taxonomique affiché (story backlog-vue-tableau-3, AC1).
 *
 * Le graphique, sa table, son CSV et son PDF lisent le niveau ici : un seul calcul, donc un seul
 * regroupement. Les écarts entre graphiques (départ de la Heatmap, Pie sans fratrie) sont des
 * options nommées, pas des copies.
 */
import { describe, it, expect } from 'vitest'
import type { FilterState, SyntheseInsee } from '@/types'
import type { SpeciesData } from '@/utils/dataJoiner'
import {
  HIERARCHIE_TERRITOIRE,
  valeurTaxo,
  niveauDeDepart,
  resoudreNiveauAffiche,
  colonnesAncetres,
} from '../niveauTaxonomique'

const VIDES = {
  selectedGroupe: null, selectedGroup2: null, selectedMois: null, selectedRegne: null,
  selectedPhylum: null, selectedClasse: null, selectedOrdre: null, selectedFamille: null,
  selectedAnnee: null, selectedRedListCategory: null, selectedStatutReglementaire: null,
  anneeDebut: null, anneeFin: null,
} as unknown as FilterState

const f = (o: Record<string, unknown>): FilterState => ({ ...VIDES, ...o }) as FilterState

const esp = (cdRef: string, groupe: string, group2: string, ordre: string, famille: string) =>
  ({ cdRef, groupe, group2, ordre, famille }) as unknown as SpeciesData

const speciesData = new Map<string, SpeciesData>([
  ['1', esp('1', 'Chordés', 'Oiseaux', 'Passeriformes', 'Corvidae')],
  ['2', esp('2', 'Chordés', 'Oiseaux', 'Passeriformes', 'Turdidae')],
  ['3', esp('3', 'Chordés', 'Oiseaux', 'Accipitriformes', 'Accipitridae')],
  ['4', esp('4', 'Arthropodes', 'Insectes', 'Lepidoptera', 'Nymphalidae')],
  ['5', esp('5', 'Chordés', 'Mammifères', 'Carnivora', 'Canidae')],
])

const obs = (cdRef: string, nb: number, sp: string | null = cdRef) =>
  ({ 'Cd Ref': cdRef, 'Cd Ref Sp': sp, 'An Obs': 2020, 'Mois Obs': 3, 'Nb Obs': nb }) as unknown as SyntheseInsee

const observations = [obs('1', 5), obs('2', 8), obs('3', 1), obs('4', 4), obs('X', 99)]

const resoudre = (filters: FilterState, o: Partial<Parameters<typeof resoudreNiveauAffiche>[0]> = {}) =>
  resoudreNiveauAffiche({
    observations, speciesData, filters,
    variante: 'bulle', autoDescente: false, fratrie: false, mesure: 'nbObs',
    ...o,
  })

describe('HIERARCHIE_TERRITOIRE', () => {
  it('porte les 4 niveaux, du plus général au plus fin, avec une seule paire de libellés (D3-3)', () => {
    expect(HIERARCHIE_TERRITOIRE.map((n) => n.champ)).toEqual(['groupe', 'group2', 'ordre', 'famille'])
    expect(HIERARCHIE_TERRITOIRE.map((n) => n.cleFiltre))
      .toEqual(['selectedGroupe', 'selectedGroup2', 'selectedOrdre', 'selectedFamille'])
    expect(HIERARCHIE_TERRITOIRE.map((n) => n.libelle)).toEqual(['Groupe', 'Sous-groupe', 'Ordre', 'Famille'])
    expect(HIERARCHIE_TERRITOIRE[1].titre).toBe('Sous-groupes taxonomiques')
    expect(HIERARCHIE_TERRITOIRE.map((n) => n.motAction))
      .toEqual(['groupe taxonomique', 'sous-groupe', 'ordre', 'famille'])
  })
})

describe('valeurTaxo', () => {
  it('lit le champ, repli « Inconnu » sur une valeur vide', () => {
    expect(valeurTaxo(esp('9', 'Chordés', '', 'O', 'F'), 'groupe')).toBe('Chordés')
    expect(valeurTaxo(esp('9', 'Chordés', '', 'O', 'F'), 'group2')).toBe('Inconnu')
  })
})

describe('niveauDeDepart', () => {
  it('variante bulle : ordre → 3, sous-groupe → 2, groupe → 1, sinon 0 ; la famille seule ne compte pas', () => {
    expect(niveauDeDepart(f({}), 'bulle')).toBe(0)
    expect(niveauDeDepart(f({ selectedGroupe: 'Chordés' }), 'bulle')).toBe(1)
    expect(niveauDeDepart(f({ selectedGroup2: 'Oiseaux' }), 'bulle')).toBe(2)
    expect(niveauDeDepart(f({ selectedOrdre: 'Passeriformes' }), 'bulle')).toBe(3)
    expect(niveauDeDepart(f({ selectedFamille: 'Corvidae' }), 'bulle')).toBe(0)
  })

  it('variante heatmap : famille → 3, ordre et sous-groupe → 2, groupe → 1', () => {
    expect(niveauDeDepart(f({ selectedFamille: 'Corvidae' }), 'heatmap')).toBe(3)
    expect(niveauDeDepart(f({ selectedOrdre: 'Passeriformes' }), 'heatmap')).toBe(2)
    expect(niveauDeDepart(f({ selectedGroup2: 'Oiseaux' }), 'heatmap')).toBe(2)
    expect(niveauDeDepart(f({ selectedGroupe: 'Chordés' }), 'heatmap')).toBe(1)
    expect(niveauDeDepart(f({}), 'heatmap')).toBe(0)
  })

  it('variante drill : un cran sous le filtre le plus profond, plafonné à la famille', () => {
    expect(niveauDeDepart(f({}), 'drill')).toBe(0)
    expect(niveauDeDepart(f({ selectedGroup2: 'Oiseaux' }), 'drill')).toBe(2)
    expect(niveauDeDepart(f({ selectedOrdre: 'Passeriformes' }), 'drill')).toBe(3)
    expect(niveauDeDepart(f({ selectedFamille: 'Corvidae' }), 'drill')).toBe(3)
  })

  it('un filtre multi-valeurs compte comme posé', () => {
    expect(niveauDeDepart(f({ selectedGroupe: ['Chordés', 'Arthropodes'] }), 'drill')).toBe(1)
  })
})

describe('resoudreNiveauAffiche', () => {
  it('sans filtre → niveau groupe', () => {
    const r = resoudre(f({}))
    expect(r.niveau.champ).toBe('groupe')
    expect(Array.from(r.comptes.entries())).toEqual([['Chordés', 14], ['Arthropodes', 4]])
  })

  it('selectedGroupe = Chordés → sous-groupe', () => {
    const avecMammiferes = [...observations, obs('5', 2)]
    const r = resoudre(f({ selectedGroupe: 'Chordés' }), { observations: avecMammiferes, autoDescente: true })
    expect(r.niveau.champ).toBe('group2')
    expect(r.comptes.get('Oiseaux')).toBe(14)
    expect(r.comptes.get('Mammifères')).toBe(2)
  })

  it('auto-descente : une seule valeur au niveau de départ → premier niveau à plusieurs valeurs', () => {
    const r = resoudre(f({ selectedGroupe: 'Chordés' }), { autoDescente: true })
    // Chordés n'a ici qu'un sous-groupe (Oiseaux) : la descente s'arrête aux ordres.
    expect(r.niveau.champ).toBe('ordre')
    expect(Array.from(r.comptes.keys())).toEqual(['Passeriformes', 'Accipitriformes'])
  })

  it('auto-descente plafonnée à la famille', () => {
    const r = resoudre(f({ selectedFamille: 'Corvidae' }), { autoDescente: true })
    expect(r.niveau.champ).toBe('famille')
    expect(r.comptes.size).toBe(1)
  })

  it('sans auto-descente, le niveau de départ reste même à une seule valeur', () => {
    expect(resoudre(f({ selectedGroupe: 'Chordés' })).niveau.champ).toBe('group2')
  })

  it('fratrie au terminal : selectedFamille posée seule → la fratrie de son ordre', () => {
    const r = resoudre(f({ selectedFamille: 'Corvidae' }), { variante: 'drill', fratrie: true })
    expect(r.niveau.champ).toBe('famille')
    expect(r.filtresDonnees.selectedFamille).toBeNull()
    expect(r.filtresDonnees.selectedOrdre).toBe('Passeriformes')
    expect(Array.from(r.comptes.keys())).toEqual(['Corvidae', 'Turdidae'])
  })

  it('sans fratrie, les filtres de données sont ceux reçus (même référence)', () => {
    const filtres = f({ selectedFamille: 'Corvidae' })
    expect(resoudre(filtres).filtresDonnees).toBe(filtres)
  })

  it('variante heatmap : selectedFamille → niveau 3', () => {
    expect(resoudre(f({ selectedFamille: 'Corvidae' }), { variante: 'heatmap' }).indice).toBe(3)
  })

  it('mesure nbEspeces : espèces comptables distinctes (INV-004), non-espèces écartées', () => {
    const r = resoudre(f({}), {
      observations: [obs('1', 5), obs('1', 3), obs('2', 1), obs('2', 1, null)],
      mesure: 'nbEspeces',
    })
    expect(r.comptes.get('Chordés')).toBe(2)
  })

  it('espèce absente de speciesData : écartée (D-VT12)', () => {
    const r = resoudre(f({}))
    expect(r.comptes.has('Inconnu')).toBe(false)
    expect(Array.from(r.comptes.values()).reduce((a, b) => a + b, 0)).toBe(18)
  })
})

describe('colonnesAncetres', () => {
  it('groupe posé, niveau sous-groupe → une colonne Groupe', () => {
    expect(colonnesAncetres(f({ selectedGroupe: 'Chordés' }), 'group2'))
      .toEqual([{ libelle: 'Groupe', valeur: 'Chordés' }])
  })

  it('du plus général au plus fin, niveaux non posés omis, niveau affiché exclu', () => {
    expect(colonnesAncetres(
      f({ selectedGroupe: 'Chordés', selectedOrdre: 'Passeriformes', selectedFamille: 'Corvidae' }),
      'famille',
    )).toEqual([
      { libelle: 'Groupe', valeur: 'Chordés' },
      { libelle: 'Ordre', valeur: 'Passeriformes' },
    ])
  })

  it('un filtre multi-valeurs se lit en une seule valeur jointe', () => {
    expect(colonnesAncetres(f({ selectedGroupe: ['Chordés', 'Arthropodes'] }), 'group2'))
      .toEqual([{ libelle: 'Groupe', valeur: 'Chordés, Arthropodes' }])
  })
})
