// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-07-theme-anatomie` : le noyau pur de la clé `theme`.
 *
 * ⚠️ La preuve qui compte est l'AC4 : « zéro changement de rendu ». Le noyau remplace un algorithme
 * qui vivait en dur dans `layout.tsx` (et en double dans la route du badge). Un deep-merge naïf sur
 * les défauts CHANGE le rendu dans trois cas relevés au cadrage (tableau des pièges de la story) :
 * aucun ne casse rien de visible, chacun repeint l'instance d'un tenant avec la couleur du produit.
 * L'oracle ci-dessous est la copie VERBATIM de l'algorithme d'avant, figée ici pour toujours.
 */
import { describe, it, expect } from 'vitest'
import {
  resolveTheme,
  resolveThemeVars,
  DEFAULT_THEME,
  VARIABLES_EMISES,
  VARIABLES_RESERVEES,
  VARIABLES_ENCRES,
  VARIABLES_ENCRES_SITE,
  SURFACE_PAR_DEFAUT,
  type ThemeVar,
} from '../themeResolve'
import { DEFAULT_ADMIN_CONFIG } from '../adminConfig'
import { DEFAULT_RAMP } from '@/hooks/useChartRamp'

// ─── ORACLE FIGÉ ─────────────────────────────────────────────────────────────
// ⛔ COPIE VERBATIM de `src/app/layout.tsx:164-189` au commit fe5fd166 (avant la story 07).
// Ne jamais la « corriger » : elle est la mesure du rendu d'avant, pas une implémentation.
// Seule adaptation : `config.theme` devient le paramètre `theme`.
type ThemeAncien = {
  primary_ramp: string[]
  background_ramp?: string[]
  chart_ramp?: string[]
  background_auto?: boolean
  accent_color?: string
  icon_color?: string
}
function oracleLayout(theme: ThemeAncien): Record<string, string> {
  const ramp = theme.primary_ramp
  const midPrimary = ramp[Math.floor((ramp.length - 1) / 2)] || ramp[0] || '#4a7c59'
  // Option A (4.5.3) : background_ramp ignoré si background_auto=true — dérivé de accent_color + primary_ramp
  const bgStart =
    theme.background_auto !== false
      ? theme.accent_color || '#a76528'
      : (theme.background_ramp ?? [])[0] || '#a76528'
  const bgEnd =
    theme.background_auto !== false
      ? midPrimary
      : (theme.background_ramp ?? [])[1] || '#22c55e'

  const themeVars: Record<string, string> = {
    '--color-primary': ramp[0] || '#2d5016',
    '--color-primary-light': ramp[1] || '#4a7c59',
    '--color-primary-end': ramp[ramp.length - 1] || '#8fbc8f',
    // accent_color : couleur de contraste pour les dégradés de titres — indépendante de la rampe primaire
    '--color-accent': theme.accent_color || '#a76528',
    '--color-icon': theme.icon_color || theme.accent_color || '#a76528',
    '--color-bg-gradient-start': bgStart,
    '--color-bg-gradient-end': bgEnd,
    ...Object.fromEntries(
      (theme.chart_ramp ?? []).map((c, i) => [`--color-chart-${i + 1}`, c])
    ),
  }
  return themeVars
}

// ⛔ COPIE VERBATIM de `resolveThemeColors` (`src/app/api/territoires/badge/route.ts:52-70`, même
// commit), supprimée par la story : la preuve « badge identique avant et après ».
function oracleBadge(theme: ThemeAncien): { bgStart: string; bgEnd: string; accent: string; icon: string } {
  const ramp = theme.primary_ramp ?? []
  const midPrimary = ramp[Math.floor((ramp.length - 1) / 2)] || ramp[0] || '#4a7c59'
  const accent = theme.accent_color || '#a76528'
  const icon = theme.icon_color || accent
  const bgStart =
    theme.background_auto !== false
      ? accent
      : (theme.background_ramp ?? [])[0] || '#a76528'
  const bgEnd =
    theme.background_auto !== false
      ? midPrimary
      : (theme.background_ramp ?? [])[1] || '#22c55e'
  return { bgStart, bgEnd, accent, icon }
}

/** L'oracle n'émet les `--color-chart-*` que si `chart_ramp` est posé : seule différence admise. */
function avecRampeParDefaut(vars: Record<string, string>): Record<string, string> {
  if ('--color-chart-1' in vars) return vars
  return {
    ...vars,
    ...Object.fromEntries(DEFAULT_RAMP.map((c, i) => [`--color-chart-${i + 1}`, c])),
  }
}

