// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-images-admin-config` — **AC7 / AC8 au niveau ROUTE.**
 *
 * ⛔ Pourquoi au niveau route et pas seulement dans `saveAdminSection` : AC7 exige un refus
 * **BRUYANT**. Le code HTTP fait partie du contrat — un refus rendu en 200 serait un « toast
 * vert » et l'admin croirait son image enregistrée. C'est la classe d'échec MUET que le dépôt
 * documente partout ailleurs.
 *
 * ⚠️ On assert le CORPS du refus, pas seulement le statut : le message doit nommer le champ et
 * son poids (AC7). Un test qui ne lit que le statut serait vert sur un message illisible.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('@/auth', () => ({ auth: vi.fn(async () => ({ user: { name: 'admin' } })) }))
vi.mock('@/lib/csrf', () => ({ requireCsrfHeader: vi.fn(() => null) }))
vi.mock('@/lib/betaFeatures', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  invalidateBetaFeaturesCache: vi.fn(),
}))
vi.mock('@/lib/appMode', () => ({
  invalidateAppModeCache: vi.fn(),
  invalidateDefaultWorldCache: vi.fn(),
}))

import pool from '@/lib/db'
import { POST } from '../admin/config/route'
import { PLAFOND_CHAMP_IMAGE_CARACTERES } from '@/lib/adminImageBudget'

const mockQuery = vi.mocked(pool.query)

function postReq(key: string, data: unknown): Request {
  return new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key, data }),
  })
}

function image(caracteres: number, graine = 'A'): string {
  const prefixe = 'data:image/jpeg;base64,'
  return prefixe + graine.repeat(Math.max(1, caracteres - prefixe.length))
}

const LOGO_BASE = { alt: 'Observatoire', href: '/' }

beforeEach(() => {
  mockQuery.mockReset()
})

describe('POST /api/admin/config — plafond d’images (AC7)', () => {
  it('refuse en 422 BRUYANT, en nommant le champ et son poids', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // droit d'antériorité : rien en base
    const trop = image(PLAFOND_CHAMP_IMAGE_CARACTERES + 1_000)

    const res = await POST(postReq('logo', { ...LOGO_BASE, data: trop }))
    expect(res.status).toBe(422)
    const body = (await res.json()) as { error: string }
    expect(body.error).toContain('logo.data')
    expect(body.error).toContain(String(trop.length))

    // ⛔ Rien n'a été écrit : ni clamp, ni troncature, ni écriture partielle.
    expect(mockQuery.mock.calls.some((c) => /INSERT INTO/i.test(String(c[0])))).toBe(false)
  })

  it('un SVG portant <script> est refusé en 422 par la porte serveur (AC6)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const svg =
      'data:image/svg+xml;base64,' +
      Buffer.from('<svg xmlns="x"><script>alert(1)</script></svg>', 'utf8').toString('base64')

    const res = await POST(postReq('logo', { ...LOGO_BASE, data: svg }))
    expect(res.status).toBe(422)
    expect(((await res.json()) as { error: string }).error).toContain('<script>')
  })

  it('une image sous plafond passe en 200', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ updated_at: new Date('2026-09-13T10:00:00Z') }],
    } as never)
    const res = await POST(postReq('logo', { ...LOGO_BASE, data: image(80_000) }))
    expect(res.status).toBe(200)
  })
})

describe('POST /api/admin/config — droit d’antériorité (AC8)', () => {
  it('⛔ l’écran reste ENREGISTRABLE quand la valeur hors plafond est déjà en base', async () => {
    const heritee = image(PLAFOND_CHAMP_IMAGE_CARACTERES + 9_000, 'H')
    mockQuery.mockResolvedValueOnce({ rows: [{ value: { ...LOGO_BASE, data: heritee } }] } as never)
    mockQuery.mockResolvedValueOnce({
      rows: [{ updated_at: new Date('2026-09-13T10:00:00Z') }],
    } as never)

    const res = await POST(
      postReq('logo', { ...LOGO_BASE, alt: 'texte alternatif corrigé', data: heritee }),
    )
    expect(res.status).toBe(200)
    expect(mockQuery.mock.calls.some((c) => /INSERT INTO/i.test(String(c[0])))).toBe(true)
  })
})
