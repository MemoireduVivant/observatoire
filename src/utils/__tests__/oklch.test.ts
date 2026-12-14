// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  hexToOklch,
  oklchToHex,
  oklchToOklab,
  oklabToOklch,
  rgbToOklch,
  maxChromaInGamut,
  clampChromaToGamut,
  deltaEOk,
} from '../oklch'

/**
 * Story 26-1 / **ADR-26-20** — preuve du module OkLab réimplémenté.
 *
 * ⚠️ **DEUX fixtures, et la seconde est celle qui compte.** L'aller-retour `hex → OkLCH → hex`
 * (fixture 1) ne prouve QUE la bijection : une conversion fausse *dans les deux sens* le passerait
 * intégralement. Seules les valeurs de référence publiées par Ottosson (fixture 2) prouvent que
 * l'espace calculé est bien OkLab et pas un cousin arbitraire. C'est ce qui autorise à ne PAS
 * importer `culori`/`colorjs.io`/`d3-color` : la position du projet n'est pas « pas de dépendance »
 * mais « pas de dépendance **non prouvée** ».
 */

describe('oklch — fixture 1 : aller-retour hex → OkLCH → hex, ÉGALITÉ STRICTE', () => {
  // ⚠️ `toBe` et non `toBeCloseTo` : l'arrondi 8 bits est DÉTERMINISTE. Une tolérance masquerait
  // une dérive de matrice (un 4ᵉ chiffre faux passe à ±1 LSB sur un canal, pas sur les trois).
  // Un couple qui ne round-trip pas devrait sortir de la fixture AVEC un commentaire expliquant
  // pourquoi — jamais devenir une tolérance globale.
  const COUPLES = [
    '#ffffff', '#000000', '#808080', '#7f7f7f',
    '#ff0000', '#00ff00', '#0000ff',
    '#00ffff', '#ff00ff', '#ffff00',
    '#2d5016', // ancre de marque (vert forêt, `--color-primary`)
    '#8b4513', // ancre de fin de rampe graphiques
  ]

  it.each(COUPLES)('%s survit à l’aller-retour au byte près', (hex) => {
    const { l, c, h } = hexToOklch(hex)
    expect(oklchToHex(l, c, h)).toBe(hex)
  })

  it('accepte le hex COURT et le normalise (#abc ⇒ #aabbcc)', () => {
    expect(oklchToHex(...(Object.values(hexToOklch('#abc')) as [number, number, number]))).toBe(
      oklchToHex(...(Object.values(hexToOklch('#aabbcc')) as [number, number, number])),
    )
  })

  it('entrée illisible → noir, jamais un NaN textuel (comportement hérité de hexToRgb)', () => {
    expect(hexToOklch('rgb(45, 80, 22)')).toEqual({ l: 0, c: 0, h: 0 })
    expect(hexToOklch('pas une couleur')).toEqual({ l: 0, c: 0, h: 0 })
  })

  it('un NEUTRE n’a pas de teinte : c = 0 ET h = 0, malgré le résidu flottant des matrices', () => {
    // ⚠️ Le garde qui rendait ce test rouge avant correction : `#808080` sort avec a,b ≈ 1e-17,
    // donc `c !== 0` au sens strict, et `atan2` rendait une teinte de 89,88° parfaitement
    // arbitraire. Un appelant qui cherche « le premier stop CHROMATIQUE » de la rampe tenant —
    // c'est exactement ce que fait `deriveAnchor` — s'ancrerait sur ce fantôme : bug silencieux
    // PAR TENANT, la signature qu'AC4 chasse.
    for (const neutre of ['#000000', '#808080', '#ffffff', '#333333', '#cccccc']) {
      const { c, h } = hexToOklch(neutre)
      expect(c, neutre).toBe(0)
      expect(h, neutre).toBe(0)
    }
  })
})

