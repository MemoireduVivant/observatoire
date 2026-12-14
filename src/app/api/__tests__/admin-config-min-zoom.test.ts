// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin`. **AC3 : le recul maximal survit-il vraiment à
 * l'écriture ?** Modèle : `admin-config-max-zoom.test.ts` (26-15).
 *
 * ⚠️ **On asserte la VALEUR ÉCRITE (l'argument de `pool.query`), jamais le seul code de retour** :
 * `representationsConfigSchema` est en mode **strip** et `saveAdminSection` écrit la SORTIE du
 * parse. Un `min_zoom` non déclaré à la racine du schéma rendrait 200, un toast vert, et une ligne
 * en base sans la propriété (le bug de 26-11).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/db')>()),
  default: { query: vi.fn() },
}))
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
import { getRadialDepth } from '@/lib/especes/radialTreeDepth'
import {
  MIN_ZOOM_CHOICES,
  ZOOMABLE_REPRESENTATION_IDS,
  getMaxZoom,
  readStoredMinZoom,
} from '@/lib/especes/zoomLimits'

const mockQuery = vi.mocked(pool.query)

function postReq(key: string, data: unknown): Request {
  return new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key, data }),
  })
}

/** La valeur JSONB réellement passée à `pool.query` (2ᵉ paramètre positionnel de l'INSERT). */
function valeurEcrite(): unknown {
  const params = mockQuery.mock.calls[0][1] as unknown[]
  return JSON.parse(params[1] as string)
}

function ecritureOk() {
  mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
}

beforeEach(() => {
  mockQuery.mockReset()
})

describe('AC3 : `min_zoom` traverse le `strip` de Zod', () => {
  it.each([...MIN_ZOOM_CHOICES])(
    '⭐ `min_zoom: %s` est accepté ET présent dans la valeur ÉCRITE',
    async (v) => {
      ecritureOk()
      const res = await POST(
        postReq('representations_config', { available: ['tree'], default: 'tree', min_zoom: v })
      )
      expect(res.status).toBe(200)
      expect(valeurEcrite()).toMatchObject({ min_zoom: v })
      expect(readStoredMinZoom(valeurEcrite())).toBe(v)
    }
  )

  it('⭐ cohabite avec les cinq `max_zoom` et `radial.default_depth` : tous survivent', async () => {
    ecritureOk()
    const blocs: Record<string, Record<string, unknown>> = Object.fromEntries(
      ZOOMABLE_REPRESENTATION_IDS.map((r, i) => [r, { max_zoom: 4 + i * 2 }])
    )
    blocs.radial = { ...blocs.radial, default_depth: 'famille' }
    await POST(
      postReq('representations_config', {
        available: ['tree', 'radial'],
        default: 'radial',
        min_zoom: 0.5,
        ...blocs,
      })
    )
    const ecrit = valeurEcrite()
    expect(readStoredMinZoom(ecrit)).toBe(0.5)
    expect(getRadialDepth(ecrit)).toBe('famille')
    ZOOMABLE_REPRESENTATION_IDS.forEach((r, i) => {
      expect(getMaxZoom(ecrit, r), r).toBe(4 + i * 2)
    })
  })

  it('payload sans `min_zoom` ⇒ accepté, propriété absente', async () => {
    ecritureOk()
    const res = await POST(postReq('representations_config', { available: ['tree'], default: 'tree' }))
    expect(res.status).toBe(200)
    expect(valeurEcrite()).not.toHaveProperty('min_zoom')
  })
})

describe('AC3 : hors liste : refus BRUYANT, jamais un arrondi ni un clamp', () => {
  // Pas de `NaN` : `JSON.stringify` l'écrit `null`, déjà dans la liste (cf. `admin-config-max-zoom`).
  // La route rend 422 sur un échec de schéma ; `[400, 422]` comme le test du plafond.
  it.each([0.6, 0.25, 1.5, '0.75', null])('`min_zoom: %j` ⇒ 4xx, AUCUNE écriture', async (v) => {
    const res = await POST(
      postReq('representations_config', { available: ['tree'], default: 'tree', min_zoom: v })
    )
    expect([400, 422]).toContain(res.status)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})
