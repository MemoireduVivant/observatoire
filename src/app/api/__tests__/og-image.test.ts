// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-33 (AC1, D1) : `GET /api/og-image` sert l'image de partage réglée par
 * l'admin, et passe par la barrière comme toute route (barrière activée : 401, cohérent avec D11).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const config = vi.hoisted(() => ({ og_image: { data: '' } }))
vi.mock('@/lib/adminConfigEffective', () => ({
  getAdminConfigForRequest: async () => config,
}))

const etatAcces = vi.hoisted(() => ({ courant: { kind: 'desactivee' } as { kind: string; version?: number } }))
vi.mock('@/lib/siteAccessEtat', () => ({
  lireEtatSiteAccess: async () => etatAcces.courant,
  invalidateSiteAccessCache: () => {},
}))

import { GET } from '../og-image/route'

const OCTETS = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]
const JPEG = `data:image/jpeg;base64,${Buffer.from(OCTETS).toString('base64')}`

const requete = () => new Request('https://obs.example/api/og-image/?v=abc')

beforeEach(() => {
  config.og_image = { data: '' }
  etatAcces.courant = { kind: 'desactivee' }
})

describe('GET /api/og-image', () => {
  it('JPEG en base64 : 200, les octets décodés, le type du préfixe, un cache long', async () => {
    config.og_image = { data: JPEG }
    const res = await GET(requete())
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/jpeg')
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=86400')
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual(OCTETS)
  })

  it('PNG : le type suit le préfixe', async () => {
    config.og_image = { data: `data:image/png;base64,${Buffer.from([0x89, 0x50]).toString('base64')}` }
    const res = await GET(requete())
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/png')
  })

  it.each([
    ['vide', ''],
    ['une URL', 'https://cdn.example/a.jpg'],
    ['un SVG', `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`],
    ['un base64 illisible', 'data:image/jpeg;base64,***'],
  ])('%s : 404', async (_cas, data) => {
    config.og_image = { data }
    expect((await GET(requete())).status).toBe(404)
  })

  it('barrière activée, sans cookie : 401, l’image ne sort pas', async () => {
    etatAcces.courant = { kind: 'activee', version: 3 }
    config.og_image = { data: JPEG }
    expect((await GET(requete())).status).toBe(401)
  })
})
