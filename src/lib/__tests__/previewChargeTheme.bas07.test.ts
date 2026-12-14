// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-07-theme-anatomie`, AC-BAS-4 : la charge que fabrique le bac à sable pour
 * `theme` reste ACCEPTÉE après le changement du schéma de preview (`themeSchema.partial()`,
 * `chart_ramp` en `length(7)`).
 *
 * ⚠️ Le rejet est muet et EN BLOC (`.strict()`) : une charge `theme` refusée ferait tomber tout le
 * lien, logo et textes compris. La mesure passe par la chaîne de production
 * (`construireChargePreview`, compression comprise), puis par le juge (`parsePreviewParam`).
 */
import { describe, it, expect } from 'vitest'
import { construireChargePreview } from '@/lib/previewCharge'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { DEFAULT_THEME } from '@/lib/themeResolve'

const ORIGINE = 'https://bas-biodivhdf.memoireduvivant.com'

describe('AC-BAS-4 — la charge `theme` du bac à sable reste acceptée', () => {
  it.each([
    ['le défaut de la clé (ce que capture une instance vierge)', DEFAULT_THEME],
    [
      'un thème complet en mode manuel',
      {
        primary_ramp: ['#1b4965', '#2c6e8f'],
        background_ramp: ['#e07a5f', '#3d405b'],
        chart_ramp: ['#264653', '#2a9d8f', '#8ab17d', '#e9c46a', '#f4a261', '#e76f51', '#9b2226'],
        background_auto: false,
        accent_color: '#b5543c',
        polygon_color_light: '#1b4965',
        polygon_color_dark: '#f1faee',
        icon_color: '#7a3b2e',
      },
    ],
    ['un thème partiel (accent seul), désormais légal au preview', { accent_color: '#ffe600' }],
    ['story 29 : le texte sur l’accent seul', { on_accent_text: 'white' }],
  ])('%s', async (_cas, theme) => {
    const charge = await construireChargePreview(new Map([['theme', theme]]), ORIGINE)
    expect(charge.retirees).toEqual([])
    expect(charge.retenues).toEqual(['theme'])
    const decode = parsePreviewParam(charge.param) as Record<string, unknown> | null
    expect(decode, 'le lien produit est REJETÉ par le schéma de preview').not.toBeNull()
    expect(decode?.theme).toEqual(theme)
  })
})