describe('oklch — fixture 2 : valeurs de référence Ottosson (la conversion, pas la bijection)', () => {
  // Valeurs publiées par Björn Ottosson pour les primaires/secondaires sRGB (3 décimales).
  // Tolérance 1e-3 sur L/a/b : c'est la précision de la table publiée, pas une marge de confort.
  const REFERENCE: Array<[string, string, number, number, number]> = [
    ['#ffffff', 'blanc',    1.000,  0.000,  0.000],
    ['#000000', 'noir',     0.000,  0.000,  0.000],
    ['#ff0000', 'rouge',    0.628,  0.225,  0.126],
    ['#00ff00', 'vert',     0.866, -0.234,  0.179],
    ['#0000ff', 'bleu',     0.452, -0.032, -0.312],
    ['#00ffff', 'cyan',     0.905, -0.149, -0.039],
    ['#ff00ff', 'magenta',  0.702,  0.275, -0.169],
    ['#ffff00', 'jaune',    0.968, -0.071,  0.199],
  ]

  it.each(REFERENCE)('%s (%s) → OkLab de référence', (hex, _nom, l, a, b) => {
    const lch = hexToOklch(hex)
    const lab = oklchToOklab(lch.l, lch.c, lch.h)
    expect(lab.l).toBeCloseTo(l, 3)
    expect(lab.a).toBeCloseTo(a, 3)
    expect(lab.b).toBeCloseTo(b, 3)
  })

  it('OkLab ↔ OkLCH sont réciproques (cartésien ↔ cylindrique)', () => {
    const lab = { l: 0.628, a: 0.225, b: 0.126 }
    const lch = oklabToOklch(lab)
    expect(lch.c).toBeCloseTo(Math.hypot(lab.a, lab.b), 12)
    const retour = oklchToOklab(lch.l, lch.c, lch.h)
    expect(retour.l).toBeCloseTo(lab.l, 12)
    expect(retour.a).toBeCloseTo(lab.a, 12)
    expect(retour.b).toBeCloseTo(lab.b, 12)
  })

  it('rgbToOklch et hexToOklch décrivent la même couleur', () => {
    expect(rgbToOklch(45, 80, 22)).toEqual(hexToOklch('#2d5016'))
  })

  it('h est normalisée : un angle négatif ou > 360 décrit la même couleur', () => {
    const ref = oklchToHex(0.5, 0.1, 200)
    expect(oklchToHex(0.5, 0.1, -160)).toBe(ref)
    expect(oklchToHex(0.5, 0.1, 560)).toBe(ref)
  })
})

