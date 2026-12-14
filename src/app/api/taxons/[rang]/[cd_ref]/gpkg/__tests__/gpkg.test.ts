// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests route /api/taxons/[rang]/[cd_ref]/gpkg (Story 14-7) — export GPKG mailles
 * taxon supra. Miroir de la route espèce + validations propres au supra :
 * 400 rang invalide, 404 si (rang, cd_ref) incohérent (getTaxonLbNom null),
 * périmètre composé via `perimetreSupra` (`whereCol`/`param = lbNom`).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// Story BAS-1 — la route lit désormais la configuration par la PORTE UNIQUE
// (`getAdminConfigForRequest`), qui appelle `headers()`. Sous Vitest il n'existe aucun
// contexte de requête : Next lève, et c'est DÉLIBÉRÉ côté production (le `DynamicServerError`
// doit remonter, cf. `adminConfigEffective.ts`). On rebranche donc la porte sur la lecture
// LIVE que cette route faisait déjà — le chemin exercé ici est identique à celui d'avant.
vi.mock('@/lib/adminConfigEffective', async () => ({
  getAdminConfigForRequestFrais: async () =>
    (await vi.importActual<typeof import('@/lib/adminConfig')>('@/lib/adminConfig')).getAdminConfig(),
}))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/dbSchema', () => ({
  vm: (name: string) => `web.${name}`,
  USE_GEOM_SIMPLIFIED: true,
}))
// Story 14-11 — VRAIE GpkgNativeUnavailableError conservée (via importOriginal) pour
// que l'`instanceof` de la route fonctionne ; seul `buildMaillesGpkg` est mocké.
vi.mock('@/lib/gpkgBuilder', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/gpkgBuilder')>()
  return { ...actual, buildMaillesGpkg: vi.fn(() => Buffer.from('mock-gpkg')) }
})
vi.mock('@/lib/especeServerData', () => ({
  getTaxonLbNom: vi.fn(),
}))

import pool from '@/lib/db'
import { buildMaillesGpkg, GpkgNativeUnavailableError } from '@/lib/gpkgBuilder'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { GET } from '../route'

const mockQuery = vi.mocked(pool.query)
const mockBuild = vi.mocked(buildMaillesGpkg)
const mockLbNom = vi.mocked(getTaxonLbNom)

const maillesRows = [
  { code_zone: 'E092N671', nb_obs: 40, geom_wkb: Buffer.from('wkb-1') },
]

function callRoute(rang: string, cdRef: string) {
  return GET(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/gpkg`), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

beforeEach(() => {
  mockQuery.mockReset()
  mockBuild.mockReset()
  mockBuild.mockReturnValue(Buffer.from('mock-gpkg') as never)
  mockLbNom.mockReset()
  mockLbNom.mockResolvedValue('Mammalia' as never)
})

describe('GET /api/taxons/[rang]/[cd_ref]/gpkg', () => {
  it('retourne 400 si rang invalide (sans toucher la DB)', async () => {
    const res = await callRoute('genre', '1234')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 si cd_ref invalide', async () => {
    const res = await callRoute('classe', 'abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 404 si (rang, cd_ref) incohérent (getTaxonLbNom null)', async () => {
    mockLbNom.mockResolvedValueOnce(null as never)
    const res = await callRoute('classe', '9999999')
    expect(res.status).toBe(404)
    const body = await res.json()
    expect(body.error).toBeTruthy()
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 200 avec Content-Type + Content-Disposition *.gpkg', async () => {
    mockQuery.mockResolvedValueOnce({ rows: maillesRows } as never)
    const res = await callRoute('classe', '186537')
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/geopackage+sqlite3')
    const cd = res.headers.get('Content-Disposition') ?? ''
    expect(cd).toContain('attachment')
    expect(cd).toMatch(/filename=".*\.gpkg"/)
  })

  it('la query WKB reçoit [lbNom] et filtre sur la colonne-rang (classe → whereCol=classe)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: maillesRows } as never)
    await callRoute('classe', '186537')
    expect(mockQuery.mock.calls[0][1]).toEqual(['Mammalia'])
    const sql = String(mockQuery.mock.calls[0][0])
    expect(sql).toContain('classe = $1')
    expect(sql).toContain('web.observatoire_mailles')
    expect(sql).toContain('ST_AsBinary(ST_GeomFromGeoJSON')
  })

  it('appelle buildMaillesGpkg avec l\'identité (cd_ref, nom_valide=lbNom, nom_vern=null)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: maillesRows } as never)
    await callRoute('classe', '186537')
    const [mailles, id] = mockBuild.mock.calls[0]
    expect(mailles).toHaveLength(1)
    // backlog-noms-fr-4 (D-N12) : « Mammifères » s'écrit enfin quelque part dans le GPKG d'un supra.
    expect(id).toEqual({ cd_ref: '186537', nom_valide: 'Mammalia', nom_vern: null, nom_francais: 'Mammifères' })
  })

  it('retourne 500 JSON {error} si pool.query lève', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB down'))
    const res = await callRoute('classe', '186537')
    expect(res.status).toBe(500)
    expect(res.headers.get('Content-Type')).toContain('application/json')
    const body = await res.json()
    expect(body.error).toBeTruthy()
    // Story 14-11 — vraie panne DB reste un 500, PAS un 503 native.
    expect(body.reason).toBeUndefined()
  })

  // Story 14-11 (AC2) — module natif indisponible → 503 native-unavailable
  it('retourne 503 + reason native-unavailable si buildMaillesGpkg lève GpkgNativeUnavailableError', async () => {
    mockQuery.mockResolvedValueOnce({ rows: maillesRows } as never)
    mockBuild.mockRejectedValueOnce(
      new GpkgNativeUnavailableError(new Error('NODE_MODULE_VERSION 147')) as never
    )
    const res = await callRoute('classe', '186537')
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.reason).toBe('native-unavailable')
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/gpkg — USE_GEOM_SIMPLIFIED gating', () => {
  it('retourne 501 quand USE_GEOM_SIMPLIFIED=false', async () => {
    vi.resetModules()
    vi.doMock('@/lib/db', () => ({ default: { query: vi.fn() } }))
    vi.doMock('@/lib/dbSchema', () => ({
      vm: (name: string) => `web.${name}`,
      USE_GEOM_SIMPLIFIED: false,
    }))
    vi.doMock('@/lib/especeServerData', () => ({
      getTaxonLbNom: vi.fn().mockResolvedValue('Mammalia'),
    }))
    const { GET: GET501 } = await import('../route')
    const res = await GET501(new Request('http://localhost/api/taxons/classe/186537/gpkg'), {
      params: Promise.resolve({ rang: 'classe', cd_ref: '186537' }),
    })
    expect(res.status).toBe(501)
    const body = await res.json()
    expect(body.error).toMatch(/USE_GEOM_SIMPLIFIED/)
    vi.doUnmock('@/lib/especeServerData')
    vi.doUnmock('@/lib/dbSchema')
    vi.doUnmock('@/lib/db')
  })
})
