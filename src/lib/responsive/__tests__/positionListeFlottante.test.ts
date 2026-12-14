// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC1 de la story backlog-smartphone-6 : le noyau pur de position des listes flottantes.
 *
 * ⚠️ Les valeurs attendues sont calculées À LA MAIN dans les commentaires, jamais recalculées par
 * la fonction testée. Champ de 36 px de haut, écart de 4, plancher de 120.
 */
import { describe, expect, it } from 'vitest'
import {
  calculerPositionListe,
  memePosition,
  positionInitiale,
  styleDePosition,
  type VueVisible,
} from '../positionListeFlottante'

/** Ancre d'un champ de 36 px de haut, 280 de large, à 20 px du bord gauche. */
const champ = (top: number, left = 20, width = 280) => ({ top, bottom: top + 36, left, width })
/** La vue sans clavier : tout le viewport de mise en page. */
const fenetre = (h: number, w = 1280): VueVisible => ({ haut: 0, bas: h, gauche: 0, droite: w })

describe('sans clavier : le calcul de ChoroplethTaxoSearch avant la story (hauteurMax 320)', () => {
  const opts = { hauteurMax: 320 }
  it.each([
    // dessous = 800 − 136 − 4 = 660 ≥ 320 ⇒ bas ; top = 136 + 4 ; hauteur min(320, 656)
    ['écran de 800, champ en haut', 800, 100, { top: 140, maxHeight: 320, versLeHaut: false }],
    // dessous = 800 − 436 − 4 = 360 ≥ 320 ⇒ bas ; top = 440 ; hauteur min(320, 356)
    ['écran de 800, champ au milieu', 800, 400, { top: 440, maxHeight: 320, versLeHaut: false }],
    // dessous = 60 < 320, dessus = 696 > 60 ⇒ haut ; top = 700 − 4 ; hauteur min(320, 692)
    ['écran de 800, champ en bas', 800, 700, { top: 696, maxHeight: 320, versLeHaut: true }],
    // dessous = 400 − 56 − 4 = 340 ≥ 320 ⇒ bas ; top = 60 ; hauteur min(320, 336)
    ['viewport de 400, champ en haut', 400, 20, { top: 60, maxHeight: 320, versLeHaut: false }],
    // dessous = 400 − 216 − 4 = 180 < 320, dessus = 176, pas mieux ⇒ bas ; hauteur 180 − 4
    ['viewport de 400, champ au milieu', 400, 180, { top: 220, maxHeight: 176, versLeHaut: false }],
    // dessous = 60, dessus = 296 ⇒ haut ; top = 296 ; hauteur 296 − 4
    ['viewport de 400, champ en bas', 400, 300, { top: 296, maxHeight: 292, versLeHaut: true }],
  ])('%s', (_, h, top, attendu) => {
    const p = calculerPositionListe(champ(top), fenetre(h), opts)
    expect(p).toMatchObject({ ...attendu, left: 20, width: 280 })
  })
})

describe('clavier ouvert : la vue se réduit à 450 sur 820', () => {
  const clavier: VueVisible = { haut: 0, bas: 450, gauche: 0, droite: 1180 }

  it('un champ à 380 ouvre vers le haut, là où la fenêtre l\'ouvrait sous le clavier', () => {
    // Avant (vue = fenêtre de 820) : dessous = 820 − 416 − 4 = 400 ≥ 320 ⇒ bas, top = 420,
    // donc sous le bord du clavier (450) : 30 px visibles.
    expect(calculerPositionListe(champ(380), fenetre(820, 1180), { hauteurMax: 320 })).toMatchObject({ top: 420, versLeHaut: false })
    // Vue réelle : dessous = 450 − 416 − 4 = 30, dessus = 380 − 4 = 376 ⇒ haut, top = 376.
    expect(calculerPositionListe(champ(380), clavier, { hauteurMax: 320 })).toMatchObject({ top: 376, maxHeight: 320, versLeHaut: true })
  })

  it('la hauteur est bornée à la place au-dessus', () => {
    // hauteurMax 500 : dessus = 376 ⇒ hauteur 376 − 4 = 372, pas 500.
    const p = calculerPositionListe(champ(380), clavier, { hauteurMax: 500 })
    expect(p).toMatchObject({ top: 376, maxHeight: 372, versLeHaut: true })
    expect(p.top - p.maxHeight).toBeGreaterThanOrEqual(0)
  })
})

