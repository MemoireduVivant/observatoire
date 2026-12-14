// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-5-contenant-bandeau` (D5-12, AC13) : ouvrir la section qui porte la carte
 * d'une clé, pour un lien interne (`#especes-du-taxon`) quand la carte est dans une section fermée.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { ouvrirSectionDeLaCle, useAccordeonStore } from '@/store/accordeonStore'

const SECTION_DE = new Map([
  ['fiche.especes', 'sec-liste01'],
  ['fiche.kpi', 'sec-vivant01'],
])
const etat = () => useAccordeonStore.getState()

beforeEach(() => {
  useAccordeonStore.setState({ actif: false, ouverte: null, montees: new Set(), sectionDe: new Map() })
})

describe('ouvrirSectionDeLaCle (D5-12)', () => {
  it('accordéon actif, clé rangée dans une section fermée : la section s’ouvre, vrai', () => {
    etat().publier(true, SECTION_DE)
    etat().ouvrir('sec-vivant01')
    expect(ouvrirSectionDeLaCle('fiche.especes')).toBe(true)
    expect(etat().ouverte).toBe('sec-liste01')
    expect(etat().montees.has('sec-liste01')).toBe(true)
  })

  it('section déjà ouverte : rien, faux (le lien saute tout seul)', () => {
    etat().publier(true, SECTION_DE)
    etat().ouvrir('sec-liste01')
    expect(ouvrirSectionDeLaCle('fiche.especes')).toBe(false)
  })

  it('accordéon inactif, ou clé de racine : rien, faux', () => {
    etat().publier(false, SECTION_DE)
    expect(ouvrirSectionDeLaCle('fiche.especes')).toBe(false)
    expect(etat().ouverte).toBeNull()
    etat().publier(true, SECTION_DE)
    expect(ouvrirSectionDeLaCle('fiche.inconnue')).toBe(false)
  })

  it('publier sans table : aucune section à ouvrir (compatibilité des appelants d’avant)', () => {
    etat().publier(true)
    expect(ouvrirSectionDeLaCle('fiche.especes')).toBe(false)
  })
})
