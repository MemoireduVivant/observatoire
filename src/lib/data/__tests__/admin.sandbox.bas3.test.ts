// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story BAS-3 — **T7 / AC13, second call-site : `postAdminMutation`.**
 *
 * ⚠️ `postAdminMutation` ne lisait PAS le corps de la réponse (`if (!res.ok) throw new
 * Error('Erreur ' + res.status)`). Il faut donc le lire **sans casser les appelants**, qui
 * n'attendent qu'un rejet — d'où une erreur nommée qui reste une `Error` ordinaire, avec le
 * message honnête pour message.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveStatInfo, resetAdminConfig } from '../admin'
import { SANDBOX_LECTURE_SEULE, MESSAGE_REFUS_SANDBOX, estRefusSandbox } from '@/lib/sandboxAdmin'

const reponse = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
})

const APPELS = [
  ['saveStatInfo', () => saveStatInfo('x', {})],
  // `saveChoroplethAdminConfig` a quitté le module (story backlog-admin-05) : le style de la
  // carte est la clé `choropleth_style`, écrite par `useAdminConfig.save` comme les autres.
  ['resetAdminConfig', () => resetAdminConfig()],
] as const

beforeEach(() => { vi.unstubAllGlobals() })

describe('BAS-3 / AC13 — les mutations de `data/admin.ts` rejettent avec le message honnête', () => {
  it.each(APPELS)('%s ⇒ rejet reconnaissable par `estRefusSandbox`', async (_nom, appel) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    await expect(appel()).rejects.toSatisfy((e: unknown) => estRefusSandbox(e))
  })

  it.each(APPELS)('%s ⇒ le message PORTE la phrase honnête (les écrans affichent `err.message`)', async (_nom, appel) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    await expect(appel()).rejects.toThrow(MESSAGE_REFUS_SANDBOX)
  })

  it.each(APPELS)('%s ⇒ un 403 CSRF reste une erreur ORDINAIRE (G5)', async (_nom, appel) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: 'CSRF check failed' })))
    await expect(appel()).rejects.toSatisfy((e: unknown) => !estRefusSandbox(e))
  })

  it.each(APPELS)('%s ⇒ une vraie panne (500) reste une erreur ordinaire', async (_nom, appel) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(500, { error: 'boom' })))
    await expect(appel()).rejects.toSatisfy((e: unknown) => !estRefusSandbox(e))
  })

  it.each(APPELS)('%s ⇒ le succès ne rejette pas (contrôle positif)', async (_nom, appel) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(200, { ok: true })))
    await expect(appel()).resolves.toBeUndefined()
  })

  it('`estRefusSandbox` ne se laisse pas berner par un message recopié', () => {
    // ⛔ Le prédicat porte sur un TYPE d'erreur, pas sur une comparaison de chaîne : un
    // message d'erreur venu du serveur ne doit jamais pouvoir se faire passer pour un refus
    // de bac à sable côté client.
    expect(estRefusSandbox(new Error(MESSAGE_REFUS_SANDBOX))).toBe(false)
    expect(estRefusSandbox(null)).toBe(false)
    expect(estRefusSandbox('sandbox_lecture_seule')).toBe(false)
  })
})
