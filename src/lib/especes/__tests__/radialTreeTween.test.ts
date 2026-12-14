// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T9 / AC-R14) — l'interpolation du dépliage, en fonctions pures.
 *
 * Le test central est celui du plus court arc : c'est la seule propriété dont la violation est
 * **invisible dans le code et spectaculaire à l'écran**.
 */
import { describe, it, expect } from 'vitest'
import { lerpAngle, easeOutCubic, tweenRadial, type TweenNode } from '../radialTreeTween'

const TAU = Math.PI * 2

describe('lerpAngle — ⭐ TOUJOURS par le plus court arc', () => {
  it('interpole normalement à l’intérieur d’un tour', () => {
    expect(lerpAngle(0, Math.PI, 0.5)).toBeCloseTo(Math.PI / 2, 6)
  })

  it('⭐ 350° → 10° passe par 0°, PAS par 340° à l’envers', () => {
    const a = (350 / 180) * Math.PI
    const b = (10 / 180) * Math.PI
    const milieu = (lerpAngle(a, b, 0.5) * 180) / Math.PI
    // Le passage court traverse 0° ; le long passerait par 180°.
    expect(milieu === 0 || milieu > 359 || milieu < 1).toBe(true)
  })

  it('bornes exactes : t=0 rend le départ, t=1 rend l’arrivée', () => {
    expect(lerpAngle(1, 2, 0)).toBeCloseTo(1, 6)
    expect(lerpAngle(1, 2, 1)).toBeCloseTo(2, 6)
  })

  it('le résultat reste TOUJOURS dans [0, 2π) — la convention partagée avec `arcPath`', () => {
    for (let i = 0; i <= 20; i++) {
      for (const [a, b] of [[0.1, 6.0], [6.0, 0.1], [3, 3], [0, TAU]] as const) {
        const v = lerpAngle(a, b, i / 20)
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThan(TAU + 1e-9)
      }
    }
  })
})

describe('easeOutCubic', () => {
  it('départ franc, arrivée douce, bornes exactes', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5) // le gros du chemin est fait tôt
  })

  it('clampe hors de [0,1] au lieu de diverger', () => {
    expect(easeOutCubic(-5)).toBe(0)
    expect(easeOutCubic(9)).toBe(1)
  })
})

describe('tweenRadial — les nouveaux nœuds naissent SUR LEUR PARENT', () => {
  const depuis: TweenNode[] = [
    { id: 'A', angle: 1, radius: 100 },
    { id: 'A/B', angle: 1.2, radius: 200 },
  ]

  it('⭐ un nœud APPARU part de son ancêtre le plus proche, jamais du centre', () => {
    // Faire naître une branche au centre la ferait traverser tout le dessin pour rejoindre sa place.
    const vers: TweenNode[] = [...depuis, { id: 'A/B/C', angle: 1.3, radius: 300 }]
    const [, , nouveau] = tweenRadial(depuis, vers, 0.01)
    expect(nouveau.radius).toBeGreaterThan(190) // parti de `A/B` (200), pas de 0
    expect(nouveau.angle).toBeCloseTo(1.2, 1)
  })

  it('remonte PLUSIEURS crans si l’ancêtre direct est absent lui aussi', () => {
    const vers: TweenNode[] = [depuis[0], { id: 'A/X/Y', angle: 2, radius: 300 }]
    const [, profond] = tweenRadial(depuis, vers, 0.01)
    // ⚠️ Pas d'égalité stricte : `easeOutCubic(0,01) ≈ 0,03`, le nœud a donc déjà avancé de ~6 px.
    // Ce qui compte est qu'il parte de `A` (rayon 100) et non du centre ni de sa cible (300).
    expect(profond.radius).toBeGreaterThan(100)
    expect(profond.radius).toBeLessThan(120)
  })

  it('un nœud sans aucun ancêtre connu est rendu À SA PLACE (aucun mouvement inventé)', () => {
    const [seul] = tweenRadial(depuis, [{ id: 'Z', angle: 4, radius: 300 }], 0.5)
    expect(seul).toEqual({ id: 'Z', angle: 4, radius: 300 })
  })

  it('t ≥ 1 rend la cible TELLE QUELLE (aucune allocation en régime permanent)', () => {
    const vers: TweenNode[] = [{ id: 'A', angle: 5, radius: 50 }]
    expect(tweenRadial(depuis, vers, 1)).toBe(vers)
    expect(tweenRadial([], vers, 0.5)).toBe(vers)
  })

  it('conserve l’ORDRE et la cardinalité de la cible (les clés React ne bougent pas)', () => {
    const vers: TweenNode[] = [...depuis, { id: 'A/B/C', angle: 1.3, radius: 300 }]
    expect(tweenRadial(depuis, vers, 0.4).map((n) => n.id)).toEqual(['A', 'A/B', 'A/B/C'])
  })
})
