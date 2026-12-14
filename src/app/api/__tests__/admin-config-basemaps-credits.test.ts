// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-2 (AC1, AC2) : les crédits des fonds custom à l'écriture.
 *
 * - AC1 : `credits?: { label, href? }[]`, trois au plus, lien https sans identifiants ; au-delà,
 *   ou un lien `http:`/`javascript:`/`data:`, l'écriture est refusée. ⚠️ L'AC dit « 400 » : la route
 *   répond 422 à tout payload que le schéma rejette (convention du dépôt), c'est ce code qui est tenu.
 * - AC2 : la sortie de l'assainisseur (`sanitizeStoredBasemaps`), re-postée telle quelle, répond
 *   200, y compris sur une valeur stockée abîmée. Le serveur tolère un fond sans crédit.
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
import { sanitizeStoredBasemaps } from '@/lib/basemapConfig'

const mockQuery = vi.mocked(pool.query)

function postReq(key: string, data: unknown): Request {
  return new Request('http://localhost/api/admin/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ key, data }),
  })
}

const base = {
  predefined: ['basic-v2'],
  dark_basemaps: [],
  api_keys: {},
  labels: {},
  default: 'basic-v2',
}
const fond = { key: 'custom-1', name: 'OpenTopoMap', url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png' }
const avecCredits = (credits: unknown) => ({ ...base, custom: [{ ...fond, credits }] })

const poster = async (data: unknown) => {
  mockQuery.mockResolvedValue({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
  return POST(postReq('basemaps', data))
}

beforeEach(() => {
  mockQuery.mockReset()
})

describe('AC1 : le schéma des crédits', () => {
  it('200 : deux crédits, l’un avec lien https', async () => {
    const res = await poster(
      avecCredits([
        { label: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
        { label: '© OpenTopoMap (CC-BY-SA)' },
      ]),
    )
    expect(res.status).toBe(200)
  })

  it('200 : le serveur tolère un fond sans crédit', async () => {
    expect((await poster({ ...base, custom: [fond] })).status).toBe(200)
  })

  it('422 : quatre crédits', async () => {
    const res = await poster(avecCredits([{ label: 'A' }, { label: 'B' }, { label: 'C' }, { label: 'D' }]))
    expect(res.status).toBe(422)
  })

  it.each([
    ['http:', 'http://www.openstreetmap.org/copyright'],
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,<b>x</b>'],
    ['identifiants', 'https://moi:secret@exemple.org/'],
    ['trop longue', `https://exemple.org/${'a'.repeat(2048)}`],
  ])('422 : lien %s', async (_cas, href) => {
    expect((await poster(avecCredits([{ label: 'OSM', href }]))).status).toBe(422)
  })

  it.each([
    ['vide', ''],
    ['blanc', '   '],
    ['121 caractères', 'x'.repeat(121)],
  ])('422 : libellé %s', async (_cas, label) => {
    expect((await poster(avecCredits([{ label }]))).status).toBe(422)
  })

  it('422 : du HTML stocké sous une clé étrangère', async () => {
    expect((await poster(avecCredits([{ label: 'OSM', html: '<b>OSM</b>' }]))).status).toBe(422)
  })
})

describe('AC2 : la sortie de l’assainisseur se re-poste en 200', () => {
  it('une valeur stockée abîmée, assainie, est acceptée', async () => {
    const stockee = {
      ...base,
      custom: [
        {
          ...fond,
          credits: [
            { label: 'OSM', href: 'https://www.openstreetmap.org/copyright' },
            { label: 'Piège', href: 'javascript:alert(1)' },
            { label: '' },
            { label: 'B' },
            { label: 'C' },
            { label: 'D' },
          ],
        },
        { ...fond, key: 'custom-2', credits: 'pas une liste' },
      ],
    }
    expect((await poster(stockee)).status).toBe(422)
    expect((await poster({ ...base, ...sanitizeStoredBasemaps(stockee) })).status).toBe(200)
  })
})
