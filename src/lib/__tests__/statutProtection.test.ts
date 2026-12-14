// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import type { Statut } from '@/types'
import {
  PROTECTION_REGROUPEMENT,
  isStatutProtection,
  hasProtectionStatut,
  CD_TYPES_PROTECTION,
  estCodeProtection,
} from '../statutProtection'

// Fabrique un Statut minimal avec un regroupement donné (le seul champ que lit le helper).
function makeStatut(regroupement: string, cdTypeStatut = ''): Statut {
  return {
    'CD NOM (statuts)': '42',
    'CD TYPE STATUT (statuts)': cdTypeStatut,
    'CODE STATUT (statuts)': '',
    'LABEL STATUT (statuts)': '',
    'LB TYPE STATUT (statuts)': '',
    'REGROUPEMENT TYPE (statuts)': regroupement,
  }
}

describe('PROTECTION_REGROUPEMENT', () => {
  it('vaut exactement la valeur relevée en base', () => {
    expect(PROTECTION_REGROUPEMENT).toBe('Protection')
  })
})

describe('isStatutProtection', () => {
  it('true pour un statut de regroupement Protection (cas PN)', () => {
    expect(isStatutProtection(makeStatut('Protection', 'PN'))).toBe(true)
  })

  it('true pour un statut de regroupement Protection (cas PR)', () => {
    expect(isStatutProtection(makeStatut('Protection', 'PR'))).toBe(true)
  })

  // Verrou métier (AC7) : tous les autres regroupements → false.
  it.each([
    ['Directives européennes', 'DH'],
    ['Directives européennes', 'DO'],
    ['Réglementation', 'REGL'],
    ['Réglementation', 'REGLSO'], // « réglementation sans objet » — surtout pas protégé
    ['Réglementation', 'REGLII'], // EEE — sémantique inverse
    ['Réglementation', 'REGLLUTTE'], // EEE
    ['Conventions internationales', 'BERN'],
    ['Conventions internationales', 'OSPAR'],
    ['ZNIEFF', 'ZDET'],
    ['Plan national', 'PNA'],
    ['SENSIBILITE', 'SENSNAT'],
    ['Liste rouge', 'LRN'],
    ['', ''], // regroupement vide
  ])('false pour le regroupement %s (%s)', (regroupement, cdType) => {
    expect(isStatutProtection(makeStatut(regroupement, cdType))).toBe(false)
  })

  it('false quand le champ regroupement est absent (dégradation gracieuse)', () => {
    const s = {
      'CD NOM (statuts)': '42',
      'CD TYPE STATUT (statuts)': 'PN',
      'CODE STATUT (statuts)': '',
      'LABEL STATUT (statuts)': '',
      'LB TYPE STATUT (statuts)': '',
    } as unknown as Statut
    expect(isStatutProtection(s)).toBe(false)
  })
})

describe('hasProtectionStatut', () => {
  it('false sur une liste vide', () => {
    expect(hasProtectionStatut([])).toBe(false)
  })

  it('true si au moins un statut est Protection', () => {
    expect(hasProtectionStatut([
      makeStatut('Directives européennes', 'DH'),
      makeStatut('Protection', 'PN'),
    ])).toBe(true)
  })

  it('false si aucun statut n\'est Protection', () => {
    expect(hasProtectionStatut([
      makeStatut('Directives européennes', 'DO'),
      makeStatut('ZNIEFF', 'ZDET'),
      makeStatut('Liste rouge', 'LRN'),
    ])).toBe(false)
  })
})

// Story `backlog-filtres-especes-12` : le catalogue de l'accueil Espèce n'a que le CODE du type.
// Les codes doivent dire la même chose que le regroupement, sur toute la table de verrou ci-dessus.
describe('estCodeProtection : équivalent au regroupement Protection', () => {
  it.each([
    ['Protection', 'PN'],
    ['Protection', 'PR'],
    ['Directives européennes', 'DH'],
    ['Réglementation', 'REGL'],
    ['Réglementation', 'REGLSO'],
    ['Réglementation', 'REGLII'],
    ['Réglementation', 'REGLLUTTE'],
    ['Conventions internationales', 'BERN'],
    ['ZNIEFF', 'ZDET'],
    ['Plan national', 'PNA'],
    ['SENSIBILITE', 'SENSNAT'],
    ['Liste rouge', 'LRN'],
  ])('%s / %s', (regroupement, code) => {
    expect(estCodeProtection(code)).toBe(isStatutProtection(makeStatut(regroupement, code)))
  })

  it('exactement PN et PR', () => {
    expect([...CD_TYPES_PROTECTION].sort()).toEqual(['PN', 'PR'])
  })
})
