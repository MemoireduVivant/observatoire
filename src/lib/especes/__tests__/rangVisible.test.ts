// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-2` (D2-4, D2-5) : règles pures du rang écrit sous le libellé.
 */
import { describe, it, expect } from 'vitest'
import {
  fratrieMixte,
  fitRangDessous,
  fitRangEnLigne,
  rangAEcrire,
  texteRang,
  RANG_FONT_RATIO,
} from '../rangVisible'
import { MIN_FONT_SCREEN } from '../labelFit'

describe('fratrieMixte', () => {
  it('frères de même niveau ⇒ faux', () => {
    expect(fratrieMixte({ children: [{ level: 4 }, { level: 4 }] })).toBe(false)
  })
  it('Amphibia (classe) + Squamata (ordre) ⇒ vrai', () => {
    expect(fratrieMixte({ children: [{ level: 3 }, { level: 4 }] })).toBe(true)
  })
  it('enfant unique, sans enfant, parent absent ⇒ faux', () => {
    expect(fratrieMixte({ children: [{ level: 3 }] })).toBe(false)
    expect(fratrieMixte({})).toBe(false)
    expect(fratrieMixte(undefined)).toBe(false)
  })
})

describe('texte du rang', () => {
  it('le libellé français en minuscules', () => {
    expect(texteRang('ordre')).toBe('ordre')
    expect(texteRang('phylum')).toBe('embranchement')
  })
  it('rangAEcrire : fratrie mixte seulement, jamais sur le bucket des rangs non renseignés', () => {
    const coord = { rang: 'classe' as const }
    expect(rangAEcrire({ fratrieMixte: true, isUnknown: false, coord })).toBe('classe')
    expect(rangAEcrire({ isUnknown: false, coord })).toBeNull()
    expect(rangAEcrire({ fratrieMixte: true, isUnknown: true, coord })).toBeNull()
  })
})

describe('fitRangDessous', () => {
  it('tient dans une case haute : taille 0,7 × le libellé', () => {
    const fit = fitRangDessous({ longueur: 200, epaisseur: 80 }, 15, 'ordre')
    expect(fit?.fontScreen).toBeCloseTo(15 * RANG_FONT_RATIO)
    expect(fit!.ecart).toBeGreaterThan(0)
  })
  it('omis sous MIN_FONT_SCREEN', () => {
    const font = (MIN_FONT_SCREEN - 0.1) / RANG_FONT_RATIO
    expect(fitRangDessous({ longueur: 500, epaisseur: 500 }, font, 'ordre')).toBeNull()
  })
  it('omis si les deux lignes ne tiennent pas dans l’épaisseur', () => {
    expect(fitRangDessous({ longueur: 200, epaisseur: 20 }, 15, 'ordre')).toBeNull()
  })
  it('omis si le rang déborde de l’axe d’écriture', () => {
    expect(fitRangDessous({ longueur: 30, epaisseur: 200 }, 15, 'embranchement')).toBeNull()
  })
})

describe('fitRangEnLigne', () => {
  const libelle = { text: 'Squamates', fontScreen: 14, truncated: false }
  it('tient à droite du nom quand la ligne a la place', () => {
    expect(fitRangEnLigne(400, libelle, 'ordre')).toEqual({ fontScreen: 14 * RANG_FONT_RATIO, ecart: 0 })
  })
  it('omis si la ligne est trop courte', () => {
    expect(fitRangEnLigne(90, libelle, 'ordre')).toBeNull()
  })
  it('omis sur un nom déjà tronqué', () => {
    expect(fitRangEnLigne(400, { ...libelle, truncated: true }, 'ordre')).toBeNull()
  })
})