const noyauComplet = (stocke: unknown) => resolveThemeVars(resolveTheme(stocke))

/**
 * La table de la story 07, sans les encres de la story 08 : l'oracle ci-dessus mesure le rendu
 * d'avant les deux stories, et les encres sont des variables EN PLUS (story 08, AC9). Leur preuve
 * vit dans `themeEncres.test.ts` ; celle des encres du site (story 24), dans `themeEncresSite.test.ts`.
 */
const noyau = (stocke: unknown) =>
  Object.fromEntries(
    Object.entries(noyauComplet(stocke)).filter(([k]) => !([...VARIABLES_ENCRES, ...VARIABLES_ENCRES_SITE] as readonly string[]).includes(k)),
  ) as Record<ThemeVar, string>

// ─── Fixtures ────────────────────────────────────────────────────────────────

/**
 * ⚠️ FIXTURE NOMMÉE COMME TELLE : thème complet « de type instance », écrit à la main, avec
 * `background_auto: false` (le cas où `background_ramp` sert). Ce n'est PAS un relevé de base.
 */
const THEME_TYPE_INSTANCE = {
  primary_ramp: ['#1b4965', '#2c6e8f', '#5fa8d3', '#9cc9e3', '#cae9ff'],
  background_ramp: ['#e07a5f', '#3d405b'],
  chart_ramp: ['#264653', '#2a9d8f', '#8ab17d', '#e9c46a', '#f4a261', '#e76f51', '#9b2226'],
  background_auto: false,
  accent_color: '#b5543c',
  polygon_color_light: '#1b4965',
  polygon_color_dark: '#f1faee',
  icon_color: '#7a3b2e',
}

/**
 * Thème RÉEL de biodivhdf (sa base, `web.admin_config`), relevé en lecture seule le
 * 2026-10-03 (story 07, Dev Notes). Mode auto, icône distincte de l'accent.
 */
const THEME_BIODIVHDF = {
  chart_ramp: ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513'],
  icon_color: '#2d5016',
  accent_color: '#cd853f',
  primary_ramp: ['#2d5016', '#3d6b20', '#4a7c59', '#6b9e6b', '#8fbc8f'],
  background_auto: true,
  polygon_color_dark: '#ffffff',
  polygon_color_light: '#2d5016',
}

/** Les quatre lignes du tableau des pièges de la story (cas stockés). */
const PIEGES: [string, ThemeAncien][] = [
  [
    'icon_color absent, accent_color personnalisé',
    { primary_ramp: ['#123456', '#234567', '#345678'], accent_color: '#c0392b' },
  ],
  [
    'background_auto: false sans background_ramp',
    { primary_ramp: ['#123456', '#234567', '#345678'], background_auto: false, accent_color: '#c0392b' },
  ],
  ['primary_ramp d’une seule couleur', { primary_ramp: ['#0b3d0b'] }],
  ['chart_ramp absent', { primary_ramp: ['#2d5016', '#3d6b20', '#4a7c59'], accent_color: '#a76528' }],
]

// ─── AC4 : zéro changement de rendu ──────────────────────────────────────────

