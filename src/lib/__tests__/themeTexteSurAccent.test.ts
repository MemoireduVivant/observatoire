// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-29-texte-sur-accent` : le texte posé sur la couleur d'accentuation se
 * règle (automatique, blanc, foncé). AC2 (noyau), AC3 (statu quo prouvé).
 *
 * D2 : absent veut dire automatique, le rendu d'avant la story. Aucune instance ne change
 * d'apparence à la livraison : la sortie de `resolveThemeVars` sans le champ est celle qu'elle
 * était, et forcer un choix ne touche qu'une variable, `--color-on-accent`.
 */
import { describe, it, expect } from 'vitest'
import { getContrastTextColor } from '@/utils/colors'
import {
  DEFAULT_THEME,
  TEXTE_SUR_ACCENT,
  resolveTheme,
  resolveThemeVars,
  texteSurAccent,
} from '../themeResolve'

/** biodivhdf (relevé du 2026-10-07), le défaut, un vert foncé, un jaune clair, un hex court. */
const ACCENTS = ['#cd853f', '#a76528', '#2d5016', '#ffe600', '#abc']

describe('AC2 : `texteSurAccent`, seule à décider de la couleur', () => {
  it('les deux encres sont celles que `getContrastTextColor` connaît déjà (D1)', () => {
    expect(TEXTE_SUR_ACCENT).toEqual({ white: '#ffffff', dark: '#1a1a1a' })
  })

  it.each(ACCENTS)('automatique délègue au meilleur des deux sur %s', (accent) => {
    const attendu = getContrastTextColor(accent.length === 4 ? '#aabbcc' : accent)
    expect(texteSurAccent(accent, 'auto')).toBe(attendu)
  })

  it('biodivhdf : automatique donne le foncé, blanc et foncé sont rendus tels quels', () => {
    expect(texteSurAccent('#cd853f', 'auto')).toBe('#1a1a1a')
    expect(texteSurAccent('#cd853f', 'white')).toBe('#ffffff')
    expect(texteSurAccent('#a76528', 'dark')).toBe('#1a1a1a')
  })

  it('un accent illisible ne lève jamais', () => {
    expect(() => texteSurAccent('rouge', 'auto')).not.toThrow()
    expect(texteSurAccent('rouge', 'white')).toBe('#ffffff')
  })
})

describe('AC2 : `resolveTheme` lit le champ, `auto` pour tout ce qui n’est pas un choix connu', () => {
  it.each([
    ['absent', {}, 'auto'],
    ['auto explicite', { on_accent_text: 'auto' }, 'auto'],
    ['blanc', { on_accent_text: 'white' }, 'white'],
    ['foncé', { on_accent_text: 'dark' }, 'dark'],
    ['chaîne inconnue', { on_accent_text: 'blanc' }, 'auto'],
    ['couleur', { on_accent_text: '#ffffff' }, 'auto'],
    ['nombre', { on_accent_text: 42 }, 'auto'],
    ['null', { on_accent_text: null }, 'auto'],
  ])('%s', (_cas, stocke, attendu) => {
    expect(resolveTheme(stocke).on_accent_text).toBe(attendu)
  })

  it('le défaut de la clé ne porte pas le champ (absent = automatique, jamais figé par instance)', () => {
    expect(DEFAULT_THEME).not.toHaveProperty('on_accent_text')
  })
})

describe('AC3 : statu quo prouvé, seule `--color-on-accent` bouge', () => {
  it.each(ACCENTS)('accent %s : sans le champ ou à `auto`, la sortie est celle d’avant la story', (accent) => {
    const sans = resolveThemeVars(resolveTheme({ accent_color: accent }))
    const auto = resolveThemeVars(resolveTheme({ accent_color: accent, on_accent_text: 'auto' }))
    expect(auto).toEqual(sans)
    // Avant la story : `getContrastTextColor(hex6(accent))`.
    expect(sans['--color-on-accent']).toBe(getContrastTextColor(accent.length === 4 ? '#aabbcc' : accent))
  })

  it.each([
    ['#cd853f', 'white', '#ffffff'],
    ['#cd853f', 'dark', '#1a1a1a'],
    [DEFAULT_THEME.accent_color as string, 'white', '#ffffff'],
    [DEFAULT_THEME.accent_color as string, 'dark', '#1a1a1a'],
  ] as const)('accent %s, choix %s : seule `--color-on-accent` change', (accent, choix, attendu) => {
    const auto = resolveThemeVars(resolveTheme({ ...DEFAULT_THEME, accent_color: accent }))
    const force = resolveThemeVars(resolveTheme({ ...DEFAULT_THEME, accent_color: accent, on_accent_text: choix }))
    expect(force['--color-on-accent']).toBe(attendu)
    expect({ ...force, '--color-on-accent': null }).toEqual({ ...auto, '--color-on-accent': null })
  })

  it('la variable est émise dans tous les cas (encre dérivée, jamais facultative)', () => {
    for (const choix of ['auto', 'white', 'dark', undefined]) {
      expect(resolveThemeVars(resolveTheme({ on_accent_text: choix }))).toHaveProperty('--color-on-accent')
    }
  })
})
