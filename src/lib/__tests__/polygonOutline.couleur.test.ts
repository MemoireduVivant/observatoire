// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-28-contours-mailles-suivent-le-theme`, AC1 : une seule fonction de repli
 * pour la couleur des contours du thème, défauts lus dans `DEFAULT_THEME`.
 */
import { describe, it, expect } from 'vitest'
import { couleurContourTheme, couleursContourTheme } from '../polygonOutline'
import { DEFAULT_THEME } from '../themeResolve'

describe('backlog-admin-28 / AC1 : couleurContourTheme', () => {
  it('thème absent : les défauts du thème, dans les deux tons', () => {
    expect(couleurContourTheme(null, false)).toBe(DEFAULT_THEME.polygon_color_light)
    expect(couleurContourTheme(undefined, true)).toBe(DEFAULT_THEME.polygon_color_dark)
    // Le statu quo, écrit en dur une fois : le vert forêt sur fond clair, le blanc sur fond sombre.
    expect(couleurContourTheme(null, false)).toBe('#2d5016')
    expect(couleurContourTheme(null, true)).toBe('#ffffff')
  })

  it('thème partiel : le ton réglé suit le tenant, l’autre retombe sur son défaut', () => {
    const clairSeul = { polygon_color_light: '#123456' }
    expect(couleurContourTheme(clairSeul, false)).toBe('#123456')
    expect(couleurContourTheme(clairSeul, true)).toBe('#ffffff')
    const sombreSeul = { polygon_color_dark: '#abcdef' }
    expect(couleurContourTheme(sombreSeul, false)).toBe('#2d5016')
    expect(couleurContourTheme(sombreSeul, true)).toBe('#abcdef')
  })

  it('hex du tenant : rendu tel quel, dans les deux tons (hex court compris)', () => {
    const theme = { polygon_color_light: '#8b0000', polygon_color_dark: '#fc0' }
    expect(couleurContourTheme(theme, false)).toBe('#8b0000')
    expect(couleurContourTheme(theme, true)).toBe('#fc0')
  })

  it('une couleur illisible retombe sur le défaut de SON ton, jamais passée à MapLibre', () => {
    const casse = { polygon_color_light: 'vert', polygon_color_dark: '#zzzzzz' } as unknown as Parameters<typeof couleurContourTheme>[0]
    expect(couleurContourTheme(casse, false)).toBe('#2d5016')
    expect(couleurContourTheme(casse, true)).toBe('#ffffff')
  })

  it('couleursContourTheme : la paire des deux tons', () => {
    expect(couleursContourTheme(null)).toEqual({ claire: '#2d5016', sombre: '#ffffff' })
    expect(couleursContourTheme({ polygon_color_light: '#8b0000' })).toEqual({ claire: '#8b0000', sombre: '#ffffff' })
  })
})