describe('AC4 — le noyau rend la MÊME table de variables que l’ancien layout', () => {
  const MATRICE: [string, ThemeAncien][] = [
    ['défaut (DEFAULT_ADMIN_CONFIG.theme, instance vierge sans ligne)', DEFAULT_ADMIN_CONFIG.theme],
    ['thème réel de biodivhdf (relevé du 2026-10-03)', THEME_BIODIVHDF],
    ['thème complet de type instance', THEME_TYPE_INSTANCE],
    ['thème complet en mode auto', { ...THEME_TYPE_INSTANCE, background_auto: true }],
    ['rampe primaire de deux couleurs', { primary_ramp: ['#101010', '#202020'] }],
    ['background_ramp d’une seule couleur en mode manuel', { primary_ramp: ['#101010'], background_auto: false, background_ramp: ['#303030'] }],
    ...PIEGES,
  ]

  it.each(MATRICE)('%s', (_cas, stocke) => {
    expect(noyau(stocke)).toEqual(avecRampeParDefaut(oracleLayout(stocke)))
  })

  it('une instance vierge (aucune ligne) et le défaut déclaré rendent la même table', () => {
    // `getAdminConfig` pose `DEFAULT_ADMIN_CONFIG.theme` quand la base n'a aucune ligne `theme` ;
    // `undefined` est ce que voit le noyau si un appelant lui passe une section absente.
    expect(noyau(undefined)).toEqual(noyau(DEFAULT_ADMIN_CONFIG.theme))
  })

  it('la seule différence admise : les 7 `--color-chart-*` émises quand chart_ramp manque, égales à DEFAULT_RAMP', () => {
    const stocke = PIEGES[3][1]
    const avant = oracleLayout(stocke)
    const apres = noyau(stocke)
    expect(Object.keys(avant).some((k) => k.startsWith('--color-chart-'))).toBe(false)
    const ajoutees = Object.keys(apres).filter((k) => !(k in avant))
    expect(ajoutees).toEqual(DEFAULT_RAMP.map((_, i) => `--color-chart-${i + 1}`))
    expect(ajoutees.map((k) => apres[k as ThemeVar])).toEqual(DEFAULT_RAMP)
  })

  it('snapshot nommé : table du DÉFAUT', () => {
    expect(noyau(DEFAULT_ADMIN_CONFIG.theme)).toMatchInlineSnapshot(`
      {
        "--color-accent": "#a76528",
        "--color-bg-gradient-end": "#4a7c59",
        "--color-bg-gradient-start": "#a76528",
        "--color-chart-1": "#1a7a43",
        "--color-chart-2": "#12a074",
        "--color-chart-3": "#1f8fb0",
        "--color-chart-4": "#8a4f9c",
        "--color-chart-5": "#c9512a",
        "--color-chart-6": "#d99514",
        "--color-chart-7": "#6ba32b",
        "--color-icon": "#a76528",
        "--color-primary": "#2d5016",
        "--color-primary-end": "#8fbc8f",
        "--color-primary-light": "#3d6b20",
      }
    `)
  })

  it('snapshot nommé : table du thème DE TYPE INSTANCE (biodivhdf, relevé réel)', () => {
    expect(noyau(THEME_BIODIVHDF)).toMatchInlineSnapshot(`
      {
        "--color-accent": "#cd853f",
        "--color-bg-gradient-end": "#4a7c59",
        "--color-bg-gradient-start": "#cd853f",
        "--color-chart-1": "#2d5016",
        "--color-chart-2": "#4a7c59",
        "--color-chart-3": "#cd853f",
        "--color-chart-4": "#8fbc8f",
        "--color-chart-5": "#daa520",
        "--color-chart-6": "#228b22",
        "--color-chart-7": "#8b4513",
        "--color-icon": "#2d5016",
        "--color-primary": "#2d5016",
        "--color-primary-end": "#8fbc8f",
        "--color-primary-light": "#3d6b20",
      }
    `)
  })

  it('snapshot nommé : table du thème écrit à la main en mode MANUEL (background_auto false)', () => {
    expect(noyau(THEME_TYPE_INSTANCE)).toMatchInlineSnapshot(`
      {
        "--color-accent": "#b5543c",
        "--color-bg-gradient-end": "#3d405b",
        "--color-bg-gradient-start": "#e07a5f",
        "--color-chart-1": "#264653",
        "--color-chart-2": "#2a9d8f",
        "--color-chart-3": "#8ab17d",
        "--color-chart-4": "#e9c46a",
        "--color-chart-5": "#f4a261",
        "--color-chart-6": "#e76f51",
        "--color-chart-7": "#9b2226",
        "--color-icon": "#7a3b2e",
        "--color-primary": "#1b4965",
        "--color-primary-end": "#cae9ff",
        "--color-primary-light": "#2c6e8f",
      }
    `)
  })
})

describe('AC4 — le badge garde les mêmes quatre couleurs', () => {
  const MATRICE: [string, ThemeAncien][] = [
    ['défaut', DEFAULT_ADMIN_CONFIG.theme],
    ['biodivhdf', THEME_BIODIVHDF],
    ['type instance', THEME_TYPE_INSTANCE],
    ['type instance en mode auto', { ...THEME_TYPE_INSTANCE, background_auto: true }],
    ...PIEGES,
  ]
  it.each(MATRICE)('%s', (_cas, stocke) => {
    const vars = noyau(stocke)
    expect({
      bgStart: vars['--color-bg-gradient-start'],
      bgEnd: vars['--color-bg-gradient-end'],
      accent: vars['--color-accent'],
      icon: vars['--color-icon'],
    }).toEqual(oracleBadge(stocke))
  })
})

// ─── AC2 : deep-merge sans régression ────────────────────────────────────────

