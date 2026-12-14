// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-13` (partie D, AC10, AC12) : la porte fusionne le thème du
 * preview champ par champ sur la base, puis SUPPRIME les champs que le preview porte à `null`
 * (« Automatique », « Rétablir… »). Aucun lecteur aval ne voit de `null`.
 */
import { describe, it, expect, vi } from 'vitest'
import { CHAMPS_THEME } from '../themeResolve'

// Une base qui pose TOUS les champs du thème : chaque retrait doit se voir.
const LIVE = {
  theme: Object.fromEntries(Object.keys(CHAMPS_THEME).map((champ) => [champ, `stocke-${champ}`])),
  logo: { url: '/live.png' },
}

vi.mock('../adminConfig', () => ({
  getAdminConfigCached: vi.fn(async () => ({ theme: { accent_color: '#cache0' } })),
  getAdminConfig: vi.fn(async () => LIVE),
}))

const { getEffectiveAdminConfig } = await import('../adminConfigEffective')

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64')

describe('fusion du thème : `null` retire le champ stocké', () => {
  it.each(Object.keys(CHAMPS_THEME))('`theme.%s: null` : la configuration effective n’a plus la clé (AC10)', async (champ) => {
    const res = await getEffectiveAdminConfig(b64({ theme: { [champ]: null } }))
    const theme = res.theme as Record<string, unknown>
    expect(theme).not.toHaveProperty(champ)
    // Les autres champs stockés survivent, et la section voisine aussi.
    expect(Object.keys(theme)).toHaveLength(Object.keys(CHAMPS_THEME).length - 1)
    expect(res.logo).toBe(LIVE.logo)
  })

  it('un retrait et une valeur dans le même lien : l’un retire, l’autre remplace', async () => {
    const res = await getEffectiveAdminConfig(b64({ theme: { on_accent_text: null, accent_color: '#ffe600' } }))
    const theme = res.theme as Record<string, unknown>
    expect(theme).not.toHaveProperty('on_accent_text')
    expect(theme.accent_color).toBe('#ffe600')
    expect(Object.values(theme)).not.toContain(null)
  })

  it('ne mute jamais le thème rendu par la base', async () => {
    await getEffectiveAdminConfig(b64({ theme: { on_accent_text: null } }))
    expect(LIVE.theme.on_accent_text).toBe('stocke-on_accent_text')
  })
})
