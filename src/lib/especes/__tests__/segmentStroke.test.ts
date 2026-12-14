// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-2 — poids du contour de repos (module pur `segmentStroke`).
 *
 * ⚠️ Ce que ce fichier NE prouve PAS : que le peigne du dernier niveau « lit comme une trame ».
 * Cette appréciation est visuelle, elle appartient à la revue navigateur (AC5b (iii)) — fabriquer
 * ici un test qui simule un rendu ne testerait que le simulacre. Ce qui EST prouvé : les trois
 * régimes du fondu, sa monotonie, et l'absence de palier (un seuil franc recréerait au point de
 * bascule la frontière visible que le fondu cherche justement à dissoudre).
 */
import { describe, it, expect } from 'vitest'
import { SEGMENT_STROKE_WIDTH, SEGMENT_STROKE_DARKEN, FADE_FULL, FADE_ZERO, strokeFadeForSize } from '../segmentStroke'

describe('SEGMENT_STROKE_WIDTH', () => {
  it('vaut ~1 px (ADR-26-02) et reste la source UNIQUE de largeur des 4 reprs à pavage', () => {
    expect(SEGMENT_STROKE_WIDTH).toBe(1)
  })
})

describe('SEGMENT_STROKE_DARKEN', () => {
  it('vaut 0.6 — le facteur que les 4 reprs partagent, donc le point exact où la parité se romprait', () => {
    // ⚠️ Ce n'est pas un test de valeur esthétique : `0.6` est la définition de la parité
    // d'ADR-26-02. Les deux reprs Nivo le passent au modifier `['darker', k]`, les deux reprs SVG à
    // `darkenHex(fill, k)`. Le changer d'un seul côté ne casse RIEN de visible en test (les reprs
    // Nivo n'ont aucune assertion de bordure) — d'où la constante unique, et cette ligne qui force
    // à réviser la fixture de `colors.test.ts` en même temps.
    expect(SEGMENT_STROKE_DARKEN).toBe(0.6)
  })
})

describe('strokeFadeForSize — les 3 régimes', () => {
  it('taille écran ≥ FADE_FULL → contour à pleine opacité', () => {
    expect(strokeFadeForSize(FADE_FULL)).toBe(1)
    expect(strokeFadeForSize(FADE_FULL + 0.1)).toBe(1)
    expect(strokeFadeForSize(400)).toBe(1)
  })

  it('taille écran ≤ FADE_ZERO → aucun contour', () => {
    expect(strokeFadeForSize(FADE_ZERO)).toBe(0)
    expect(strokeFadeForSize(FADE_ZERO - 0.1)).toBe(0)
    expect(strokeFadeForSize(0)).toBe(0)
    expect(strokeFadeForSize(-5)).toBe(0) // dimension dégénérée (rect écrasé) → pas de NaN
  })

  it('entre les deux → strictement entre 0 et 1 (pas de palier déguisé)', () => {
    const milieu = (FADE_ZERO + FADE_FULL) / 2
    const v = strokeFadeForSize(milieu)
    expect(v).toBeGreaterThan(0)
    expect(v).toBeLessThan(1)
    expect(v).toBeCloseTo(0.5, 6) // interpolation LINÉAIRE : le milieu vaut la moitié
  })

  it('monotone croissant sur tout le domaine', () => {
    // Trié À PARTIR des seuils : les valeurs de `FADE_ZERO`/`FADE_FULL` sont des réglages d'écran,
    // elles bougeront encore. Une liste écrite en dur redeviendrait non triée à leur prochain
    // ajustement et ferait rougir la monotonie pour une raison qui n'a rien à voir avec elle.
    const echantillons = [0, 0.5, 1, FADE_ZERO, 2, 3, 4, 5, FADE_FULL, 8, 40].sort((a, b) => a - b)
    const valeurs = echantillons.map(strokeFadeForSize)
    for (let i = 1; i < valeurs.length; i++) {
      expect(valeurs[i]).toBeGreaterThanOrEqual(valeurs[i - 1])
    }
  })

  it('les seuils sont ordonnés et la sortie reste dans [0,1]', () => {
    expect(FADE_ZERO).toBeLessThan(FADE_FULL)
    for (const px of [-1, 0, 1, 2, 3, 6, 100, Number.MAX_SAFE_INTEGER]) {
      const v = strokeFadeForSize(px)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })

  it('entrée non finie → 0 (NaN de dimension ne doit jamais fuiter dans un attribut SVG)', () => {
    expect(strokeFadeForSize(NaN)).toBe(0)
    expect(strokeFadeForSize(-Infinity)).toBe(0)
    expect(strokeFadeForSize(Infinity)).toBe(1) // borne haute : c'est un segment immense, pas un bug
  })

  it('`undefined` d’un appelant JS non typé → 0, pas NaN', () => {
    // ⚠️ Le garde naïf `Number.isNaN(x)` NE couvre PAS ce cas (`Number.isNaN(undefined) === false`) :
    // `undefined` traversait les deux comparaisons et ressortait en `NaN` par l'interpolation, donc
    // dans `stroke-opacity="NaN"`. Ce module est exporté publiquement — le contrat vaut aussi pour
    // les appelants que TypeScript ne surveille pas (un `PanZoomScaleContext` à `undefined` suffit).
    expect(strokeFadeForSize(undefined as unknown as number)).toBe(0)
    expect(strokeFadeForSize(null as unknown as number)).toBe(0)
  })
})