describe('AC2 — champ par champ, tableaux REMPLACÉS en entier', () => {
  it('un champ absent prend le défaut, un champ présent gagne', () => {
    const t = resolveTheme({ primary_ramp: ['#111111'], accent_color: '#222222' })
    expect(t.accent_color).toBe('#222222')
    expect(t.polygon_color_light).toBe(DEFAULT_THEME.polygon_color_light)
    expect(t.polygon_color_dark).toBe(DEFAULT_THEME.polygon_color_dark)
    expect(t.background_auto).toBe(true)
  })

  it('une rampe primaire courte n’est JAMAIS complétée par index avec le défaut', () => {
    expect(resolveTheme({ primary_ramp: ['#0b3d0b'] }).primary_ramp).toEqual(['#0b3d0b'])
    expect(noyau({ primary_ramp: ['#0b3d0b'] })['--color-primary-light']).toBe('#4a7c59')
  })

  it('icon_color absent ⇒ l’accent RÉSOLU, pas le défaut de l’icône', () => {
    expect(resolveTheme({ primary_ramp: ['#111111'], accent_color: '#c0392b' }).icon_color).toBe('#c0392b')
  })

  it('background_auto false sans background_ramp ⇒ aucune rampe de fond héritée du défaut', () => {
    const t = resolveTheme({ primary_ramp: ['#111111'], background_auto: false })
    expect(t.background_ramp).toBeNull()
    const v = resolveThemeVars(t)
    expect(v['--color-bg-gradient-start']).toBe('#a76528')
    expect(v['--color-bg-gradient-end']).toBe('#22c55e')
  })

  it('chart_ramp de plus de 7 couleurs (valeur antérieure au durcissement) ⇒ les 7 premières, comme useChartRamp', () => {
    const huit = ['#000001', '#000002', '#000003', '#000004', '#000005', '#000006', '#000007', '#000008']
    expect(resolveTheme({ primary_ramp: ['#111111'], chart_ramp: huit }).chart_ramp).toEqual(huit.slice(0, 7))
  })

  it('chart_ramp de moins de 7 couleurs ⇒ DEFAULT_RAMP (useChartRamp l’ignorait déjà)', () => {
    expect(resolveTheme({ primary_ramp: ['#111111'], chart_ramp: ['#000001', '#000002'] }).chart_ramp).toEqual(DEFAULT_RAMP)
  })

  it('ne mute jamais le défaut ni la valeur stockée', () => {
    const stocke = { primary_ramp: ['#111111'] }
    const t = resolveTheme(stocke)
    t.primary_ramp.push('#999999')
    t.chart_ramp.push('#999999')
    expect(stocke.primary_ramp).toEqual(['#111111'])
    expect(DEFAULT_THEME.chart_ramp).toHaveLength(7)
    expect(resolveTheme(undefined).primary_ramp).toEqual(DEFAULT_THEME.primary_ramp)
  })
})

// ─── AC3 : fail-open nommé (statu quo) ───────────────────────────────────────

