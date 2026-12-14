// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Couleurs d'interface du thème (lot 20, 18, 19 ; story backlog-admin-20 en tête) : champ
 * optionnel, jeton déclaré dans `@theme`, et le noyau n'émet la variable que si le champ est là.
 *
 * ⚠️ Pourquoi « champ absent : rien d'émis » compte : émettre le défaut sur `<html>` figerait la
 * valeur du jour dans chaque instance au lieu de laisser `@theme` la porter ; changer le défaut
 * du produit ne changerait plus rien sur un site déjà servi, sans un mot.
 */
import { describe, it, expect } from 'vitest'
import { compositeOver, contrastRatio, relativeLuminance } from '@/utils/colors'
import {
  CHAMPS_THEME,
  COULEURS_INTERFACE,
  MELANGE_SOMMAIRE,
  SEUIL_COMPOSANT,
  couleursSommaire,
  pireSurfaceSommaire,
  surfacesSommaire,
  SEUIL_LISIBILITE,
  formaterRatio,
  mesurerLisibilite,
  resolveTheme,
  resolveThemeVars,
  VARIABLES_EMISES,
  VARIABLES_RESERVEES,
} from '../themeResolve'

const STAT = COULEURS_INTERFACE.find((c) => c.champ === 'stat_inactive_color')!
const ROUE = COULEURS_INTERFACE.find((c) => c.champ === 'spinner_color')!
const BORDURE = COULEURS_INTERFACE.find((c) => c.champ === 'field_border_color')!
const TEXTE = COULEURS_INTERFACE.find((c) => c.champ === 'muted_text_color')!
/** Les deux jetons du sommaire (story backlog-sommaire-3b) : les seules lignes qui suivent une encre. */
const SOMMAIRE = COULEURS_INTERFACE.filter((c) => c.suit !== null)

