// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  ESPECE_COL_WIDTH_MIN,
  ESPECE_COL_WIDTH_MAX,
  especeTreeNaturalSize,
} from '../treeNaturalSize'

/**
 * Revue navigateur du porteur, 2026-07-29 — *« J'aimerais que l'arbre soit le plus collé au bord
 * possible de l'écran »*, captures à l'appui (`/especes/?repr=tree`).
 *
 * Le défaut mesuré : `naturalWidth` était `depth × 190 + goutttières` — une constante, indépendante
 * du cadre. Sur un cadre panoramique (1149 × 582, ratio 1,97) le contenu sortait quasi CARRÉ
 * (910 × 822, ratio 1,11) ; `computeFitWhole` prenant un `Math.min` sur les deux axes, la HAUTEUR
 * gagnait toujours et il restait ~2/3 de la largeur en vide.
 *
 * Le geste : la largeur de colonne devient la variable d'ajustement du RATIO D'ASPECT — on accorde
 * la forme du contenu à celle du cadre pour que le `min` des deux axes ne laisse plus de vide.
 */

/** Cadre mesuré sur l'écran du porteur (1512 × 982 CSS, cadre de la représentation). */
const CADRE = { frameWidth: 1149, frameHeight: 582 }
/** Gouttières de labels historiques (`TreeTaxonomique.tsx`, story 10-3 R1) — inchangées ici. */
const GOUTTIERES = { gutterLeft: 140, gutterRight: 200, marginTop: 10, marginBottom: 20 }
/** L'arbre au cadrage initial : `treeDepth` = 3 arêtes (Vivant→Règne→Phylum→Classe), ~33 feuilles. */
const CADRAGE_INITIAL = { depth: 3, leafCount: 33 }

describe('especeTreeNaturalSize — le contenu prend la forme de son cadre', () => {
  it('cadre NON mesuré (0×0) → largeur de colonne historique, aucune régression au 1er rendu', () => {
    // ⚠️ Le tout premier rendu (et jsdom, qui n'a ni `clientWidth` ni `ResizeObserver`) passe ici.
    // Aucune décision de forme ne se prend sur une absence de mesure — même patron que
    // `PanZoomZoomContext` par défaut `null`.
    const s = especeTreeNaturalSize({ ...CADRAGE_INITIAL, ...GOUTTIERES, frameWidth: 0, frameHeight: 0 })
    expect(s.colWidth).toBe(ESPECE_COL_WIDTH_MIN)
    expect(s.width).toBe(3 * ESPECE_COL_WIDTH_MIN + 140 + 200) // 910 — la valeur d'avant le geste
    expect(s.height).toBe(33 * 24 + 10 + 20) // 822 — la hauteur ne bouge JAMAIS, elle porte la lisibilité
  })

  it('cadre panoramique → le ratio du contenu rejoint celui du cadre (à 2 % près)', () => {
    const s = especeTreeNaturalSize({ ...CADRAGE_INITIAL, ...GOUTTIERES, ...CADRE })
    const ratioContenu = s.width / s.height
    const ratioCadre = CADRE.frameWidth / CADRE.frameHeight
    expect(ratioContenu).toBeGreaterThan(ratioCadre * 0.98)
    expect(ratioContenu).toBeLessThan(ratioCadre * 1.02)
  })

  it('… et la largeur occupée passe de 33 % à ~94 % du cadre (le vide observé disparaît)', () => {
    // Reproduit `computeFitWhole` : fit = min(usableW/contentW, usableH/contentH), padding 6 %.
    const fitDe = (w: number, h: number) =>
      Math.min((CADRE.frameWidth * 0.94) / w, (CADRE.frameHeight * 0.94) / h)

    const avant = { w: 910, h: 822 } // constantes historiques
    const apres = especeTreeNaturalSize({ ...CADRAGE_INITIAL, ...GOUTTIERES, ...CADRE })

    const partAvant = (avant.w * fitDe(avant.w, avant.h)) / CADRE.frameWidth
    const partApres = (apres.width * fitDe(apres.width, apres.height)) / CADRE.frameWidth

    expect(partAvant).toBeLessThan(0.6) // ~0,53 — le défaut rapporté
    expect(partApres).toBeGreaterThan(0.9) // ~0,94 — collé aux bords, aux 6 % de `fitPadding` près
  })

  it('la HAUTEUR reste pilotée par les seules feuilles — le cadre ne la touche jamais', () => {
    // Le pas vertical porte la lisibilité (anti-chevauchement) : l'accorder au cadre écraserait
    // les labels les uns sur les autres. Seule la largeur est la variable d'ajustement.
    const etroit = especeTreeNaturalSize({ ...CADRAGE_INITIAL, ...GOUTTIERES, frameWidth: 400, frameHeight: 1200 })
    const large = especeTreeNaturalSize({ ...CADRAGE_INITIAL, ...GOUTTIERES, ...CADRE })
    expect(etroit.height).toBe(large.height)
  })

  it('cadre PORTRAIT (plus haut que large) → jamais plus étroit qu’avant le geste', () => {
    const s = especeTreeNaturalSize({ ...CADRAGE_INITIAL, ...GOUTTIERES, frameWidth: 400, frameHeight: 1200 })
    expect(s.colWidth).toBe(ESPECE_COL_WIDTH_MIN)
  })

  it('beaucoup de feuilles (focus sur une grande classe) → la colonne est PLAFONNÉE', () => {
    // Sans plafond, `targetW = height × ratioCadre` filerait à des colonnes de plusieurs milliers
    // de px : l'arbre dégénérerait en fils horizontaux et le `fit` s'effondrerait.
    const s = especeTreeNaturalSize({ depth: 5, leafCount: 400, ...GOUTTIERES, ...CADRE })
    expect(s.colWidth).toBe(ESPECE_COL_WIDTH_MAX)
  })

  it('arbre dégénéré (depth 0) et mesures non finies → jamais de NaN/Infinity', () => {
    const degenere = especeTreeNaturalSize({ depth: 0, leafCount: 1, ...GOUTTIERES, ...CADRE })
    expect(Number.isFinite(degenere.width)).toBe(true)
    expect(Number.isFinite(degenere.height)).toBe(true)
    expect(Number.isFinite(degenere.colWidth)).toBe(true)

    const casse = especeTreeNaturalSize({
      ...CADRAGE_INITIAL,
      ...GOUTTIERES,
      frameWidth: Number.NaN,
      frameHeight: Number.POSITIVE_INFINITY,
    })
    expect(Number.isFinite(casse.width)).toBe(true)
    expect(casse.colWidth).toBe(ESPECE_COL_WIDTH_MIN) // repli sur l'historique, pas sur l'absurde
  })

  it('monotone en largeur de cadre : un cadre plus large ne rétrécit JAMAIS le contenu', () => {
    let precedent = 0
    for (const frameWidth of [400, 700, 1000, 1149, 1600, 2400]) {
      const s = especeTreeNaturalSize({ ...CADRAGE_INITIAL, ...GOUTTIERES, frameWidth, frameHeight: 582 })
      expect(s.width).toBeGreaterThanOrEqual(precedent)
      precedent = s.width
    }
  })
})
