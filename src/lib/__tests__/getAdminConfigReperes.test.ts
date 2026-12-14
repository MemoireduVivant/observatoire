// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13b : les versions et dates de quelques clés, lues côté serveur pour
 * « Périmètre et accueil », dont les valeurs ne passent pas par `GET /api/admin/config`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const query = vi.fn()
vi.mock('@/lib/db', () => ({ default: { query: (...a: unknown[]) => query(...a) } }))

import { getAdminConfigReperes } from '@/lib/adminConfig'

beforeEach(() => query.mockReset())

describe('getAdminConfigReperes', () => {
  it('rend version et date par clé, en UNE requête paramétrée', async () => {
    const date = new Date('2026-10-03T10:00:00Z')
    query.mockResolvedValue({ rows: [{ key: 'app_mode', updated_at: date, version: '2026-10-03 10:00:00.123456+00' }] })
    const r = await getAdminConfigReperes(['app_mode', 'default_world'])
    expect(r).toEqual({
      app_mode: { version: '2026-10-03 10:00:00.123456+00', modifieA: date },
      // Ligne absente : `null` (le lot affirmera qu'elle n'existait pas), aucune date.
      default_world: { version: null, modifieA: null },
    })
    expect(query).toHaveBeenCalledTimes(1)
    const [sql, params] = query.mock.calls[0]
    expect(sql).toMatch(/updated_at::text AS version/)
    expect(sql).toMatch(/WHERE key = ANY\(\$1::text\[\]\)/)
    expect(params).toEqual([['app_mode', 'default_world']])
  })

  it('⛔ un secret n’est jamais lu : seuls les clés publiques et les réglages server-only affichés', async () => {
    query.mockResolvedValue({ rows: [] })
    const r = await getAdminConfigReperes(['app_mode', 'theme', 'admin_auth', 'login_attempts'])
    expect(query.mock.calls[0][1]).toEqual([['app_mode', 'theme']])
    // La date du dernier changement de mot de passe ne sort jamais, même demandée.
    expect(r?.admin_auth).toEqual({ version: null, modifieA: null })
  })

  it('base injoignable : `null`, jamais un throw', async () => {
    query.mockRejectedValueOnce(new Error('ECONNREFUSED'))
    expect(await getAdminConfigReperes(['app_mode'])).toBeNull()
  })
})
