// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-08-theme-encres-derivees` : les encres dérivées des couleurs du tenant.
 *
 * Frontière de la session du 2026-10-02 : la marque du tenant habille, elle ne porte jamais le sens.
 * La couleur publique n'est donc JAMAIS modifiée (AC9) ; les encres sont quatre variables en plus,
 * calculées par le noyau du thème et lues par l'admin seul (texte, icônes, extrémités du dégradé).
 *
 * ⚠️ Axe ne mesure pas un texte en dégradé (`background-clip: text`, texte transparent) : la
 * matrice hostile ci-dessous est la seule preuve que les titres de l'admin restent lisibles.
 */
import { describe, it, expect } from 'vitest'
import {
  inkFor,
  resolveTheme,
  resolveThemeVars,
  DEFAULT_THEME,
  CIBLE_ENCRE,
  SURFACE_PAR_DEFAUT,
  VARIABLES_EMISES,
  VARIABLES_ENCRES,
  VARIABLES_ENCRES_SITE,
} from '../themeResolve'
import { contrastRatio, compositeOver, getContrastTextColor } from '@/utils/colors'
import { hexToOklch } from '@/utils/oklch'

const SURFACE = '#f7f7f6'

/** Matrice hostile de la story : jaune vif, pastel, quasi-blanc, quasi-noir. */
const HOSTILES = ['#ffe600', '#cde8c0', '#fafafa', '#0a0a0a'] as const

/** Écart de teinte OKLCH, en degrés, sur le cercle. */
const ecartTeinte = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

/**
 * Tolérance de teinte : l'encre est cherchée à teinte constante, mais sa sortie est arrondie à
 * l'octet, et plus la couleur est sombre et peu saturée, plus un octet déplace la teinte.
 * Mesuré : 0,6° au pire sur la matrice (`#ffe600`). 3° laisse une marge sans laisser passer un vrai virage.
 */
const TOLERANCE_TEINTE = 3
/** En dessous, la teinte n'a pas de sens (gris) : la tolérance ne s'applique pas. */
const CHROMA_NULLE = 0.02

const vars = (stocke: unknown) => resolveThemeVars(resolveTheme(stocke))

// ─── AC1 : la fonction pure ──────────────────────────────────────────────────

