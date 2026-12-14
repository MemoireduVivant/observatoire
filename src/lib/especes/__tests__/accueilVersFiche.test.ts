// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC1, AC2, AC3, AC8) : la traduction des filtres
 * de l'accueil Espèce en paramètres de fiche. Table de vérité : cible espèce et supra × chaque axe.
 */
import { describe, it, expect } from 'vitest'
import { accueilVersFiche, heritageDepuisAccueil, type LigneeTaxo } from '../accueilVersFiche'
import { ETAT_FILTRES_ACCUEIL_VIDE, serialiser, type EtatFiltresAccueil } from '../filtresAccueilUrl'
import { parseFicheShareState } from '@/lib/fiches/ficheShareState'

/** Catalogue minimal : deux classes de cordés, deux ordres d'oiseaux, un insecte. */
const CATALOGUE: LigneeTaxo[] = [
  { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Paridae', group2_inpn: 'Oiseaux' },
  { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', group2_inpn: 'Oiseaux' },
  { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Anseriformes', famille: 'Anatidae', group2_inpn: 'Oiseaux' },
  { regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Mustelidae', group2_inpn: 'Mammifères' },
  { regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Odonata', famille: 'Libellulidae', group2_inpn: 'Insectes' },
]

function etat(partiel: Partial<EtatFiltresAccueil> & { taxo?: Partial<EtatFiltresAccueil['taxo']> }): EtatFiltresAccueil {
  return {
    ...ETAT_FILTRES_ACCUEIL_VIDE,
    ...partiel,
    taxo: { ...ETAT_FILTRES_ACCUEIL_VIDE.taxo, ...(partiel.taxo ?? {}) },
  }
}

/** Un accueil où TOUS les axes sont posés. */
const TOUT: EtatFiltresAccueil = etat({
  taxo: { classe: ['Aves'], ordre: ['Passeriformes'], groupe: ['Oiseaux'] },
  lr: { portee: 'nationale', categories: ['VU', 'EN'] },
  regl: ['Protection nationale'],
  anneeMin: 2015,
  anneeMax: 2025,
  mois: [4, 5],
  lieu: { type: 'com', codes: ['80001', '80002', '80003'] },
  tri: 'alphabetique',
  raccourcis: ['patrimoniales'],
})

const ESPECE = { rang: 'espece' } as const
const AVES = { rang: 'classe', nom: 'Aves', catalogue: CATALOGUE } as const
const CHORDATA = { rang: 'phylum', nom: 'Chordata', catalogue: CATALOGUE } as const

describe('accueilVersFiche : table de vérité (AC2)', () => {
  // Une ligne par axe : [axe, paramètres attendus pour l'espèce, pour le supra (nœud Aves)].
  const TABLE: Array<[string, Partial<EtatFiltresAccueil> & { taxo?: Partial<EtatFiltresAccueil['taxo']> }, Record<string, string>, Record<string, string>]> = [
    ['années', { anneeMin: 2015, anneeMax: 2025 }, { annee_min: '2015', annee_max: '2025' }, { annee_min: '2015', annee_max: '2025' }],
    ['année min seule', { anneeMin: 2015 }, { annee_min: '2015' }, { annee_min: '2015' }],
    ['mois', { mois: [4, 5] }, { mois: '4,5' }, { mois: '4,5' }],
    ['lieux', { lieu: { type: 'com', codes: ['80001', '80002'] } }, { lieu: '80001,80002', type_lieu: 'com' }, { lieu: '80001,80002', type_lieu: 'com' }],
    ['Liste rouge', { lr: { portee: 'nationale', categories: ['VU'] } }, {}, {}],
    ['réglementaire', { regl: ['Protection nationale'] }, {}, {}],
    ['taxonomie sous le nœud', { taxo: { ordre: ['Passeriformes'] } }, {}, { taxo: 'Passeriformes', taxo_col: 'ordre' }],
    ['groupe', { taxo: { groupe: ['Oiseaux'] } }, {}, { groupe: 'Oiseaux' }],
    ['tri', { tri: 'alphabetique' }, {}, {}],
    ['raccourci', { raccourcis: ['patrimoniales'] }, {}, {}],
  ]

  it.each(TABLE)('%s', (_axe, partiel, attenduEspece, attenduSupra) => {
    expect(Object.fromEntries(accueilVersFiche(etat(partiel), ESPECE))).toEqual(attenduEspece)
    expect(Object.fromEntries(accueilVersFiche(etat(partiel), AVES))).toEqual(attenduSupra)
  })

  it('tous les axes posés : la fiche espèce ne reçoit que les attributs de l’observation (AC3)', () => {
    const p = accueilVersFiche(TOUT, ESPECE)
    expect([...p.keys()].sort()).toEqual(['annee_max', 'annee_min', 'lieu', 'mois', 'type_lieu'])
  })

  it('tous les axes posés : la fiche supra reçoit en plus la taxonomie et le groupe, jamais LR ni réglementaire', () => {
    const p = accueilVersFiche(TOUT, AVES)
    expect([...p.keys()].sort()).toEqual(['annee_max', 'annee_min', 'groupe', 'lieu', 'mois', 'taxo', 'taxo_col', 'type_lieu'])
    expect(p.has('lr')).toBe(false)
    expect(p.has('regl')).toBe(false)
  })

  it('état vide : aucun paramètre, l’adresse de la fiche reste nue (AC8)', () => {
    expect(accueilVersFiche(ETAT_FILTRES_ACCUEIL_VIDE, ESPECE).toString()).toBe('')
    expect(accueilVersFiche(ETAT_FILTRES_ACCUEIL_VIDE, AVES).toString()).toBe('')
  })

  it('la sortie se relit par le parseur de la fiche (même grammaire, un seul sérialiseur)', () => {
    const { filters } = parseFicheShareState(accueilVersFiche(TOUT, AVES))
    expect(filters.annee).toEqual({ min: 2015, max: 2025 })
    expect(filters.temporal).toEqual([4, 5])
    expect(filters.geographic).toEqual(['80001', '80002', '80003'])
    expect(filters.typeLieu).toBe('com')
    expect(filters.taxo).toEqual(['Passeriformes'])
    expect(filters.taxoCol).toBe('ordre')
    expect(filters.groupe).toEqual(['Oiseaux'])
  })
})

describe('accueilVersFiche : troncature taxonomique (fiche supra)', () => {
  it('une valeur descendante est gardée, à sa colonne', () => {
    const p = accueilVersFiche(etat({ taxo: { famille: ['Paridae'] } }), AVES)
    expect(p.get('taxo')).toBe('Paridae')
    expect(p.get('taxo_col')).toBe('famille')
  })

  it('une valeur ascendante (ou le nœud lui-même) est retirée', () => {
    expect(accueilVersFiche(etat({ taxo: { phylum: ['Chordata'] } }), AVES).has('taxo')).toBe(false)
    expect(accueilVersFiche(etat({ taxo: { classe: ['Aves'] } }), AVES).has('taxo')).toBe(false)
  })

  it('une valeur étrangère au nœud est retirée', () => {
    expect(accueilVersFiche(etat({ taxo: { ordre: ['Odonata'] } }), AVES).has('taxo')).toBe(false)
    expect(accueilVersFiche(etat({ taxo: { groupe: ['Insectes'] } }), AVES).has('groupe')).toBe(false)
  })

  it('le rang le plus profond sous le nœud l’emporte', () => {
    const p = accueilVersFiche(etat({ taxo: { classe: ['Aves'], ordre: ['Passeriformes'], famille: ['Turdidae'] } }), CHORDATA)
    expect(p.get('taxo')).toBe('Turdidae')
    expect(p.get('taxo_col')).toBe('famille')
  })

  it('plusieurs valeurs descendantes au rang le plus profond : rien n’est transmis (axe à valeur unique)', () => {
    const p = accueilVersFiche(etat({ taxo: { ordre: ['Passeriformes'], famille: ['Paridae', 'Turdidae'] } }), AVES)
    expect(p.has('taxo')).toBe(false)
    expect(p.has('taxo_col')).toBe(false)
  })

  it('valeurs étrangères écartées avant de compter : une seule descendante reste, elle passe', () => {
    const p = accueilVersFiche(etat({ taxo: { classe: ['Aves', 'Insecta'] } }), CHORDATA)
    expect(p.get('taxo')).toBe('Aves')
    expect(p.get('taxo_col')).toBe('classe')
  })

  it('groupe : seules les valeurs présentes sous le nœud passent', () => {
    expect(accueilVersFiche(etat({ taxo: { groupe: ['Oiseaux', 'Mammifères', 'Insectes'] } }), CHORDATA).get('groupe')).toBe('Oiseaux,Mammifères')
  })

  it('sans catalogue, rien de taxonomique n’est transmis (descendance invérifiable)', () => {
    const p = accueilVersFiche(etat({ taxo: { ordre: ['Passeriformes'], groupe: ['Oiseaux'] } }), { rang: 'classe', nom: 'Aves', catalogue: [] })
    expect(p.has('taxo')).toBe(false)
    expect(p.has('groupe')).toBe(false)
  })

  it('fiche famille : aucun rang de l’accueil n’est sous elle, seul le groupe peut passer', () => {
    const p = accueilVersFiche(etat({ taxo: { famille: ['Paridae'], groupe: ['Oiseaux'] } }), { rang: 'famille', nom: 'Paridae', catalogue: CATALOGUE })
    expect(Object.fromEntries(p)).toEqual({ groupe: 'Oiseaux' })
  })
})

describe('heritageDepuisAccueil : lecture de la provenance', () => {
  it('relit l’état depuis l’adresse de l’accueil', () => {
    const from = `/especes?${serialiser(TOUT).toString()}`
    expect(heritageDepuisAccueil(from, ESPECE).toString()).toBe(accueilVersFiche(TOUT, ESPECE).toString())
  })

  it('accueil nu, autre provenance, ou aucune : rien n’est hérité', () => {
    expect(heritageDepuisAccueil('/especes', ESPECE).toString()).toBe('')
    expect(heritageDepuisAccueil('/territoire/com/80001?annee_min=2015', ESPECE).toString()).toBe('')
    expect(heritageDepuisAccueil('/espece/123?mois=4', ESPECE).toString()).toBe('')
    expect(heritageDepuisAccueil(null, ESPECE).toString()).toBe('')
    expect(heritageDepuisAccueil(undefined, ESPECE).toString()).toBe('')
  })
})