describe('Table des couleurs d’interface', () => {
  it('« Statistiques non affichées » : champ, jeton et défaut gris', () => {
    expect(STAT).toEqual({
      champ: 'stat_inactive_color',
      variable: '--color-stat-inactive',
      defaut: '#6b7280',
      defautHex: '#6b7280',
      // backlog-sommaire-3a (AC1) : clé homogène, une couleur d'interface ne suit aucune encre.
      suit: null,
    })
  })

  it('« Couleur de chargement » (story 18) : le défaut est l’ambre de Tailwind 4, jamais le `#d97706` de Tailwind 3', () => {
    expect(ROUE).toEqual({
      champ: 'spinner_color',
      variable: '--color-spinner',
      defaut: 'var(--color-amber-600)',
      // Point de départ du sélecteur seulement : `oklch` ne s'affiche pas dans `<input type="color">`.
      defautHex: '#e17100',
      // backlog-sommaire-3a (AC1) : clé homogène, une couleur d'interface ne suit aucune encre.
      suit: null,
    })
    expect(ROUE.defautHex).not.toBe('#d97706')
  })

  it('« Bordure des champs » (story 19) : le doré clair d’avant, l’ambre 200 de Tailwind 4', () => {
    expect(BORDURE).toEqual({
      champ: 'field_border_color',
      variable: '--color-field-border',
      defaut: 'var(--color-amber-200)',
      defautHex: '#fee685',
      // backlog-sommaire-3a (AC1) : clé homogène, une couleur d'interface ne suit aucune encre.
      suit: null,
    })
  })

  it('« Texte secondaire » (story 34) : le gris 400 d’avant, à l’identique (D1, statu quo)', () => {
    expect(TEXTE).toEqual({
      champ: 'muted_text_color',
      variable: '--color-muted-text',
      defaut: 'var(--color-gray-400)',
      defautHex: '#99a1af',
      // backlog-sommaire-3a (AC1) : clé homogène, une couleur d'interface ne suit aucune encre.
      suit: null,
    })
  })

  it('un défaut déjà hex est son propre point de départ ; `defautHex` est toujours un hex à 6 chiffres', () => {
    for (const c of COULEURS_INTERFACE) {
      expect(c.defautHex, c.champ).toMatch(/^#[0-9a-f]{6}$/)
      if (c.defaut.startsWith('#')) expect(c.defautHex, c.champ).toBe(c.defaut)
    }
  })

  it('chaque champ de la table est un champ du thème stocké', () => {
    for (const c of COULEURS_INTERFACE) expect(Object.keys(CHAMPS_THEME)).toContain(c.champ)
  })

  it.each([
    ['--color-stat-inactive'],
    ['--color-spinner'],
    ['--color-field-border'],
    ['--color-muted-text'],
    ['--color-toc-text'],
    ['--color-toc-accent'],
  ])(
    '%s a quitté les réservées, sans entrer dans les variables toujours émises',
    (variable) => {
      expect(VARIABLES_RESERVEES.map((r) => r.variable)).not.toContain(variable)
      expect(VARIABLES_EMISES as readonly string[]).not.toContain(variable)
    },
  )
})

describe('AC3 — le libellé blanc reste lisible sur le défaut', () => {
  it('blanc sur le défaut ≥ 4,5:1', () => {
    expect(contrastRatio('#ffffff', STAT.defaut)).toBeGreaterThanOrEqual(4.5)
  })

  it('anti-tautologie : un gris éclairci (#9ca3af) échouerait', () => {
    expect(contrastRatio('#ffffff', '#9ca3af')).toBeLessThan(4.5)
  })
})

describe('AC1 — resolveTheme : variable émise seulement si le champ est posé', () => {
  it.each([
    ['absent', { primary_ramp: ['#2d5016'] }],
    ['illisible', { primary_ramp: ['#2d5016'], stat_inactive_color: 'gris' }],
    ['valeur stockée illisible', 'x'],
  ])('champ %s : aucune variable `--color-stat-inactive`', (_cas, stocke) => {
    expect(resolveTheme(stocke).stat_inactive_color).toBeNull()
    expect(Object.keys(resolveThemeVars(resolveTheme(stocke)))).not.toContain('--color-stat-inactive')
  })

  it('champ présent : variable émise avec la valeur', () => {
    const vars = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'], stat_inactive_color: '#374151' }))
    expect(vars['--color-stat-inactive']).toBe('#374151')
  })

  it('le champ n’altère aucune autre variable', () => {
    const sans = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'] }))
    const avec = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'], stat_inactive_color: '#374151' }))
    const { '--color-stat-inactive': _stat, ...reste } = avec
    void _stat
    expect(reste).toEqual(sans)
  })
})

describe('Story 18 (AC4) : `spinner_color`, variable émise seulement si le champ est posé', () => {
  it.each([
    ['absent', { primary_ramp: ['#2d5016'] }],
    ['illisible', { primary_ramp: ['#2d5016'], spinner_color: 'ambre' }],
    ['valeur stockée illisible', 'x'],
  ])('champ %s : aucune variable `--color-spinner` (le défaut de `@theme` s’applique)', (_cas, stocke) => {
    expect(resolveTheme(stocke).spinner_color).toBeNull()
    expect(Object.keys(resolveThemeVars(resolveTheme(stocke)))).not.toContain('--color-spinner')
  })

  it('champ présent : variable émise avec la valeur', () => {
    const vars = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'], spinner_color: '#1d4ed8' }))
    expect(vars['--color-spinner']).toBe('#1d4ed8')
  })

  it('le champ n’altère aucune autre variable, et ne touche pas l’accent (indicateur de mise à jour, AC6)', () => {
    const sans = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'] }))
    const avec = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'], spinner_color: '#1d4ed8' }))
    const { '--color-spinner': _roue, ...reste } = avec
    void _roue
    expect(reste).toEqual(sans)
    expect(avec['--color-accent']).toBe(sans['--color-accent'])
  })
})

describe('Story 19 (AC1) : `field_border_color`, variable émise seulement si le champ est posé', () => {
  it.each([
    ['absent', { primary_ramp: ['#2d5016'] }],
    ['illisible', { primary_ramp: ['#2d5016'], field_border_color: 'doré' }],
    ['valeur stockée illisible', 'x'],
  ])('champ %s : aucune variable `--color-field-border` (le défaut de `@theme` s’applique)', (_cas, stocke) => {
    expect(resolveTheme(stocke).field_border_color).toBeNull()
    expect(Object.keys(resolveThemeVars(resolveTheme(stocke)))).not.toContain('--color-field-border')
  })

  it('champ présent : variable émise avec la valeur, sans alpha (l’alpha reste dans la classe)', () => {
    const vars = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'], field_border_color: '#1d4ed8' }))
    expect(vars['--color-field-border']).toBe('#1d4ed8')
  })

  it('le champ n’altère aucune autre variable', () => {
    const sans = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'] }))
    const avec = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'], field_border_color: '#1d4ed8' }))
    const { '--color-field-border': _bordure, ...reste } = avec
    void _bordure
    expect(reste).toEqual(sans)
  })
})

describe('Story 34 (AC2, AC10) : `muted_text_color`, variable émise seulement si le champ est posé', () => {
  it.each([
    ['absent', { primary_ramp: ['#2d5016'] }],
    ['illisible', { primary_ramp: ['#2d5016'], muted_text_color: 'gris' }],
    ['valeur stockée illisible', 'x'],
  ])('champ %s : aucune variable `--color-muted-text` (le gris 400 de `@theme` s’applique)', (_cas, stocke) => {
    expect(resolveTheme(stocke).muted_text_color).toBeNull()
    expect(Object.keys(resolveThemeVars(resolveTheme(stocke)))).not.toContain('--color-muted-text')
  })

  it('champ présent : variable émise avec la valeur', () => {
    const vars = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'], muted_text_color: '#4a5565' }))
    expect(vars['--color-muted-text']).toBe('#4a5565')
  })

  it('le champ n’altère aucune autre variable', () => {
    const sans = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'] }))
    const avec = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'], muted_text_color: '#4a5565' }))
    const { '--color-muted-text': _texte, ...reste } = avec
    void _texte
    expect(reste).toEqual(sans)
  })
})

describe('AC7 — mesure de lisibilité partagée (réutilisée par la story 21)', () => {
  it('seuil 4,5:1', () => {
    expect(SEUIL_LISIBILITE).toBe(4.5)
  })

  it('le ratio est celui de `contrastRatio`, jamais une autre implémentation', () => {
    expect(mesurerLisibilite('#ffffff', '#6b7280')).toEqual({
      ratio: contrastRatio('#ffffff', '#6b7280'),
      lisible: true,
    })
  })

  it('sous le seuil : illisible', () => {
    expect(mesurerLisibilite('#ffffff', '#9ca3af').lisible).toBe(false)
  })

  it('seuil réglable', () => {
    expect(mesurerLisibilite('#ffffff', '#9ca3af', 2).lisible).toBe(true)
  })

  it('couleur illisible : jamais d’exception', () => {
    expect(() => mesurerLisibilite('#ffffff', 'gris')).not.toThrow()
  })

  it.each([
    [3.14, '3,1:1'],
    [4.83, '4,8:1'],
    // Jamais arrondi vers le haut : 4,46 afficherait « 4,5:1 » sous un message « il faut 4,5:1 ».
    [4.46, '4,4:1'],
    [21, '21:1'],
    [1, '1:1'],
  ])('formaterRatio(%s) = %s', (ratio, attendu) => {
    expect(formaterRatio(ratio)).toBe(attendu)
  })
})

/**
 * Story backlog-sommaire-3a, puis 3b : les deux jetons du sommaire ont vécu dans une table SŒUR
 * (`JETONS_SOMMAIRE`) tant qu'ils n'avaient pas de champ ; la 3b leur donne `toc_text_color` et
 * `toc_accent_color` et les verse dans `COULEURS_INTERFACE`. Leur défaut suit une encre du site
 * déjà émise : jamais une teinte inventée, jamais un calcul qui écraserait le choix de l'admin.
 */
describe('backlog-sommaire-3a et 3b (AC1) : les jetons du sommaire dans `COULEURS_INTERFACE`', () => {
  const duNoyau = resolveThemeVars(resolveTheme(undefined))

  it('deux lignes, texte et accent, chacune avec son champ et suivant son encre du site', () => {
    expect(SOMMAIRE).toEqual([
      {
        champ: 'toc_text_color',
        variable: '--color-toc-text',
        defaut: 'var(--color-primary-ink-site)',
        defautHex: '#2d5016',
        suit: '--color-primary-ink-site',
      },
      {
        champ: 'toc_accent_color',
        variable: '--color-toc-accent',
        defaut: 'var(--color-accent-ink-site)',
        defautHex: '#a76528',
        suit: '--color-accent-ink-site',
      },
    ])
  })

  it.each(SOMMAIRE.map((j) => [j.variable, j]))('%s : `defaut` est `var(suit)`, `defautHex` la sortie du noyau pour `suit`', (_v, j) => {
    expect(j.defaut).toBe(`var(${j.suit})`)
    expect(j.defautHex).toBe(duNoyau[j.suit!])
    expect(VARIABLES_EMISES as readonly string[]).toContain(j.suit)
  })

  it('les quatre couleurs d’interface d’avant la 3b portent `suit: null` ; seules celles du sommaire suivent une encre', () => {
    for (const c of [STAT, ROUE, BORDURE, TEXTE]) expect(c.suit, c.champ).toBeNull()
    expect(COULEURS_INTERFACE.filter((c) => c.suit !== null).map((c) => c.champ)).toEqual(['toc_text_color', 'toc_accent_color'])
  })

  it.each([
    ['absent', { primary_ramp: ['#2d5016'] }],
    ['illisible', { primary_ramp: ['#2d5016'], toc_text_color: 'vert', toc_accent_color: 'brun' }],
    ['valeur stockée illisible', 'x'],
    ['thème jaune sans champ du sommaire', { accent_color: '#ffe600', primary_ramp: ['#cde8c0'] }],
  ])('champ %s : aucun jeton du sommaire émis (le défaut de `@theme` s’applique)', (_cas, stocke) => {
    const resolu = resolveTheme(stocke)
    expect(resolu.toc_text_color).toBeNull()
    expect(resolu.toc_accent_color).toBeNull()
    const cles = Object.keys(resolveThemeVars(resolu))
    for (const j of SOMMAIRE) expect(cles).not.toContain(j.variable)
  })

  it.each([
    ['toc_text_color', '--color-toc-text', '#1e3a8a'],
    ['toc_accent_color', '--color-toc-accent', '#7c2d12'],
  ] as const)('%s réglé : %s émise avec la valeur, aucune autre variable ne bouge', (champ, variable, valeur) => {
    const sans = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'] }))
    const avec = resolveThemeVars(resolveTheme({ primary_ramp: ['#2d5016'], [champ]: valeur }))
    expect(avec[variable]).toBe(valeur)
    const reste: Record<string, string> = { ...avec }
    delete reste[variable]
    expect(reste).toEqual(sans)
  })

  it('`MELANGE_SOMMAIRE` : le panneau (propriété de `.sidebar-overlay-solid`) et les trois proportions du sommaire', () => {
    // `pilule` : le fond d'une pilule enfoncée (story backlog-sommaire-12).
    expect(MELANGE_SOMMAIRE).toEqual({ panneau: { accent: 13, primaire: 10 }, sommaire: { survol: 6, courante: 12, separateur: 30, pilule: 10 } })
  })
})

/**
 * Story backlog-sommaire-3a (AC5) : surface de mesure et couleurs résolues du sommaire, pures. En 3a,
 * elles prouvent que les défauts tiennent leurs seuils au thème par défaut ; la 3b les branche sur
 * la page Couleurs. Le test fige des VERDICTS, jamais une promesse de lisibilité sous un thème clair.
 */
describe('backlog-sommaire-3a (AC5) : `couleursSommaire` et `pireSurfaceSommaire`', () => {
  const DEFAUT = resolveTheme(undefined)
  const JAUNE = resolveTheme({ accent_color: '#ffe600', primary_ramp: ['#cde8c0'] })
  const ACCENT_BLANC = resolveTheme({ accent_color: '#ffffff' })

  it('thème par défaut : texte vert forêt, accent brun, pire surface `#e3cfbd` (cumul pilule enfoncée sur ligne courante, story 12)', () => {
    expect(couleursSommaire(DEFAUT)).toEqual({ texte: '#2d5016', accent: '#a76528' })
    expect(pireSurfaceSommaire(DEFAUT)).toBe('#e3cfbd')
  })

  it('la pire surface est la plus sombre de toutes les surfaces échantillonnées', () => {
    const surfaces = surfacesSommaire(DEFAUT)
    // Dégradé seul, survol et ligne courante, au moins 11 points chacun.
    expect(surfaces.length).toBeGreaterThanOrEqual(33)
    const pire = pireSurfaceSommaire(DEFAUT)
    expect(surfaces).toContain(pire)
    for (const s of surfaces) expect(relativeLuminance(s)).toBeGreaterThanOrEqual(relativeLuminance(pire))
  })

  it('les extrémités du dégradé sont les mélanges de `MELANGE_SOMMAIRE.panneau` avec blanc', () => {
    const surfaces = surfacesSommaire(DEFAUT)
    // `color-mix(in srgb, #a76528 13%, white)` et `color-mix(in srgb, #2d5016 10%, white)`.
    expect(surfaces).toContain('#f4ebe3')
    expect(surfaces).toContain('#eaeee8')
  })

  it('thème par défaut : chaque surface tient 4,5:1 en texte et 3:1 en accent', () => {
    const { texte, accent } = couleursSommaire(DEFAUT)
    for (const s of surfacesSommaire(DEFAUT)) {
      expect(mesurerLisibilite(texte, s).lisible, `texte sur ${s}`).toBe(true)
      expect(mesurerLisibilite(accent, s, SEUIL_COMPOSANT).lisible, `accent sur ${s}`).toBe(true)
    }
    expect(formaterRatio(mesurerLisibilite(texte, pireSurfaceSommaire(DEFAUT)).ratio)).toBe('6,1:1')
    expect(formaterRatio(mesurerLisibilite(accent, pireSurfaceSommaire(DEFAUT)).ratio)).toBe('3:1')
  })

  it('TÉMOIN anti-tautologie : l’encre d’accent du site en TEXTE échoue au thème par défaut', () => {
    const { accent } = couleursSommaire(DEFAUT)
    const echecs = surfacesSommaire(DEFAUT).filter((s) => !mesurerLisibilite(accent, s).lisible)
    expect(echecs.length).toBeGreaterThan(0)
  })

  it('thème jaune : les deux défauts sont « peu lisibles » (le badge de la 3b le dira)', () => {
    const { texte, accent } = couleursSommaire(JAUNE)
    expect({ texte, accent }).toEqual({ texte: '#7c9470', accent: '#9f8e00' })
    const pire = pireSurfaceSommaire(JAUNE)
    expect(pire).toBe('#ebe5b0')
    expect(mesurerLisibilite(texte, pire).lisible).toBe(false)
    expect(mesurerLisibilite(accent, pire, SEUIL_COMPOSANT).lisible).toBe(false)
  })

  it('accent blanc : l’encre du site assombrit le blanc en `#8d8d8d`, « peu lisible » en accent', () => {
    const { accent } = couleursSommaire(ACCENT_BLANC)
    expect(accent).toBe('#8d8d8d')
    expect(formaterRatio(mesurerLisibilite(accent, pireSurfaceSommaire(ACCENT_BLANC), SEUIL_COMPOSANT).ratio)).toBe('2,3:1')
    expect(mesurerLisibilite(accent, pireSurfaceSommaire(ACCENT_BLANC), SEUIL_COMPOSANT).lisible).toBe(false)
  })

  it('le ratio passe par `contrastRatio` (aucune seconde implémentation)', () => {
    const { texte } = couleursSommaire(DEFAUT)
    const pire = pireSurfaceSommaire(DEFAUT)
    expect(mesurerLisibilite(texte, pire).ratio).toBe(contrastRatio(texte, pire))
  })
})

/**
 * Story backlog-sommaire-3b (AC2, R3-10) : un champ réglé passe avant le défaut, et la pire surface
 * se recalcule avec l'accent RÉGLÉ (les fonds teintés en sont faits).
 */
describe('backlog-sommaire-3b (AC2) : couleurs du sommaire avec un champ réglé', () => {
  const DEGRADE = 21

  it('texte réglé : `couleursSommaire` rend le champ, l’accent garde son défaut', () => {
    expect(couleursSommaire(resolveTheme({ toc_text_color: '#1e3a8a' }))).toEqual({ texte: '#1e3a8a', accent: '#a76528' })
  })

  it('accent réglé : `couleursSommaire` rend le champ, et les fonds teintés de la mesure en sont faits', () => {
    const theme = resolveTheme({ toc_accent_color: '#1e3a8a' })
    expect(couleursSommaire(theme)).toEqual({ texte: '#2d5016', accent: '#1e3a8a' })
    const surfaces = surfacesSommaire(theme)
    const degrade = surfaces.slice(0, DEGRADE)
    // La ligne courante : le dégradé recouvert de l'accent RÉGLÉ à 12 %, pas de l'encre du site.
    const courantes = degrade.map((s) => compositeOver('#1e3a8a', s, MELANGE_SOMMAIRE.sommaire.courante / 100))
    expect(surfaces.slice(2 * DEGRADE, 3 * DEGRADE)).toEqual(courantes)
    // Story backlog-sommaire-12 : le cumul d'une pilule enfoncée posée sur la ligne courante.
    expect(surfaces.slice(3 * DEGRADE)).toEqual(courantes.map((s) => compositeOver('#1e3a8a', s, MELANGE_SOMMAIRE.sommaire.pilule / 100)))
    expect(pireSurfaceSommaire(theme)).not.toBe(pireSurfaceSommaire(resolveTheme(undefined)))
  })

  it('accent du sommaire réglé blanc : les fonds teintés éclaircissent, la pire surface est le dégradé seul', () => {
    const theme = resolveTheme({ toc_accent_color: '#ffffff' })
    expect(couleursSommaire(theme).accent).toBe('#ffffff')
    const surfaces = surfacesSommaire(theme)
    const degrade = surfaces.slice(0, DEGRADE)
    const pire = pireSurfaceSommaire(theme)
    expect(degrade).toContain(pire)
    const plusSombreDuDegrade = degrade.reduce((a, b) => (relativeLuminance(b) < relativeLuminance(a) ? b : a))
    expect(pire).toBe(plusSombreDuDegrade)
    // Aucun recouvrement ne l'assombrit : chaque surface teintée est au moins aussi claire que son point.
    for (let i = 0; i < DEGRADE; i++) {
      expect(relativeLuminance(surfaces[DEGRADE + i])).toBeGreaterThanOrEqual(relativeLuminance(degrade[i]))
      expect(relativeLuminance(surfaces[2 * DEGRADE + i])).toBeGreaterThanOrEqual(relativeLuminance(degrade[i]))
    }
  })

  it('TÉMOIN : au défaut, la pire surface est une surface teintée, plus sombre que tout le dégradé seul', () => {
    const theme = resolveTheme(undefined)
    expect(surfacesSommaire(theme).slice(0, DEGRADE)).not.toContain(pireSurfaceSommaire(theme))
  })
})