describe('AC1 — inkFor(couleur, surface, cible)', () => {
  it('rend la couleur inchangée si elle atteint déjà la cible', () => {
    expect(inkFor('#2d5016', SURFACE, 4.5)).toBe('#2d5016')
    expect(inkFor('#0a0a0a', SURFACE, 4.5)).toBe('#0a0a0a')
  })

  it('normalise la sortie en `#rrggbb` minuscule, même pour une entrée courte ou capitale', () => {
    expect(inkFor('#000', SURFACE, 4.5)).toBe('#000000')
    expect(inkFor('#2D5016', SURFACE, 4.5)).toBe('#2d5016')
    expect(inkFor('#FFE600', SURFACE, 4.5)).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('assombrit jusqu’au PREMIER ratio ≥ cible : le cran plus clair suivant échoue', () => {
    for (const couleur of ['#ffe600', '#cde8c0', '#a76528', '#22c55e']) {
      const encre = inkFor(couleur, SURFACE, 4.5)
      expect(contrastRatio(encre, SURFACE)).toBeGreaterThanOrEqual(4.5)
      // Pas d'assombrissement gratuit : l'encre colle au seuil (moins de 0,15 au-dessus).
      expect(contrastRatio(encre, SURFACE)).toBeLessThan(4.65)
    }
  })

  it('termine toujours, sortie `#rrggbb`, même sur une cible inatteignable (best effort : le noir)', () => {
    expect(inkFor('#ffe600', SURFACE, 30)).toBe('#000000')
    expect(inkFor('#333333', '#000000', 4.5)).toBe('#000000')
  })

  it('une entrée illisible ne lève pas', () => {
    expect(inkFor('jaune', SURFACE, 4.5)).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('suit la cible : 3:1 donne une encre plus claire que 4,5:1', () => {
    const a = inkFor('#ffe600', SURFACE, 3)
    const b = inkFor('#ffe600', SURFACE, 4.5)
    expect(contrastRatio(a, SURFACE)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(a, SURFACE)).toBeLessThan(contrastRatio(b, SURFACE))
  })
})

// ─── AC2 : la cible ──────────────────────────────────────────────────────────

describe('AC2 — une seule encre par couleur, à 4,5:1', () => {
  it('la cible est 4,5:1 (les h2 de l’admin, 16 et 18 px gras, ne sont pas du « large text »)', () => {
    expect(CIBLE_ENCRE).toBe(4.5)
  })

  it('les encres émises tiennent 4,5:1 sur la surface de référence de l’admin', () => {
    const v = vars(DEFAULT_THEME)
    expect(SURFACE_PAR_DEFAUT).toBe(SURFACE)
    expect(contrastRatio(v['--color-accent-ink'], SURFACE)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(v['--color-primary-ink'], SURFACE)).toBeGreaterThanOrEqual(4.5)
  })

  it('la surface est une option de `resolveTheme` : l’encre la suit', () => {
    const blanc = resolveThemeVars(resolveTheme({ accent_color: '#a76528' }, { surface: '#ffffff' }))
    // 4,63:1 sur blanc : déjà lisible, rendue inchangée.
    expect(blanc['--color-accent-ink']).toBe('#a76528')
  })
})

// ─── AC3 : les variables émises ──────────────────────────────────────────────

describe('AC3 — quatre variables émises, signature inchangée', () => {
  it('les quatre encres sont émises et déclarées', () => {
    expect([...VARIABLES_ENCRES].sort()).toEqual(
      ['--color-accent-ink', '--color-on-accent', '--color-on-degrade', '--color-on-primary', '--color-primary-ink'],
    )
    for (const v of VARIABLES_ENCRES) {
      expect(VARIABLES_EMISES).toContain(v)
      expect(vars(DEFAULT_THEME)[v]).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('« on » réutilise getContrastTextColor sur la couleur BRUTE', () => {
    for (const c of [...HOSTILES, '#a76528', '#2d5016']) {
      expect(vars({ accent_color: c })['--color-on-accent']).toBe(getContrastTextColor(c))
      expect(vars({ primary_ramp: [c] })['--color-on-primary']).toBe(getContrastTextColor(c))
    }
  })

  it('« on » tient 4,5:1 sur la couleur brute, défauts compris', () => {
    const v = vars(DEFAULT_THEME)
    expect(contrastRatio(v['--color-on-accent'], v['--color-accent'])).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(v['--color-on-primary'], v['--color-primary'])).toBeGreaterThanOrEqual(4.5)
  })
})

// ─── AC4 : la matrice hostile ────────────────────────────────────────────────

describe('AC4 — matrice hostile, chaque couleur en accent puis en primaire', () => {
  describe.each(HOSTILES)('%s', (c) => {
    const enAccent = vars({ accent_color: c })
    const enPrimaire = vars({ primary_ramp: [c] })

    it('encre ≥ 4,5:1 sur #f7f7f6', () => {
      expect(contrastRatio(enAccent['--color-accent-ink'], SURFACE)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(enPrimaire['--color-primary-ink'], SURFACE)).toBeGreaterThanOrEqual(4.5)
    })

    it('les DEUX extrémités du dégradé admin (encre d’accent, encre de primaire) ≥ 4,5:1', () => {
      for (const v of [enAccent, enPrimaire]) {
        expect(contrastRatio(v['--color-accent-ink'], SURFACE)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(v['--color-primary-ink'], SURFACE)).toBeGreaterThanOrEqual(4.5)
      }
    })

    it('le milieu du dégradé ne descend pas sous la pire extrémité (mélange sRGB échantillonné)', () => {
      // La luminance relative est convexe en sRGB : un mélange est au plus aussi clair que la
      // plus claire de ses extrémités. L'échantillonnage le vérifie au lieu de le croire.
      for (const v of [enAccent, enPrimaire]) {
        const a = v['--color-accent-ink']
        const p = v['--color-primary-ink']
        const pire = Math.min(contrastRatio(a, SURFACE), contrastRatio(p, SURFACE))
        for (let t = 0; t <= 1.0001; t += 0.1) {
          expect(contrastRatio(compositeOver(a, p, t), SURFACE)).toBeGreaterThanOrEqual(pire - 0.02)
        }
      }
    })

    it('texte « on » ≥ 4,5:1 sur la couleur brute', () => {
      expect(contrastRatio(enAccent['--color-on-accent'], c)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(enPrimaire['--color-on-primary'], c)).toBeGreaterThanOrEqual(4.5)
    })

    it('teinte OKLCH conservée quand la chroma n’est pas nulle', () => {
      const depart = hexToOklch(c)
      if (depart.c < CHROMA_NULLE) return // `#fafafa`, `#0a0a0a` : gris, la teinte n'a pas de sens
      for (const encre of [enAccent['--color-accent-ink'], enPrimaire['--color-primary-ink']]) {
        expect(ecartTeinte(hexToOklch(encre).h, depart.h)).toBeLessThanOrEqual(TOLERANCE_TEINTE)
      }
    })
  })

  it('#0a0a0a est rendu inchangé', () => {
    expect(vars({ accent_color: '#0a0a0a' })['--color-accent-ink']).toBe('#0a0a0a')
    expect(vars({ primary_ramp: ['#0a0a0a'] })['--color-primary-ink']).toBe('#0a0a0a')
  })

  it('#fafafa (chroma quasi nulle) donne un gris', () => {
    expect(hexToOklch(vars({ accent_color: '#fafafa' })['--color-accent-ink']).c).toBeLessThan(CHROMA_NULLE)
  })
})

// ─── AC5 : la conséquence visible assumée ────────────────────────────────────

describe('AC5 — encre de l’accent par défaut, figée', () => {
  it('#a76528 fait 4,32:1 sur #f7f7f6 : il reçoit une encre un peu plus foncée', () => {
    expect(contrastRatio('#a76528', SURFACE)).toBeLessThan(4.5)
    expect(vars(DEFAULT_THEME)['--color-accent-ink']).toBe('#a46225')
  })

  it('le primaire par défaut (8,63:1) est rendu inchangé', () => {
    expect(vars(DEFAULT_THEME)['--color-primary-ink']).toBe('#2d5016')
  })

  it('table des encres du défaut', () => {
    const v = vars(DEFAULT_THEME)
    expect(Object.fromEntries(VARIABLES_ENCRES.map((k) => [k, v[k]]))).toEqual({
      '--color-accent-ink': '#a46225',
      '--color-primary-ink': '#2d5016',
      '--color-on-accent': '#ffffff',
      '--color-on-primary': '#ffffff',
      '--color-on-degrade': '#ffffff',
    })
  })
})

// ─── AC9 : la couleur publique intacte ───────────────────────────────────────

/**
 * ⛔ ORACLE FIGÉ, relevé sur le code d'avant la story (commit 973ed594) par un script lancé avant
 * toute modification du noyau. Ne jamais le recalculer depuis le noyau : il est la mesure.
 */
const TABLE_DEFAUT: Record<string, string> = {
  '--color-primary': '#2d5016',
  '--color-primary-light': '#3d6b20',
  '--color-primary-end': '#8fbc8f',
  '--color-accent': '#a76528',
  '--color-icon': '#a76528',
  '--color-bg-gradient-start': '#a76528',
  '--color-bg-gradient-end': '#4a7c59',
  '--color-chart-1': '#1a7a43',
  '--color-chart-2': '#12a074',
  '--color-chart-3': '#1f8fb0',
  '--color-chart-4': '#8a4f9c',
  '--color-chart-5': '#c9512a',
  '--color-chart-6': '#d99514',
  '--color-chart-7': '#6ba32b',
}
const oracleAccent = (c: string) => ({
  ...TABLE_DEFAUT,
  '--color-accent': c,
  '--color-icon': c,
  '--color-bg-gradient-start': c,
})
const oraclePrimaire = (c: string) => ({
  ...TABLE_DEFAUT,
  '--color-primary': c,
  '--color-primary-light': '#4a7c59',
  '--color-primary-end': c,
  '--color-bg-gradient-end': c,
})

describe('AC9 — la table publique (variables de la story 07) est identique, octet pour octet', () => {
  // Story 24 : les encres du site sont, elles aussi, des variables EN PLUS (`themeEncresSite.test.ts`).
  const ENCRES: readonly string[] = [...VARIABLES_ENCRES, ...VARIABLES_ENCRES_SITE]
  const sansEncres = (v: Record<string, string>) =>
    Object.fromEntries(Object.entries(v).filter(([k]) => !ENCRES.includes(k)))

  it('défaut', () => {
    expect(sansEncres(vars(DEFAULT_THEME))).toEqual(TABLE_DEFAUT)
  })

  it.each(HOSTILES)('%s en accent puis en primaire', (c) => {
    expect(sansEncres(vars({ accent_color: c }))).toEqual(oracleAccent(c))
    expect(sansEncres(vars({ primary_ramp: [c] }))).toEqual(oraclePrimaire(c))
  })

  it('les couleurs brutes restent brutes : aucune encre ne remplace une variable publique', () => {
    const v = vars({ accent_color: '#ffe600', primary_ramp: ['#cde8c0'] })
    expect(v['--color-accent']).toBe('#ffe600')
    expect(v['--color-primary']).toBe('#cde8c0')
    expect(v['--color-accent-ink']).not.toBe('#ffe600')
  })
})

// ─── AC-BAS-6 : un thème de preview ──────────────────────────────────────────

describe('AC-BAS-6 — les encres suivent un `?preview=` jaune (même noyau, rien de stocké)', () => {
  it('un preview qui ne pose que l’accent', () => {
    // La porte fusionne le thème champ par champ (`fusionnerPreview`) : défaut ← base ← preview.
    const live = { ...DEFAULT_THEME }
    const fusion = { ...live, ...{ accent_color: '#ffe600' } }
    const v = vars(fusion)
    expect(v['--color-accent']).toBe('#ffe600')
    expect(v['--color-accent-ink']).not.toBe('#ffe600')
    expect(contrastRatio(v['--color-accent-ink'], SURFACE)).toBeGreaterThanOrEqual(4.5)
    expect(v['--color-on-accent']).toBe('#1a1a1a')
  })

  it('un preview partiel seul (sans base) passe aussi par le noyau', () => {
    const v = vars({ accent_color: '#ffe600' })
    expect(contrastRatio(v['--color-accent-ink'], SURFACE)).toBeGreaterThanOrEqual(4.5)
  })
})
