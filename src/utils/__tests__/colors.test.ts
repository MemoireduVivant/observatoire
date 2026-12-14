// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { getContrastTextColor, hexToRgb, deriveBackgroundRamp, hexToHsl, hslToHex, darkenHex } from '../colors'

describe('getContrastTextColor', () => {
  it('retourne blanc sur un fond très sombre', () => {
    expect(getContrastTextColor('#000000')).toBe('#ffffff')
    expect(getContrastTextColor('#1a3d0f')).toBe('#ffffff') // vert très foncé
    expect(getContrastTextColor('#2d5016')).toBe('#ffffff') // vert foncé principal
  })

  it('retourne la couleur sombre sur un fond très clair', () => {
    expect(getContrastTextColor('#ffffff')).toBe('#1a1a1a')
    expect(getContrastTextColor('#c8f0c8')).toBe('#1a1a1a') // vert pastel
    expect(getContrastTextColor('#b8e6b8')).toBe('#1a1a1a') // vert très clair
  })

  it('bascule autour du seuil WCAG (luminance ~0.179)', () => {
    // #808080 → luminance ≈ 0.216 (au-dessus du seuil → texte sombre)
    expect(getContrastTextColor('#808080')).toBe('#1a1a1a')
    // #737373 → luminance ≈ 0.171 (en dessous du seuil → texte blanc)
    expect(getContrastTextColor('#737373')).toBe('#ffffff')
  })

  it('gère les verts intermédiaires de la palette', () => {
    expect(getContrastTextColor('#4a7c59')).toBe('#ffffff') // vert mousse → sombre
    expect(getContrastTextColor('#8fbc8f')).toBe('#1a1a1a') // vert gris clair → lisible
    expect(getContrastTextColor('#9acd32')).toBe('#1a1a1a') // vert jaune → lisible
  })
})

// ─── hexToRgb ─────────────────────────────────────────────────────────────────

describe('hexToRgb', () => {
  it('convertit le noir', () => {
    expect(hexToRgb('#000000')).toEqual({ r: 0, g: 0, b: 0 })
  })

  it('convertit le blanc', () => {
    expect(hexToRgb('#ffffff')).toEqual({ r: 255, g: 255, b: 255 })
  })

  it('convertit le vert forêt', () => {
    expect(hexToRgb('#2d5016')).toEqual({ r: 45, g: 80, b: 22 })
  })

  it('retourne {0,0,0} pour une valeur invalide', () => {
    expect(hexToRgb('invalid')).toEqual({ r: 0, g: 0, b: 0 })
  })
})

// ─── deriveBackgroundRamp ─────────────────────────────────────────────────────

