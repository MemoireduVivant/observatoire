// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-mobile-1 (D5, AC6) — `tronquerAuMot`, la coupure du titre du tenant dans
 * l'en-tête étroit des accueils. Fonction pure : la mesure est injectée (`tient`), donc ces
 * tests décrivent la RÈGLE sans navigateur. La preuve géométrique (deux lignes à 360 et 390)
 * vit dans `e2e/mobile/accueils-deux-cadres-backlog-mobile-1.spec.ts`.
 */
import { describe, it, expect } from 'vitest'
import { tronquerAuMot, insecabiliser, TRAIT_UNION_INSECABLE } from '../titreAuMot'

/** Mesure factice : un texte « tient » s'il ne dépasse pas `max` caractères. */
const tientEn = (max: number) => (t: string) => t.length <= max

describe('insecabiliser', () => {
  it('rend les traits d’union insécables : un mot composé compte pour UN mot', () => {
    expect(insecabiliser('Hauts-de-France')).toBe(
      `Hauts${TRAIT_UNION_INSECABLE}de${TRAIT_UNION_INSECABLE}France`,
    )
  })

  it('normalise les espaces multiples et les bords', () => {
    expect(insecabiliser('  Observatoire   du  vivant ')).toBe('Observatoire du vivant')
  })
})

describe('tronquerAuMot', () => {
  const LONG = 'Observatoire de la biodiversité des Hauts-de-France'

  it('un titre qui tient est rendu entier (traits d’union insécables)', () => {
    expect(tronquerAuMot('Observatoire au territoire', tientEn(100))).toBe(
      'Observatoire au territoire',
    )
    expect(tronquerAuMot(LONG, tientEn(100))).toBe(insecabiliser(LONG))
  })

  it('un titre trop long est coupé ENTRE deux mots, suivi de « … »', () => {
    const r = tronquerAuMot(LONG, tientEn(40))
    expect(r).toBe('Observatoire de la biodiversité des…')
    expect(r.length).toBeLessThanOrEqual(40)
  })

  it('jamais « Hauts-de-… » : le mot composé part en entier ou pas du tout', () => {
    // 45 caractères laisseraient passer « …des Hauts-de-… » avec une coupure au trait d'union.
    for (let max = 10; max < LONG.length; max++) {
      const r = tronquerAuMot(LONG, tientEn(max))
      expect(r, `à ${max} caractères`).not.toMatch(/Hauts[-‑]de[-‑]?…$/)
      expect(r, `à ${max} caractères`).not.toMatch(/Hauts[-‑]…$/)
    }
  })

  it('prend le PLUS LONG préfixe qui tient, pas le premier', () => {
    expect(tronquerAuMot('un deux trois quatre cinq', tientEn(15))).toBe('un deux trois…')
  })

  it('un mot unique trop long est rendu tel quel : aucune coupure possible entre deux mots', () => {
    // Le filet CSS (`line-clamp-2`) prend le relais ; la fonction ne coupe jamais DANS un mot.
    expect(tronquerAuMot('Anticonstitutionnellement', tientEn(5))).toBe('Anticonstitutionnellement')
  })

  it('premier mot seul trop long parmi plusieurs : premier mot suivi de « … »', () => {
    expect(tronquerAuMot('Anticonstitutionnellement dit', tientEn(5))).toBe(
      'Anticonstitutionnellement…',
    )
  })

  it('chaîne vide ou blanche : chaîne vide, sans appeler la mesure', () => {
    let appels = 0
    const tient = () => {
      appels++
      return true
    }
    expect(tronquerAuMot('', tient)).toBe('')
    expect(tronquerAuMot('   ', tient)).toBe('')
    expect(appels).toBe(0)
  })

  it('les titres réels de biodivhdf, coupés au mot quand la place manque', () => {
    for (const titre of [
      'Observatoire Hauts-de-France au territoire',
      "Observatoire Hauts-de-France à l'espèce",
    ]) {
      for (let max = 14; max < titre.length; max++) {
        const r = tronquerAuMot(titre, tientEn(max))
        expect(r.endsWith('…')).toBe(true)
        // Le préfixe sans « … » est une suite de MOTS ENTIERS du titre.
        const prefixe = r.slice(0, -1)
        expect(insecabiliser(titre).startsWith(prefixe + ' ')).toBe(true)
      }
    }
  })
})