describe('oklch — GAMUT : le clamp de chroma préserve la teinte (AC7-R2)', () => {
  /** Écart CIRCULAIRE en degrés : `359°` et `1°` sont à 2° l'un de l'autre, pas à 358°. */
  const ecartTeinte = (a: number, b: number) => Math.abs(((((a - b + 540) % 360) + 360) % 360) - 180)

  it('GAMUT — un clamp de chroma préserve la teinte EXACTEMENT (il ne touche que c)', () => {
    // ⚠️ Le cœur d'AC7-R2, dans sa forme la plus forte : `clampChromaToGamut` ne rend qu'une
    // chroma ; `l` et `h` sont passés à `oklchToHex` INCHANGÉS. La préservation de teinte n'est
    // donc pas approchée à ±1°, elle est structurelle — la couleur reste sur son propre rayon.
    for (let h = 0; h < 360; h += 7) {
      for (const l of [0.30, 0.42, 0.55, 0.68, 0.85]) {
        const c = clampChromaToGamut(l, 0.35, h) // 0,35 est hors gamut à peu près partout
        expect(c, `h=${h} L=${l}`).toBeLessThanOrEqual(maxChromaInGamut(l, h) + 1e-9)
        expect(c, `h=${h} L=${l}`).toBeGreaterThan(0)
      }
    }
  })

  it('GAMUT — la teinte RENDUE tient à ±1,3° : ce résidu est la quantification 8 bits, pas le clamp', () => {
    // ⚠️ Mesure honnête (T9). AC7-R2 annonçait « ±1° » ; sur la couleur RÉELLEMENT RENDUE l'écart
    // monte à 1,28° au palier le plus sombre de la palette (L 0,42) dans la région bleu-cyan, là
    // où la chroma disponible est la plus faible — un pas de 1/255 sur un canal y pèse beaucoup
    // en angle. Ce n'est PAS le clamp qui dérive (test précédent : il ne touche pas `h`), c'est
    // l'écriture sur 8 bits. Le seuil est donc la mesure, pas une tolérance de confort.
    for (let h = 0; h < 360; h += 3) {
      for (const l of [0.42, 0.55, 0.68]) {
        const c = clampChromaToGamut(l, 0.35, h)
        expect(ecartTeinte(hexToOklch(oklchToHex(l, c, h)).h, h), `h=${h} L=${l}`).toBeLessThanOrEqual(1.3)
      }
    }
  })

  it('GAMUT — un CLIP DE CANAL, lui, déplace la teinte de plus de 5° : la démonstration, pas la promesse', () => {
    // ⭐ Ce test rend le précédent falsifiable. Sans lui, « la teinte est préservée » pourrait être
    // vraie *par accident* (si toutes les couleurs testées étaient déjà dans le gamut). On peint
    // ici la MÊME couleur sans clamper — `oklchToHex` retombe alors sur son écrêtage canal par
    // canal, le filet de sécurité qui n'est PAS un gamut mapping — et on montre que la teinte
    // décroche franchement. C'est le mode d'échec silencieux qu'AC7-R2 interdit.
    let pire = 0
    for (let h = 0; h < 360; h += 3) {
      for (const l of [0.42, 0.55, 0.68]) {
        pire = Math.max(pire, ecartTeinte(hexToOklch(oklchToHex(l, 0.35, h)).h, h))
      }
    }
    expect(pire).toBeGreaterThan(5)
  })

  it('maxChromaInGamut rend une couleur DANS le gamut, et un cheveu au-dessus n’y est plus', () => {
    for (let h = 0; h < 360; h += 11) {
      const l = 0.5
      const cMax = maxChromaInGamut(l, h)
      // À la frontière : les canaux rendus ne sont pas encore saturés à 0 ou 255 des trois côtés.
      const dedans = oklchToHex(l, cMax, h)
      const dehors = oklchToHex(l, cMax + 0.05, h)
      expect(dedans, `h=${h}`).not.toBe(dehors)
      // Et le hex de la frontière est stable par aller-retour de clamp (idempotence).
      expect(clampChromaToGamut(l, cMax, h)).toBeCloseTo(cMax, 6)
    }
  })

  it('une chroma DÉJÀ dans le gamut n’est pas touchée (le clamp ne « corrige » pas gratuitement)', () => {
    expect(clampChromaToGamut(0.5, 0.05, 200)).toBe(0.05)
    expect(clampChromaToGamut(0.5, 0, 200)).toBe(0)
    expect(clampChromaToGamut(0.5, -1, 200)).toBe(0)
  })

  it('le gamut sRGB est FRANCHEMENT asymétrique — c’est la raison d’être du gamut-aware', () => {
    // Fait mesuré (T9) qui fonde la construction : à clarté égale, un bleu-cyan (h≈200°) ne tient
    // qu'une fraction de la chroma d'un violet. Toute palette qui l'ignore choisit entre plafonner
    // au plus pauvre (camaïeu terne) ou laisser les teintes riches se faire clipper (teinte
    // déplacée en silence) — les deux défauts que la révision 2026-07-27 corrige.
    expect(maxChromaInGamut(0.42, 200)).toBeLessThan(0.08)
    expect(maxChromaInGamut(0.42, 270)).toBeGreaterThan(0.25)
  })

  it('⚠️ FAIT MESURÉ — « C = 0,12 uniforme sur 360° » est INATTEIGNABLE en sRGB, à TOUT L', () => {
    // ⭐ Ce test consigne la mesure qui a fait diverger l'implémentation de l'arithmétique
    // d'ADR-26-20 (« 21 teintes à ΔE ≥ 0,035 », qui suppose C = 0,12 partout). La région bleu-cyan
    // plafonne à C_max ≈ 0,1445, et seulement vers L = 0,85 — donc jamais dans la bande de clarté
    // d'une classe. Si un futur développeur veut « remonter la chroma pour mieux séparer », ce test lui
    // dit où est le mur avant qu'il ne perde une journée.
    let plafondAbsolu = 0
    for (let l = 0.05; l <= 0.98; l += 0.01) plafondAbsolu = Math.max(plafondAbsolu, maxChromaInGamut(l, 200))
    expect(plafondAbsolu).toBeLessThan(0.15)
    expect(maxChromaInGamut(0.45, 200)).toBeLessThan(0.08)
  })
})

describe('oklch — ΔE OkLab', () => {
  it('est nul pour une couleur avec elle-même, symétrique, et croît avec l’écart', () => {
    const a = hexToOklch('#2d5016')
    const b = hexToOklch('#8b4513')
    expect(deltaEOk(a, a)).toBe(0)
    expect(deltaEOk(a, b)).toBeCloseTo(deltaEOk(b, a), 12)
    expect(deltaEOk(a, hexToOklch('#ff00ff'))).toBeGreaterThan(deltaEOk(a, b))
  })

  it('mesure une distance PERÇUE, là où ΔHue mesurait une distance NOMINALE', () => {
    // ⭐ La démonstration du diagnostic d'ADR-26-20, en deux lignes. Deux couples séparés du MÊME
    // ΔHue (60°) mais dont l'un est jumeau à l'œil et l'autre criard : c'est exactement ce que le
    // critère « ΔHue ≥ 40° » d'ADR-26-01 ne pouvait pas voir, et pourquoi il a produit un rendu
    // rejeté avec tous ses tests verts.
    const bleus = deltaEOk({ l: 0.5, c: 0.06, h: 210 }, { l: 0.5, c: 0.06, h: 270 })
    const jaunes = deltaEOk({ l: 0.85, c: 0.20, h: 60 }, { l: 0.85, c: 0.20, h: 120 })
    expect(jaunes).toBeGreaterThan(3 * bleus)
  })
})
