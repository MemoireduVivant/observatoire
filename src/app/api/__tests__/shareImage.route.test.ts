// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `POST /api/share/image` (story `backlog-revue-demo`, AC1, constat B2-A-04) : un anonyme ne fait
 * plus grossir `share_images` sans borne. La charge est décodée et reconnue comme une image du format
 * déclaré, le corps doit être du JSON déclaré, une autre origine est refusée, et un plafond global
 * rend 429. Le partage depuis l'application (même origine, JSON, vraie image) passe comme avant.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { POST } from '../share/image/route'
import { PLAFOND_IMAGES_HEURE, PLAFOND_OCTETS_STOCKES } from '@/lib/shareImageCharge'

const mockQuery = vi.mocked(pool.query)

// Signatures réelles des trois formats, suivies de quelques octets.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)])
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)])
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(64, 3)])
const dataUrl = (mime: string, octets: Buffer) => `data:${mime};base64,${octets.toString('base64')}`

const ORIGINE = 'http://localhost'

function envoyer(
  corps: string,
  entetes: Record<string, string> = { 'content-type': 'application/json', origin: ORIGINE, 'sec-fetch-site': 'same-origin' },
) {
  return POST(new Request(`${ORIGINE}/api/share/image/`, { method: 'POST', headers: entetes, body: corps }))
}

/** Base simulée : la lecture du plafond rend `quota`, l'INSERT et la purge réussissent. */
function brancherBase(quota: { recentes: number; octets: number } = { recentes: 0, octets: 0 }) {
  mockQuery.mockImplementation((async (sql: unknown) => {
    const s = String(sql)
    if (s.includes('SELECT')) return { rows: [quota], rowCount: 1 }
    return { rows: [], rowCount: 1 }
  }) as never)
}

const inserts = () => mockQuery.mock.calls.filter((c) => String(c[0]).includes('INSERT INTO'))

beforeEach(() => {
  mockQuery.mockReset()
  brancherBase()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('POST /api/share/image : le partage depuis l’application', () => {
  it.each([
    ['image/png', PNG],
    ['image/jpeg', JPEG],
    ['image/webp', WEBP],
  ])('%s réelle, même origine, JSON : 200 et UUID, la chaîne est stockée telle quelle', async (mime, octets) => {
    const data = dataUrl(mime, octets)
    const res = await envoyer(JSON.stringify({ data }))
    expect(res.status).toBe(200)
    expect((await res.json()).id).toMatch(/^[0-9a-f-]{36}$/)
    expect(inserts()).toHaveLength(1)
    expect((inserts()[0][1] as string[])[1]).toBe(data)
  })

  it('sans en-tête Origin ni Sec-Fetch-Site (client hors navigateur), JSON déclaré : accepté', async () => {
    const res = await envoyer(JSON.stringify({ data: dataUrl('image/png', PNG) }), { 'content-type': 'application/json' })
    expect(res.status).toBe(200)
  })

  it('Content-Type JSON avec jeu de caractères : accepté', async () => {
    const res = await envoyer(JSON.stringify({ data: dataUrl('image/png', PNG) }), {
      'content-type': 'application/json; charset=utf-8',
      origin: ORIGINE,
    })
    expect(res.status).toBe(200)
  })
})

describe('POST /api/share/image : ce qui est refusé, sans rien écrire', () => {
  it('un corps qui n’est pas du JSON déclaré (text/plain, requête « simple ») : 415', async () => {
    const res = await envoyer(JSON.stringify({ data: dataUrl('image/png', PNG) }), {
      'content-type': 'text/plain;charset=UTF-8',
      origin: ORIGINE,
    })
    expect(res.status).toBe(415)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('une autre origine : 403', async () => {
    const res = await envoyer(JSON.stringify({ data: dataUrl('image/png', PNG) }), {
      'content-type': 'application/json',
      origin: 'https://ailleurs.example',
    })
    expect(res.status).toBe(403)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('Sec-Fetch-Site cross-site, même sans Origin : 403', async () => {
    const res = await envoyer(JSON.stringify({ data: dataUrl('image/png', PNG) }), {
      'content-type': 'application/json',
      'sec-fetch-site': 'cross-site',
    })
    expect(res.status).toBe(403)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('une chaîne qui n’est pas du base64 derrière le bon préfixe : 400', async () => {
    const res = await envoyer(JSON.stringify({ data: 'data:image/png;base64,' + '!'.repeat(4000) }))
    expect(res.status).toBe(400)
    expect(inserts()).toHaveLength(0)
  })

  it('du base64 valide qui n’est pas une image : 400', async () => {
    const res = await envoyer(JSON.stringify({ data: dataUrl('image/png', Buffer.alloc(3000, 0x41)) }))
    expect(res.status).toBe(400)
    expect(inserts()).toHaveLength(0)
  })

  it('une signature qui ne correspond pas au format déclaré (JPEG annoncé PNG) : 400', async () => {
    const res = await envoyer(JSON.stringify({ data: dataUrl('image/png', JPEG) }))
    expect(res.status).toBe(400)
    expect(inserts()).toHaveLength(0)
  })

  it('un format hors liste (SVG) : 400', async () => {
    const res = await envoyer(JSON.stringify({ data: 'data:image/svg+xml;base64,PHN2Zy8+' }))
    expect(res.status).toBe(400)
  })

  it('au-delà de la taille réelle permise : 413', async () => {
    const grosse = Buffer.concat([PNG, Buffer.alloc(200 * 1024, 7)])
    const res = await envoyer(JSON.stringify({ data: dataUrl('image/png', grosse) }))
    expect(res.status).toBe(413)
    expect(inserts()).toHaveLength(0)
  })

  it(`plafond global : au-delà de ${PLAFOND_IMAGES_HEURE} images sur l’heure, 429 sans INSERT`, async () => {
    brancherBase({ recentes: PLAFOND_IMAGES_HEURE, octets: 0 })
    const res = await envoyer(JSON.stringify({ data: dataUrl('image/png', PNG) }))
    expect(res.status).toBe(429)
    expect(inserts()).toHaveLength(0)
  })

  it('plafond global : volume stocké atteint, 429 sans INSERT', async () => {
    brancherBase({ recentes: 0, octets: PLAFOND_OCTETS_STOCKES })
    const res = await envoyer(JSON.stringify({ data: dataUrl('image/png', PNG) }))
    expect(res.status).toBe(429)
    expect(inserts()).toHaveLength(0)
  })

  it('la lecture du plafond porte sur la table du schéma courant et sur les 30 jours de rétention', async () => {
    await envoyer(JSON.stringify({ data: dataUrl('image/png', PNG) }))
    const lecture = mockQuery.mock.calls.find((c) => String(c[0]).includes('SELECT'))!
    expect(String(lecture[0])).toMatch(/share_images/)
    expect(String(lecture[0])).toMatch(/30 days/)
    expect(String(lecture[0])).toMatch(/1 hour/)
  })
})
