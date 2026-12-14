// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC7) : l'état vide d'une fiche nomme la cause
 * (« dans Vimeu en mai, de 2015 à 2025 ») et offre une sortie par filtre posé.
 */
import { describe, it, expect } from 'vitest'
import { causeEtatVide } from '../etatVideCause'
import { EMPTY_FICHE_FILTERS } from '../filterEngine'
import type { FicheFilterState } from '../types'

const NOMS: Record<string, string> = { '80001': 'Abbeville', '80002': 'Amiens', '80003': 'Rue', '80004': 'Ham' }
const nomLieu = (c: string) => NOMS[c] ?? c
const etat = (p: Partial<FicheFilterState>): FicheFilterState => ({ ...EMPTY_FICHE_FILTERS, ...p })

describe('causeEtatVide : phrase', () => {
  it('l’exemple de la story : lieu, mois, période', () => {
    const c = causeEtatVide(etat({ geographic: 'VIM', temporal: 5, annee: { min: 2015, max: 2025 } }), (x) => (x === 'VIM' ? 'Vimeu' : x))
    expect(c.phrase).toBe('dans Vimeu en mai, de 2015 à 2025')
  })

  it('plusieurs lieux et mois : énumérés, au-delà de trois lieux un compte', () => {
    expect(causeEtatVide(etat({ geographic: ['80001', '80002'], temporal: [4, 5, 6] }), nomLieu).phrase).toBe(
      'dans Abbeville et Amiens en avril, mai et juin'
    )
    expect(causeEtatVide(etat({ geographic: ['80001', '80002', '80003', '80004'] }), nomLieu).phrase).toBe('dans 4 lieux')
  })

  it('bornes d’année ouvertes, années choisies', () => {
    expect(causeEtatVide(etat({ annee: { min: 2015, max: null } }), nomLieu).phrase).toBe('depuis 2015')
    expect(causeEtatVide(etat({ annee: { min: null, max: 2010 } }), nomLieu).phrase).toBe('jusqu’en 2010')
    expect(causeEtatVide(etat({ selectedAnnees: [2018, 2021] }), nomLieu).phrase).toBe('en 2018 et 2021')
  })

  it('axes de la fiche taxon : taxon, groupe, Liste rouge, réglementaire', () => {
    const c = causeEtatVide(
      etat({ taxo: ['Passeriformes'], groupe: ['Oiseaux'], listeRouge: ['VU', 'LRN|TERFXFR|EN'], statutReglementaire: ['protege'] }),
      nomLieu
    )
    expect(c.phrase).toBe('parmi les Passeriformes, dans le groupe Oiseaux, pour la Liste rouge VU ou EN, pour le statut protégé')
  })

  it('code de lieu inconnu : le code, jamais rien', () => {
    expect(causeEtatVide(etat({ geographic: 'X1' }), nomLieu).phrase).toBe('dans X1')
  })
})

describe('causeEtatVide : sorties', () => {
  it('une sortie par axe posé, dans l’ordre de la phrase', () => {
    const c = causeEtatVide(etat({ geographic: ['80001', '80002'], temporal: 5, annee: { min: 2015, max: 2025 }, selectedAnnees: [2018] }), nomLieu)
    expect(c.sorties).toEqual([
      { axe: 'lieu', libelle: 'Retirer les lieux' },
      { axe: 'mois', libelle: 'Retirer le mois' },
      { axe: 'annees', libelle: 'Retirer les années choisies' },
      { axe: 'periode', libelle: 'Retirer la période' },
    ])
  })

  it('axes de la fiche taxon', () => {
    const c = causeEtatVide(etat({ taxo: ['Passeriformes'], groupe: ['Oiseaux'], listeRouge: ['VU'], statutReglementaire: ['znieff'] }), nomLieu)
    expect(c.sorties.map((s) => s.axe)).toEqual(['taxo', 'groupe', 'listeRouge', 'statutReglementaire'])
  })

  it('aucun filtre : ni phrase ni sortie', () => {
    expect(causeEtatVide(EMPTY_FICHE_FILTERS, nomLieu)).toEqual({ phrase: '', sorties: [] })
  })
})

describe('causeEtatVide : défaut admin d’année', () => {
  it('ne cite pas la borne de début posée par l’admin comme une cause', () => {
    const r = causeEtatVide(etat({ annee: { min: 2000, max: null } }), nomLieu, 2000)
    expect(r.sorties.some((s) => s.axe === 'periode')).toBe(false)
  })
  it('la cite quand le visiteur a choisi une autre borne', () => {
    const r = causeEtatVide(etat({ annee: { min: 2015, max: null } }), nomLieu, 2000)
    expect(r.sorties.some((s) => s.axe === 'periode')).toBe(true)
  })
})
