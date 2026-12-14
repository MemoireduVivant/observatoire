// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-24-theme-encres-site-public` : les encres du SITE PUBLIC.
 *
 * Cadrage tranché le 2026-10-05, sur mesures : une surface unique, le fond du `body`
 * (`#f3f4f6`), et une cible de 3:1 (grand texte, icônes, composants). L'accent par défaut y fait
 * 4,21:1 : le thème par défaut ne bouge pas (AC3), les thèmes hostiles sont corrigés (AC2).
 *
 * Les encres de l'admin (story 08, `#f7f7f6` à 4,5:1) et les couleurs brutes ne changent pas : les
 * encres du site sont trois variables EN PLUS.
 */
import { describe, it, expect } from 'vitest'
import {
  inkFor,
  resolveTheme,
  resolveThemeVars,
  DEFAULT_THEME,
  CIBLE_ENCRE_SITE,
  SURFACE_SITE_PUBLIC,
  VARIABLES_EMISES,
  VARIABLES_ENCRES_SITE,
} from '../themeResolve'
import { contrastRatio } from '@/utils/colors'
import { hexToOklch } from '@/utils/oklch'

/** Matrice hostile de la story 08 : jaune vif, pastel, quasi-blanc, quasi-noir. */
const HOSTILES = ['#ffe600', '#cde8c0', '#fafafa', '#0a0a0a'] as const

/** Tolérance de teinte de la story 08 (arrondi à l'octet), et chroma sous laquelle elle est sans objet. */
const TOLERANCE_TEINTE = 3
const CHROMA_NULLE = 0.02

const ecartTeinte = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

const vars = (stocke: unknown) => resolveThemeVars(resolveTheme(stocke))

// ─── AC1 : les jetons ────────────────────────────────────────────────────────

describe('AC1 · trois jetons du site, calculés sur le fond du `body` à 3:1', () => {
  it('la surface est le fond du `body` public, la cible 3:1', () => {
    expect(SURFACE_SITE_PUBLIC).toBe('#f3f4f6')
    expect(CIBLE_ENCRE_SITE).toBe(3)
  })

  it('les trois jetons sont déclarés, émis et en `#rrggbb`', () => {
    expect([...VARIABLES_ENCRES_SITE].sort()).toEqual([
      '--color-accent-ink-site',
      '--color-icon-ink-site',
      '--color-primary-ink-site',
    ])
    for (const v of VARIABLES_ENCRES_SITE) {
      expect(VARIABLES_EMISES).toContain(v)
      expect(vars(DEFAULT_THEME)[v]).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('chaque jeton est `inkFor(brute, SURFACE_SITE_PUBLIC, CIBLE_ENCRE_SITE)`', () => {
    const v = vars({ accent_color: '#ffe600', icon_color: '#cde8c0', primary_ramp: ['#fafafa'] })
    expect(v['--color-accent-ink-site']).toBe(inkFor('#ffe600', SURFACE_SITE_PUBLIC, CIBLE_ENCRE_SITE))
    expect(v['--color-icon-ink-site']).toBe(inkFor('#cde8c0', SURFACE_SITE_PUBLIC, CIBLE_ENCRE_SITE))
    expect(v['--color-primary-ink-site']).toBe(inkFor('#fafafa', SURFACE_SITE_PUBLIC, CIBLE_ENCRE_SITE))
  })

  it('l’icône non réglée suit l’accent résolu : son encre aussi', () => {
    const v = vars({ accent_color: '#ffe600' })
    expect(v['--color-icon-ink-site']).toBe(v['--color-accent-ink-site'])
  })

  it('les encres de l’admin et les couleurs brutes ne bougent pas', () => {
    const v = vars({ accent_color: '#ffe600', primary_ramp: ['#cde8c0'] })
    expect(v['--color-accent']).toBe('#ffe600')
    expect(v['--color-primary']).toBe('#cde8c0')
    // L'admin vise 4,5:1 sur `#f7f7f6` : son encre est plus foncée que celle du site.
    expect(contrastRatio(v['--color-accent-ink'], '#f7f7f6')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(v['--color-accent-ink-site'], SURFACE_SITE_PUBLIC)).toBeLessThan(
      contrastRatio(v['--color-accent-ink'], SURFACE_SITE_PUBLIC),
    )
  })
})

// ─── AC2 : la matrice hostile ────────────────────────────────────────────────

describe('AC2 · matrice hostile, en accent, en primaire et en icône', () => {
  describe.each(HOSTILES)('%s', (c) => {
    const encres = [
      vars({ accent_color: c })['--color-accent-ink-site'],
      vars({ primary_ramp: [c] })['--color-primary-ink-site'],
      vars({ icon_color: c })['--color-icon-ink-site'],
    ]

    it('chaque encre du site ≥ 3:1 sur #f3f4f6', () => {
      for (const e of encres) expect(contrastRatio(e, SURFACE_SITE_PUBLIC)).toBeGreaterThanOrEqual(3)
    })

    it('pas d’assombrissement gratuit : rendue inchangée si elle passe, sinon au plus près du seuil', () => {
      for (const e of encres) {
        if (contrastRatio(c, SURFACE_SITE_PUBLIC) >= 3) expect(e).toBe(c)
        else expect(contrastRatio(e, SURFACE_SITE_PUBLIC)).toBeLessThan(3.15)
      }
    })

    it('teinte OKLCH conservée quand la chroma n’est pas nulle', () => {
      const depart = hexToOklch(c)
      if (depart.c < CHROMA_NULLE) return
      for (const e of encres) expect(ecartTeinte(hexToOklch(e).h, depart.h)).toBeLessThanOrEqual(TOLERANCE_TEINTE)
    })
  })
})

// ─── AC3 : le statu quo du thème par défaut ──────────────────────────────────

describe('AC3 · thème par défaut : aucun pixel ne bouge', () => {
  it('l’accent par défaut fait 4,21:1 sur le `body` : au-dessus de 3:1', () => {
    expect(contrastRatio('#a76528', SURFACE_SITE_PUBLIC)).toBeGreaterThanOrEqual(3)
  })

  it('chaque encre du site est ÉGALE à sa couleur brute, « on » vaut blanc', () => {
    const v = vars(DEFAULT_THEME)
    expect(Object.fromEntries(VARIABLES_ENCRES_SITE.map((k) => [k, v[k]]))).toEqual({
      '--color-accent-ink-site': '#a76528',
      '--color-primary-ink-site': '#2d5016',
      '--color-icon-ink-site': '#a76528',
    })
    expect(v['--color-on-accent']).toBe('#ffffff')
    expect(v['--color-on-primary']).toBe('#ffffff')
  })

  it('sans réglage du tout (`undefined`), même table', () => {
    const v = vars(undefined)
    expect(v['--color-accent-ink-site']).toBe(v['--color-accent'])
    expect(v['--color-primary-ink-site']).toBe(v['--color-primary'])
    expect(v['--color-icon-ink-site']).toBe(v['--color-icon'])
  })
})
