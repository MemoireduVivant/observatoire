// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-4-partage` (BAS-4) — **T3 / AC1, AC2, AC11 : l'accrochage
 * de l'accumulateur sur la branche du refus.**
 *
 * ⛔ **Le point d'écriture est la SOURCE de la charge, jamais la configuration relue** (D1).
 * Ce test vérifie que le payload capturé est celui que l'écran vient de poster — c'est-à-dire
 * exactement ce que `previewAdminConfigSchema` peut porter, puisque `ADMIN_SCHEMAS[key]` et
 * `previewAdminConfigSchema.shape[key]` référencent le MÊME objet de schéma (F1).
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { useAdminConfig } from '../useAdminConfig'
import {
  SandboxChargeProvider,
  useSandboxCharge,
} from '@/components/admin/SandboxChargeProvider'
import { SANDBOX_LECTURE_SEULE, MESSAGE_REFUS_SANDBOX } from '@/lib/sandboxAdmin'

const reponse = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
})

const refusSandbox = () =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))

/** Le hook ET l'accumulateur, sous le même provider — la situation réelle du layout admin. */
const rendreSousProvider = () =>
  renderHook(() => ({ config: useAdminConfig(), charge: useSandboxCharge() }), {
    wrapper: SandboxChargeProvider,
  })

beforeEach(() => {
  vi.unstubAllGlobals()
})

describe('BAS-4 / AC1 — un réglage refusé est ENREGISTRÉ, section complète', () => {
  it('la clé et le payload POSTÉ atterrissent dans l’accumulateur', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    const theme = { primary_ramp: ['#aa0000'], accent_color: '#00ff00' }
    await act(async () => { await result.current.config.save('theme', theme) })
    expect(result.current.charge.entrees.get('theme')).toEqual(theme)
  })

  it('le toast honnête existant est INCHANGÉ (le lot ne rougit pas à chaque clic)', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => { await result.current.config.save('editorial', {}) })
    expect(result.current.config.toast.message).toBe(MESSAGE_REFUS_SANDBOX)
    expect(result.current.config.toast.isError).toBe(false)
  })

  it('dernière écriture GAGNANTE par clé — le visiteur peut se raviser', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => { await result.current.config.save('theme', { v: 1 }) })
    await act(async () => { await result.current.config.save('theme', { v: 2 }) })
    expect(result.current.charge.entrees.get('theme')).toEqual({ v: 2 })
    expect(result.current.charge.entrees.size).toBe(1)
  })
})

describe('BAS-4 / AC2 — l’accumulateur survit à la navigation entre écrans', () => {
  it('trois réglages faits sur trois écrans produisent UNE seule charge', async () => {
    // ⚠️ La navigation entre les 10 écrans ouverts est DOUCE (`AdminSidebar`) : le provider vit
    // dans le LAYOUT, donc il n'est pas démonté. C'est exactement ce que ce test simule — trois
    // `save` successifs sous le même provider, comme trois écrans successifs.
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => { await result.current.config.save('theme', { a: 1 }) })
    await act(async () => { await result.current.config.save('layers_config', { b: 2 }) })
    await act(async () => { await result.current.config.save('editorial', { c: 3 }) })
    expect([...result.current.charge.entrees.keys()]).toEqual([
      'theme',
      'layers_config',
      'editorial',
    ])
  })
})

describe('BAS-4 / AC11 — ⛔ zéro régression hors bac à sable', () => {
  it('une écriture qui RÉUSSIT n’enregistre rien (le refus 403 n’a pas lieu)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(reponse(200, { updated_at: new Date().toISOString() }))
    )
    const { result } = rendreSousProvider()
    await act(async () => { await result.current.config.save('theme', { a: 1 }) })
    expect(result.current.charge.entrees.size).toBe(0)
    expect(result.current.config.toast.message).toBe('Modifications enregistrées')
  })

  it('un 403 CSRF n’enregistre rien non plus — les deux 403 restent distincts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: 'CSRF check failed' })))
    const { result } = rendreSousProvider()
    await act(async () => { await result.current.config.save('theme', { a: 1 }) })
    expect(result.current.charge.entrees.size).toBe(0)
    expect(result.current.config.toast.isError).toBe(true)
  })

  it('⛔ HORS PROVIDER, le hook se comporte à l’identique et ne lève JAMAIS', async () => {
    // `useAdminConfig` est consommé par 13+ écrans et mocké dans autant de fichiers de tests :
    // exiger un provider casserait une suite que cette story ne touche pas (D3).
    refusSandbox()
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => { await result.current.save('theme', { a: 1 }) })
    expect(result.current.toast.message).toBe(MESSAGE_REFUS_SANDBOX)
    expect(result.current.dernierRefusSandbox()).toBe(true)
  })
})