describe('vue décalée (iOS a fait défiler le viewport visuel de 120)', () => {
  const decalee: VueVisible = { haut: 120, bas: 570, gauche: 0, droite: 1180 }

  it('la liste ne monte jamais au-dessus du haut visible', () => {
    // dessous = 570 − 486 − 4 = 80, dessus = 450 − 120 − 4 = 326 ⇒ haut ; hauteur min(400, 322).
    const p = calculerPositionListe(champ(450), decalee, { hauteurMax: 400 })
    expect(p).toMatchObject({ top: 446, maxHeight: 322, versLeHaut: true })
    // Bord haut de la liste : 446 − 322 = 124 ≥ 120.
    expect(p.top - p.maxHeight).toBe(124)
    // Sans le décalage (haut = 0), la même liste montait à 446 − 400 = 46, donc hors de la vue.
    const ignoree = calculerPositionListe(champ(450), { ...decalee, haut: 0 }, { hauteurMax: 400 })
    expect(ignoree.top - ignoree.maxHeight).toBe(46)
  })
})

describe('largeur', () => {
  it('sans largeur minimale : la largeur du champ, jamais bornée', () => {
    expect(calculerPositionListe(champ(100, 1100, 200), fenetre(800), { hauteurMax: 320 }).width).toBe(200)
  })
  it('avec largeur minimale : élargie, puis bornée à droite − 16', () => {
    // Champ à gauche : max(200, 320) = 320, place à droite 1280 − 20 − 16 = 1244.
    expect(calculerPositionListe(champ(100, 20, 200), fenetre(800), { hauteurMax: 320, largeurMin: 320 }).width).toBe(320)
    // Champ à 800 dans une vue de 1024 : 1024 − 800 − 16 = 208.
    expect(calculerPositionListe(champ(100, 800, 200), fenetre(800, 1024), { hauteurMax: 320, largeurMin: 320 }).width).toBe(208)
    // Vue réduite à droite (zoom) : droite = 900 ⇒ 900 − 600 − 16 = 284.
    const zoom: VueVisible = { haut: 0, bas: 800, gauche: 300, droite: 900 }
    expect(calculerPositionListe(champ(100, 600, 200), zoom, { hauteurMax: 320, largeurMin: 320 }).width).toBe(284)
  })
  it('jamais plus étroite que le champ, même collé au bord droit (jamais négative)', () => {
    // 1024 − 950 − 16 = 58 < 200 : la liste garde la largeur du champ.
    expect(calculerPositionListe(champ(100, 950, 200), fenetre(800, 1024), { hauteurMax: 320, largeurMin: 320 }).width).toBe(200)
    expect(calculerPositionListe(champ(100, 1100, 200), fenetre(800, 1024), { hauteurMax: 320, largeurMin: 320 }).width).toBe(200)
  })
})

describe('plancher', () => {
  it('120 quand aucun côté n\'a la place', () => {
    // Vue de 200 : dessous = 200 − 126 − 4 = 70, dessus = 86 ⇒ haut ; 86 − 4 = 82 < 120.
    const p = calculerPositionListe(champ(90), fenetre(200), { hauteurMax: 320 })
    expect(p).toMatchObject({ top: 86, maxHeight: 120, place: 120, versLeHaut: true })
  })
})

describe('place : la hauteur visible sans plafond', () => {
  it('ample, elle dépasse hauteurMax (la boîte n\'est pas réduite)', () => {
    // dessous = 800 − 136 − 4 = 660 ; place = 656.
    expect(calculerPositionListe(champ(100), fenetre(800), { hauteurMax: 320 }).place).toBe(656)
  })
})

describe('styleDePosition', () => {
  it('vers le bas : top, sans transform', () => {
    const s = styleDePosition({ top: 140, left: 20, width: 280, maxHeight: 320, place: 656, versLeHaut: false })
    expect(s).toEqual({ position: 'fixed', top: 140, left: 20, width: 280 })
    expect('transform' in s).toBe(false)
    expect('bottom' in s).toBe(false)
  })
  it('vers le haut : top et translateY(-100%), jamais bottom', () => {
    const s = styleDePosition({ top: 696, left: 20, width: 280, maxHeight: 320, place: 692, versLeHaut: true })
    expect(s).toEqual({ position: 'fixed', top: 696, left: 20, width: 280, transform: 'translateY(-100%)' })
  })
})

describe('memePosition', () => {
  it('égale champ à champ, différente au moindre champ', () => {
    const a = positionInitiale(320)
    expect(memePosition(a, { ...a })).toBe(true)
    for (const k of ['top', 'left', 'width', 'maxHeight', 'place'] as const) {
      expect(memePosition(a, { ...a, [k]: a[k] + 1 })).toBe(false)
    }
    expect(memePosition(a, { ...a, versLeHaut: true })).toBe(false)
  })
})
