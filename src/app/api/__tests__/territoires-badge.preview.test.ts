// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-2-routes-api` (BAS-2) — **AC8 : la fuite franche du badge.**
 *
 * ## Pourquoi ce fichier existe, alors que la route n'a aucun appelant client
 *
 * `/api/territoires/badge` **ne dépendait pas de cette story pour fuir**, et c'est ce qui la
 * rendait dangereuse. Elle lit `getAdminConfigForRequestFrais()`, en tire les couleurs du thème
 * et le libellé du site — deux clés **prévisualisables depuis BAS-0** —, les **peint dans le
 * PNG**, puis écrit `s-maxage=86400` **en littéral**, sans `netlify-vary`.
 *
 * ⚠️ **Sa fuite n'est pas celle des 8 autres, et il faut le dire juste** (précision de revue
 * adverse) : les autres routes portent un `netlify-vary` FERMÉ, qui fait collapser l'URL nue et
 * l'URL prévisualisée sur la même entrée. Ici il n'y en a aucun, donc le CDN varie sur la query
 * entière et l'URL nue garde son image propre. Ce qui est déposé dans le cache PARTAGÉ, c'est
 * l'image prévisualisée servie 24 h à **tout porteur du même lien** — celui que BAS-4 est fait
 * pour partager. Un cran en dessous, indésirable pareil, même remède.
 *
 * Elle n'est atteinte que par le snippet d'intégration, c'est-à-dire par une URL **externe** :
 * aucun inventaire de `fetch` ne pouvait la trouver. C'est le rideau de cache (AC7) qui la
 * désigne, et une valve aurait été un mensonge.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const porteUnPreview = vi.fn(async () => false)

vi.mock('@/lib/adminConfigEffective', async () => ({
  getAdminConfigForRequestFrais: async () =>
    (await vi.importActual<typeof import('@/lib/adminConfig')>('@/lib/adminConfig')).getAdminConfig(),
  requetePorteUnPreview: () => porteUnPreview(),
}))

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  return { ...reel, default: { query: vi.fn() } }
})
vi.mock('satori', () => ({ default: vi.fn().mockResolvedValue('<svg></svg>') }))
// `function`, pas une fléchée : la route fait `new Resvg(…)` (vitest 4 refuse une fléchée appelée avec `new`).
vi.mock('@resvg/resvg-js', () => ({
  Resvg: vi.fn().mockImplementation(function () {
    return { render: vi.fn().mockReturnValue({ asPng: vi.fn().mockReturnValue(Buffer.alloc(8)) }) }
  }),
}))
vi.mock('fs', () => ({
  default: { readFileSync: vi.fn().mockReturnValue(Buffer.alloc(0)) },
  readFileSync: vi.fn().mockReturnValue(Buffer.alloc(0)),
}))
vi.mock('path', () => ({
  default: { join: vi.fn((...a: string[]) => a.join('/')) },
  join: vi.fn((...a: string[]) => a.join('/')),
}))

import pool from '@/lib/db'
import { GET } from '../territoires/badge/route'

const mockQuery = vi.mocked(pool.query)

const req = () => new Request('http://localhost/api/territoires/badge?type=com&code=80021')

beforeEach(() => {
  mockQuery.mockReset()
  porteUnPreview.mockReset()
  porteUnPreview.mockResolvedValue(false)
  mockQuery.mockResolvedValue({
    rows: [{ nom_zone: 'Abbeville', nb_obs: '1200', nb_especes: '340' }],
  } as never)
})

describe('BAS-2 / AC8 — le badge ne dépose JAMAIS une image prévisualisée dans un cache partagé', () => {
  it('sans preview : le régime de cache partagé est INCHANGÉ (aucune régression)', async () => {
    const res = await GET(req())
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/png')
    expect(res.headers.get('Cache-Control')).toBe(
      'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400'
    )
  })

  it('⛔ sous preview : `private, no-store`, et plus AUCUN `s-maxage`', async () => {
    porteUnPreview.mockResolvedValue(true)
    const res = await GET(req())
    const cc = res.headers.get('Cache-Control') ?? ''
    expect(cc).toContain('private')
    expect(cc).toContain('no-store')
    expect(
      cc,
      '⛔ Un `s-maxage` sous preview dépose le décor d’UN visiteur dans le cache CDN partagé, ' +
        'pour 24 h, servi à tous les autres — sans erreur et sans trace.'
    ).not.toContain('s-maxage')
  })

  it('l’image reste correcte sous preview (le régime de cache ne change pas le rendu)', async () => {
    porteUnPreview.mockResolvedValue(true)
    const res = await GET(req())
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/png')
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0)
  })
})