describe('AC3 — une valeur illisible ne lève jamais et ne retombe que sur la règle de SON champ', () => {
  it.each([
    ['null', null],
    ['une chaîne', 'theme'],
    ['un nombre', 42],
    ['un tableau', ['#111111']],
  ])('section illisible (%s) ⇒ le défaut complet', (_cas, stocke) => {
    expect(() => resolveTheme(stocke)).not.toThrow()
    expect(noyau(stocke)).toEqual(noyau(DEFAULT_THEME))
  })

  it('primary_ramp vide ⇒ la rampe par défaut, le reste du thème intact', () => {
    const t = resolveTheme({ primary_ramp: [], accent_color: '#c0392b' })
    expect(t.primary_ramp).toEqual(DEFAULT_THEME.primary_ramp)
    expect(t.accent_color).toBe('#c0392b')
  })

  it('primary_ramp portant une couleur invalide ⇒ la rampe par défaut', () => {
    expect(resolveTheme({ primary_ramp: ['#111111', 'vert'] }).primary_ramp).toEqual(DEFAULT_THEME.primary_ramp)
  })

  it('accent_color invalide ⇒ repli de l’accent ; l’icône suit l’accent résolu', () => {
    const t = resolveTheme({ primary_ramp: ['#111111'], accent_color: 'rouge' })
    expect(t.accent_color).toBe('#a76528')
    expect(t.icon_color).toBe('#a76528')
  })

  it('icon_color invalide ⇒ l’accent résolu, PAS le défaut de la section', () => {
    expect(resolveTheme({ primary_ramp: ['#111111'], accent_color: '#c0392b', icon_color: '#12' }).icon_color).toBe('#c0392b')
  })

  it('background_ramp invalide en mode manuel ⇒ les replis du fond', () => {
    const v = noyau({ primary_ramp: ['#111111'], background_auto: false, background_ramp: ['#zzzzzz', '#111111'] })
    expect(v['--color-bg-gradient-start']).toBe('#a76528')
    expect(v['--color-bg-gradient-end']).toBe('#22c55e')
  })

  it('background_auto non booléen ⇒ mode auto (le défaut)', () => {
    expect(resolveTheme({ primary_ramp: ['#111111'], background_auto: 'non' }).background_auto).toBe(true)
  })

  it('le hex COURT (#abc) reste lisible : statu quo d’une instance seedée en psql (cf. hexToRgb)', () => {
    // Le navigateur l'accepte et l'ancien layout le posait tel quel : le rejeter remplacerait
    // toute la rampe du tenant par le défaut, sans un mot. Le schéma d'ÉCRITURE garde #rrggbb.
    const courte = ['#abc', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b']
    expect(resolveTheme({ primary_ramp: ['#abc'], chart_ramp: courte, accent_color: '#f00' })).toMatchObject({
      primary_ramp: ['#abc'],
      chart_ramp: courte,
      accent_color: '#f00',
    })
    expect(noyau({ primary_ramp: ['#abc'], chart_ramp: courte })).toEqual(
      oracleLayout({ primary_ramp: ['#abc'], chart_ramp: courte })
    )
  })

  it('chart_ramp portant une couleur invalide dans ses 7 premières ⇒ DEFAULT_RAMP', () => {
    const r = [...DEFAULT_RAMP]
    r[3] = 'bruyère'
    expect(resolveTheme({ primary_ramp: ['#111111'], chart_ramp: r }).chart_ramp).toEqual(DEFAULT_RAMP)
  })
})

// ─── AC7 : contrat réservé ───────────────────────────────────────────────────

describe('AC7 — variables réservées : déclarées, jamais émises avant leur story', () => {
  // Story 08 : ses quatre encres ont quitté la liste pour `VARIABLES_EMISES` (contrat tenu).
  // Stories 20, 18 et 19 : `--color-stat-inactive`, `--color-spinner` et `--color-field-border`
  // l'ont quittée pour `COULEURS_INTERFACE` (émises si réglées). Vide depuis la story 19 ; le
  // contrat reste pour la prochaine variable réservée.
  const RESERVEES_ATTENDUES: string[] = []

  it('la liste réservée porte les noms définitifs restants, chacun avec sa story propriétaire', () => {
    expect(VARIABLES_RESERVEES.map((r) => r.variable).sort()).toEqual([...RESERVEES_ATTENDUES].sort())
    for (const r of VARIABLES_RESERVEES) expect(r.story).toMatch(/^backlog-admin-\d+/)
  })

  it.each([
    ['défaut', DEFAULT_THEME],
    ['type instance', THEME_TYPE_INSTANCE],
    ['illisible', 'x'],
  ])('aucune variable réservée dans la sortie (%s)', (_cas, stocke) => {
    const sortie = Object.keys(noyauComplet(stocke))
    for (const r of RESERVEES_ATTENDUES) expect(sortie).not.toContain(r)
  })

  it('aucune variable hors ThemeVar : la sortie est exactement VARIABLES_EMISES', () => {
    expect(Object.keys(noyauComplet(THEME_TYPE_INSTANCE)).sort()).toEqual([...VARIABLES_EMISES].sort())
  })

  it('le paramètre `surface` des encres : défaut #f7f7f6, surchargeable', () => {
    expect(SURFACE_PAR_DEFAUT).toBe('#f7f7f6')
    expect(resolveTheme(undefined).surface).toBe('#f7f7f6')
    expect(resolveTheme(undefined, { surface: '#ffffff' }).surface).toBe('#ffffff')
    // Une surface illisible ne lève pas : elle retombe sur le défaut.
    expect(resolveTheme(undefined, { surface: 'blanc' }).surface).toBe('#f7f7f6')
  })
})

describe('Le défaut du noyau EST celui de DEFAULT_ADMIN_CONFIG (une seule déclaration)', () => {
  it('même objet', () => {
    expect(DEFAULT_ADMIN_CONFIG.theme).toBe(DEFAULT_THEME)
  })
})