describe('deriveBackgroundRamp', () => {
  it('retourne un tableau de 3 chaînes hex valides', () => {
    const ramp = deriveBackgroundRamp(['#2d5016', '#4a7c59'])
    expect(ramp).toHaveLength(3)
    for (const color of ramp) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  it('les couleurs sont plus claires que la couleur de base', () => {
    const base = '#2d5016'
    const ramp = deriveBackgroundRamp([base])
    const { r: br, g: bg, b: bb } = hexToRgb(base)
    for (const color of ramp) {
      const { r, g, b } = hexToRgb(color)
      // Chaque composante doit être >= à la couleur de base (mélange avec blanc)
      expect(r).toBeGreaterThanOrEqual(br)
      expect(g).toBeGreaterThanOrEqual(bg)
      expect(b).toBeGreaterThanOrEqual(bb)
    }
  })

  it('retourne des teintes de plus en plus claires', () => {
    const ramp = deriveBackgroundRamp(['#2d5016', '#4a7c59'])
    const luminances = ramp.map((c) => {
      const { r, g, b } = hexToRgb(c)
      return (r + g + b) / 3
    })
    // Chaque teinte doit être plus claire que la précédente
    expect(luminances[1]).toBeGreaterThan(luminances[0])
    expect(luminances[2]).toBeGreaterThan(luminances[1])
  })

  it('fonctionne avec une rampe à un seul élément', () => {
    const ramp = deriveBackgroundRamp(['#ff0000'])
    expect(ramp).toHaveLength(3)
    for (const color of ramp) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  it('fonctionne avec une rampe vide (utilise le fallback)', () => {
    const ramp = deriveBackgroundRamp([])
    expect(ramp).toHaveLength(3)
    for (const color of ramp) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })
})

// ─── hexToHsl / hslToHex (story 26-1) ─────────────────────────────────────────
//
// Convention verrouillée ici : `h` en DEGRÉS `[0,360)`, `s`/`l` en `[0,1]`. C'est celle de la
// copie privée `toHsl` qui vivait dans `useChartRamp.test.ts` — cette paire la REMPLACE (une
// seule implémentation, importée des deux côtés : deux copies divergeraient en silence, et le
// garde ANTI-BOUE mesurerait alors une saturation que le rendu n'utilise pas).

describe('hexToHsl', () => {
  it('gris purs → s = 0, h = 0 (aucune teinte définie)', () => {
    expect(hexToHsl('#000000')).toEqual({ h: 0, s: 0, l: 0 })
    expect(hexToHsl('#ffffff')).toEqual({ h: 0, s: 0, l: 1 })
    const gris = hexToHsl('#808080')
    expect(gris.s).toBe(0)
    expect(gris.l).toBeCloseTo(0.502, 2)
  })

  it('primaires → teintes canoniques 0 / 120 / 240°', () => {
    expect(hexToHsl('#ff0000').h).toBeCloseTo(0, 5)
    expect(hexToHsl('#00ff00').h).toBeCloseTo(120, 5)
    expect(hexToHsl('#0000ff').h).toBeCloseTo(240, 5)
    for (const c of ['#ff0000', '#00ff00', '#0000ff']) {
      expect(hexToHsl(c).s).toBeCloseTo(1, 5)
      expect(hexToHsl(c).l).toBeCloseTo(0.5, 5)
    }
  })

  it('teinte toujours dans [0,360) — y compris le magenta (branche `g < b`)', () => {
    // #ff00ff : max = r, g < b → la branche `+6` du calcul. Sans elle, h serait négative.
    expect(hexToHsl('#ff00ff').h).toBeCloseTo(300, 5)
    for (const c of ['#ff0000', '#ff00ff', '#00ffff', '#2d5016', '#c9512a']) {
      const { h } = hexToHsl(c)
      expect(h).toBeGreaterThanOrEqual(0)
      expect(h).toBeLessThan(360)
    }
  })

  it('accepte les entrées `rgb(...)` et retombe sur le noir pour une valeur invalide (via hexToRgb)', () => {
    expect(hexToHsl('rgb(255, 0, 0)').h).toBeCloseTo(0, 5)
    expect(hexToHsl('invalid')).toEqual({ h: 0, s: 0, l: 0 })
  })
})

describe('hslToHex', () => {
  it('sortie TOUJOURS un hex #rrggbb valide, y compris aux bornes et hors bornes', () => {
    const cas: Array<[number, number, number]> = [
      [0, 0, 0], [359.9, 1, 1], [180, 0.5, 0.5],
      [-45, 0.5, 0.5],   // teinte négative → normalisée modulo 360
      [720, 0.5, 0.5],   // teinte > 360 → normalisée
      [120, 1.5, -0.2],  // s/l hors [0,1] → clampés
    ]
    for (const [h, s, l] of cas) {
      expect(hslToHex(h, s, l)).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('couvre les 6 sextants de la roue (aucun trou de branche)', () => {
    const attendu: Array<[number, string]> = [
      [0, '#ff0000'], [60, '#ffff00'], [120, '#00ff00'],
      [180, '#00ffff'], [240, '#0000ff'], [300, '#ff00ff'],
    ]
    for (const [h, hex] of attendu) {
      expect(hslToHex(h, 1, 0.5)).toBe(hex)
    }
  })

  it('s = 0 → gris neutre quelle que soit la teinte', () => {
    expect(hslToHex(0, 0, 0.5)).toBe(hslToHex(270, 0, 0.5))
    expect(hslToHex(123, 0, 1)).toBe('#ffffff')
    expect(hslToHex(123, 0, 0)).toBe('#000000')
  })

  it('teinte négative et teinte > 360 donnent le même résultat que leur résidu', () => {
    expect(hslToHex(-45, 0.6, 0.4)).toBe(hslToHex(315, 0.6, 0.4))
    expect(hslToHex(405, 0.6, 0.4)).toBe(hslToHex(45, 0.6, 0.4))
  })
})

// ─── darkenHex (story 26-2) ───────────────────────────────────────────────────
//
// ⚠️ **Ce `describe` EST la preuve de parité d'ADR-26-02.** La Mosaïque et la Galaxie peignent leur
// contour avec le modifier Nivo `['darker', 0.6]`, que `@nivo/colors` délègue à
// `d3.rgb().darker(k)` — soit `canal × 0.7^k`, arrondi puis clampé. `darkenHex` REPRODUIT cette
// arithmétique sans importer `d3-color` (absent de `package.json` : dépendance transitive de Nivo,
// qu'aucun manifeste ne nous garantit). La fixture ci-dessous a été calculée AVEC `d3-color` et
// figée ici : c'est elle, et rien d'autre, qui empêche le contour SVG de diverger du contour Nivo.
// Un « assombrissement maison » (× 0,8 au jugé, ou passage par HSL) la ferait rougir — c'est le but.
//
// ⛔ Ne pas « harmoniser » `darkenHex` avec le modèle HSL de 26-1 (`hexToHsl`/`hslToHex`, au-dessus).
// La cohérence recherchée n'est pas interne au module : elle est avec Nivo.

describe('darkenHex — parité byte-à-byte avec le `darker(0.6)` de Nivo/d3', () => {
  // Rampe par défaut (`DEFAULT_RAMP`, useChartRamp.ts) + blanc. Valeurs de référence produites par
  // `d3.rgb(c).darker(0.6).formatHex()`.
  const FIXTURE: Array<[string, string]> = [
    ['#1a7a43', '#156236'],
    ['#12a074', '#0f815e'],
    ['#1f8fb0', '#19738e'],
    ['#8a4f9c', '#6f407e'],
    ['#c9512a', '#a24122'],
    ['#d99514', '#af7810'],
    ['#6ba32b', '#568423'],
    ['#ffffff', '#cecece'],
  ]

  it('rend exactement les 8 couples de la fixture d3-color', () => {
    for (const [fill, attendu] of FIXTURE) {
      expect(darkenHex(fill)).toBe(attendu)
    }
  })

  it('le facteur par défaut est bien 0.6 (l’appel explicite donne le même résultat)', () => {
    for (const [fill] of FIXTURE) {
      expect(darkenHex(fill, 0.6)).toBe(darkenHex(fill))
    }
  })

  it('k = 0 → identité (0.7^0 = 1)', () => {
    expect(darkenHex('#1a7a43', 0)).toBe('#1a7a43')
    expect(darkenHex('#c9512a', 0)).toBe('#c9512a')
  })

  it('assombrit de façon monotone : k croissant ⇒ luminance décroissante', () => {
    const lum = (hex: string) => {
      const { r, g, b } = hexToRgb(hex)
      return r + g + b
    }
    const paliers = [0, 0.3, 0.6, 1, 2].map((k) => lum(darkenHex('#8a4f9c', k)))
    for (let i = 1; i < paliers.length; i++) {
      expect(paliers[i]).toBeLessThan(paliers[i - 1])
    }
  })

  it('le noir reste noir et la sortie est toujours un hex #rrggbb valide (clamp [0,255])', () => {
    expect(darkenHex('#000000')).toBe('#000000')
    for (const k of [0, 0.6, 5, 50]) {
      expect(darkenHex('#ffffff', k)).toMatch(/^#[0-9a-f]{6}$/)
    }
    expect(darkenHex('#ffffff', 50)).toBe('#000000') // k énorme → plancher, jamais négatif
  })

  it('accepte une entrée `rgb(...)` (rampe admin livrée par variable CSS) et sort en hex', () => {
    expect(darkenHex('rgb(26, 122, 67)')).toBe('#156236') // = #1a7a43
  })

  it('accepte le hex COURT `#abc` — sinon un tenant à rampe seedée hors admin serait cerné de noir', () => {
    // Le navigateur accepte `#abc` : le `fill` s'afficherait juste tandis que le contour dérivé
    // retomberait sur `#000000`. `themeSchema` n'impose `#rrggbb` qu'à l'écriture par la route
    // admin — `getAdminConfig` ne revalide pas à la lecture, et un seed `psql` est un chemin d'ops
    // documenté. Panne SILENCIEUSE et par tenant : rien ne casse, un liseré noir apparaît.
    expect(darkenHex('#1a7')).toBe(darkenHex('#11aa77'))
    expect(hexToRgb('#abc')).toEqual({ r: 0xaa, g: 0xbb, b: 0xcc })
  })

  it('entrée invalide → noir (comportement HÉRITÉ de hexToRgb, constaté et non corrigé ici)', () => {
    expect(darkenHex('pas-une-couleur')).toBe('#000000')
  })
})

describe('hexToHsl ↔ hslToHex — aller-retour', () => {
  it('restitue la couleur d’origine (tolérance 1 unité RGB, arrondi hex)', () => {
    const echantillons = [
      '#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b',
      '#2d5016', '#8fbc8f', '#000000', '#ffffff', '#808080', '#ff00ff',
    ]
    for (const c of echantillons) {
      const { h, s, l } = hexToHsl(c)
      const retour = hslToHex(h, s, l)
      const a = hexToRgb(c)
      const b = hexToRgb(retour)
      expect(Math.abs(a.r - b.r)).toBeLessThanOrEqual(1)
      expect(Math.abs(a.g - b.g)).toBeLessThanOrEqual(1)
      expect(Math.abs(a.b - b.b)).toBeLessThanOrEqual(1)
    }
  })
})
