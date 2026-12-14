// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `haloStrokeWidth` / `haloEcranPx` / `largeurTraitEcran` : largeurs de trait exprimées en unités
 * UTILISATEUR sous le `scale()` du viewport (story `backlog-halo-labels-zoom-trois-moteurs`, D1, D2,
 * D5, AC7).
 *
 * Ce que ces tests ne prouvent PAS : que le moteur peint la largeur voulue. Ça, c'est le harnais à
 * trois moteurs (`e2e/halo/`). Ici on verrouille l'arithmétique et sa cohérence avec la police.
 */
import { describe, it, expect } from 'vitest'
import {
  haloEcranPx,
  haloStrokeWidth,
  largeurTraitEcran,
  LABEL_HALO_RATIO,
  LABEL_HALO_WIDTH,
  LABEL_HALO_WIDTH_MIN,
} from '@/lib/especes/segmentPaint'
import { especeTreeLabelFontSize, MAX_FONT_SCREEN, MIN_FONT_SCREEN } from '@/lib/especes/labelFit'

const ECHELLES = [0.15, 0.2, 0.36, 0.5, 0.72, 1, 1.1, 2, 4, 5.64, 8, 16]

describe('largeurTraitEcran, une largeur d’écran, en unités utilisateur', () => {
  it('divise par le scale : à l’écran, le trait garde sa largeur à toute échelle', () => {
    for (const s of ECHELLES) expect(largeurTraitEcran(1, s) * s).toBeCloseTo(1, 10)
  })

  it('scale non fini ou ≤ 0 ⇒ la largeur d’écran telle quelle (jamais NaN ni Infinity dans le DOM)', () => {
    for (const s of [0, -1, NaN, Infinity, -Infinity]) expect(largeurTraitEcran(2.5, s)).toBe(2.5)
  })
})

describe('haloEcranPx, D5 : proportionnel à la police écran, borné', () => {
  it('les bornes sont celles de la décision D5', () => {
    expect(LABEL_HALO_WIDTH_MIN).toBe(2)
    expect(LABEL_HALO_WIDTH).toBe(4)
    expect(LABEL_HALO_RATIO).toBeGreaterThan(0)
  })

  it('proportionnel entre les bornes', () => {
    const police = (LABEL_HALO_WIDTH_MIN + LABEL_HALO_WIDTH) / 2 / LABEL_HALO_RATIO
    expect(haloEcranPx(police)).toBeCloseTo(LABEL_HALO_RATIO * police, 10)
  })

  it('jamais sous le plancher, jamais au-dessus du plafond', () => {
    for (const police of [0.5, 2.95, MIN_FONT_SCREEN, 10, MAX_FONT_SCREEN, 40, 200]) {
      const h = haloEcranPx(police)
      expect(h).toBeGreaterThanOrEqual(LABEL_HALO_WIDTH_MIN)
      expect(h).toBeLessThanOrEqual(LABEL_HALO_WIDTH)
    }
  })

  it('police invalide ⇒ plancher (le label ne sera pas lisible de toute façon ; pas de NaN)', () => {
    for (const police of [0, -3, NaN, Infinity]) expect(haloEcranPx(police)).toBe(LABEL_HALO_WIDTH_MIN)
  })

  it('le halo d’une police au plancher de lisibilité ne dépasse pas le tiers de sa hauteur', () => {
    // Argument des contre-formes (`segmentPaint.ts`) : sur une police de 7 px les boucles du e/a/o
    // font 2 à 3 px ; un halo de 4 px les bouche. D-D : c'est ce qui noyait les lettres au fit dense.
    expect(haloEcranPx(MIN_FONT_SCREEN)).toBeLessThanOrEqual(MIN_FONT_SCREEN / 3)
  })
})

describe('haloStrokeWidth, cohérence avec la police de l’Arbre au MÊME scale', () => {
  it('à l’écran, le halo vaut `haloEcranPx(police écran)` à toute échelle', () => {
    for (const s of ECHELLES) {
      const policeEcran = especeTreeLabelFontSize(s) * s
      expect(haloStrokeWidth(s, policeEcran) * s).toBeCloseTo(haloEcranPx(policeEcran), 10)
    }
  })

  it('le ratio halo / police (en unités utilisateur) ne dépend du scale que par les bornes', () => {
    // Même `scale` pour la police et le halo ⇒ ils grossissent ENSEMBLE pendant la transition CSS
    // de 120 ms et atterrissent justes ensemble (D1). Hors bornes, le ratio est exactement D5.
    for (const s of ECHELLES) {
      const fontUser = especeTreeLabelFontSize(s)
      const policeEcran = fontUser * s
      const ratio = haloStrokeWidth(s, policeEcran) / fontUser
      const brut = LABEL_HALO_RATIO * policeEcran
      if (brut > LABEL_HALO_WIDTH_MIN && brut < LABEL_HALO_WIDTH) expect(ratio).toBeCloseTo(LABEL_HALO_RATIO, 10)
      else expect(ratio * policeEcran).toBeCloseTo(brut < LABEL_HALO_WIDTH_MIN ? LABEL_HALO_WIDTH_MIN : LABEL_HALO_WIDTH, 10)
    }
  })

  it('au plancher DEFAULT_MIN_SCALE (police 2,95 px), le halo est au plancher : 2 px, pas 4', () => {
    const s = 0.15
    expect(especeTreeLabelFontSize(s) * s).toBeCloseTo(2.952, 2)
    expect(haloStrokeWidth(s, especeTreeLabelFontSize(s) * s) * s).toBeCloseTo(LABEL_HALO_WIDTH_MIN, 10)
  })

  it('export (hors viewport, scale de contexte = 1) : une largeur d’écran, pas 4 / 0,15 = 27 unités', () => {
    expect(haloStrokeWidth(1, MAX_FONT_SCREEN)).toBeLessThanOrEqual(LABEL_HALO_WIDTH)
  })
})
