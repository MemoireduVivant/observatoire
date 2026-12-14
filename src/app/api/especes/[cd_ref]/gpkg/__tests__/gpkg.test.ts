// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests route /api/especes/[cd_ref]/gpkg (Story 14-7) — export GPKG mailles espèce.
 *
 * Miroirs de `src/app/api/territoires/gpkg/__tests__/gpkg.test.ts` : mock `pool`,
 * mock builder, mock `getEspeceIdentite`. Vérifie 400 (cd_ref invalide), 404
 * (identité null), 501 (USE_GEOM_SIMPLIFIED=false), 200 + Content-Type/Disposition,
 * params SQL `[cdRef]`, 500 JSON `{error}`.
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
  getEspeceIdentite: vi.fn(),
}))

import pool from '@/lib/db'
import { buildMaillesGpkg, GpkgNativeUnavailableError } from '@/lib/gpkgBuilder'
import { getEspeceIdentite } from '@/lib/especeServerData'
import { GET } from '../route'

const mockQuery = vi.mocked(pool.query)
const mockBuild = vi.mocked(buildMaillesGpkg)
const mockIdentite = vi.mocked(getEspeceIdentite)

const identite = {
  cdRef: 60630,
  nomValide: 'Lutra lutra',
  nomVern: 'Loutre d\'Europe',
  group2Inpn: 'Mammifères',
  cdRefAncetres: {} as never,
}

const maillesRows = [
  { code_zone: 'E092N671', nb_obs: 12, geom_wkb: Buffer.from('wkb-1') },
  { code_zone: 'E093N671', nb_obs: 3, geom_wkb: Buffer.from('wkb-2') },
]

function callRoute(cdRef: string) {
  return GET(new Request(`http://localhost/api/especes/${cdRef}/gpkg`), {
    params: Promise.resolve({ cd_ref: cdRef }),
  })
}

beforeEach(() => {
  mockQuery.mockReset()
  mockBuild.mockReset()
  mockBuild.mockReturnValue(Buffer.from('mock-gpkg') as never)
  mockIdentite.mockReset()
  mockIdentite.mockResolvedValue(identite as never)
})

describe('GET /api/especes/[cd_ref]/gpkg', () => {
  it('retourne 400 si cd_ref invalide (sans toucher la DB)', async () => {
    const res = await callRoute('abc')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 404 si l\'espèce est introuvable (identité null)', async () => {
    mockIdentite.mockResolvedValueOnce(null as never)
    const res = await callRoute('60630')
    expect(res.status).toBe(404)
    const body = await res.json()
    expect(body.error).toBeTruthy()
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 200 avec Content-Type application/geopackage+sqlite3', async () => {
    mockQuery.mockResolvedValueOnce({ rows: maillesRows } as never)
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/geopackage+sqlite3')
  })

  it('retourne 200 avec Content-Disposition attachment filename=*.gpkg', async () => {
    mockQuery.mockResolvedValueOnce({ rows: maillesRows } as never)
    const res = await callRoute('60630')
    const cd = res.headers.get('Content-Disposition') ?? ''
    expect(cd).toContain('attachment')
    expect(cd).toMatch(/filename=".*\.gpkg"/)
  })

  it('la query WKB reçoit [cdRef] (cd_ref seul, sans repli cd_ref_sp)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: maillesRows } as never)
    await callRoute('60630')
    expect(mockQuery.mock.calls[0][1]).toEqual([60630])
    // Le SQL agrège la VM mailles filtrée sur cd_ref, JOIN geom_simplified M10, WKB.
    const sql = String(mockQuery.mock.calls[0][0])
    expect(sql).toContain('web.observatoire_mailles')
    expect(sql).toContain('web.geom_simplified')
    expect(sql).toContain('cd_ref = $1')
    expect(sql).toContain('ST_AsBinary(ST_GeomFromGeoJSON')
    expect(sql).toContain("area_type_code = 'M10'")
  })

  it('appelle buildMaillesGpkg avec les mailles mappées, l\'identité et une date', async () => {
    mockQuery.mockResolvedValueOnce({ rows: maillesRows } as never)
    await callRoute('60630')
    expect(mockBuild).toHaveBeenCalledOnce()
    const [mailles, id, date] = mockBuild.mock.calls[0]
    expect(mailles).toHaveLength(2)
    expect(mailles[0]).toEqual({ code_zone: 'E092N671', nb_obs: 12, geom_wkb: Buffer.from('wkb-1') })
    // backlog-noms-fr-4 (D-N12) : le nom français de l'espèce, colonne finale du GPKG.
    expect(id).toEqual({ cd_ref: '60630', nom_valide: 'Lutra lutra', nom_vern: 'Loutre d\'Europe', nom_francais: 'Loutre d\'Europe' })
    expect(date).toMatch(/^\d{2}-\d{2}-\d{4}$/)
  })

  it('le buffer retourné correspond au résultat de buildMaillesGpkg', async () => {
    mockQuery.mockResolvedValueOnce({ rows: maillesRows } as never)
    const res = await callRoute('60630')
    const buf = Buffer.from(await res.arrayBuffer())
    expect(buf.toString()).toBe('mock-gpkg')
  })

  it('espèce sans obs maille → GPKG valide à 0 feature (200)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    expect(mockBuild.mock.calls[0][0]).toEqual([])
  })

  it('retourne 500 avec un corps JSON {error} si pool.query lève (ex. 42P01 VM absente)', async () => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    const res = await callRoute('60630')
    expect(res.status).toBe(500)
    expect(res.headers.get('Content-Type')).toContain('application/json')
    const body = await res.json()
    expect(body.error).toBeTruthy()
    // Story 14-11 — 42P01 (VM absente) reste un 500, PAS un 503 native.
    expect(body.reason).toBeUndefined()
  })

  // Story 14-11 (AC2) — module natif indisponible → 503 native-unavailable
  it('retourne 503 + reason native-unavailable si buildMaillesGpkg lève GpkgNativeUnavailableError', async () => {
    mockQuery.mockResolvedValueOnce({ rows: maillesRows } as never)
    mockBuild.mockRejectedValueOnce(
      new GpkgNativeUnavailableError(Object.assign(new Error('dlopen'), { code: 'ERR_DLOPEN_FAILED' })) as never
    )
    const res = await callRoute('60630')
    expect(res.status).toBe(503)
    expect(res.headers.get('Content-Type')).toContain('application/json')
    const body = await res.json()
    expect(body.reason).toBe('native-unavailable')
  })
})

describe('GET /api/especes/[cd_ref]/gpkg — USE_GEOM_SIMPLIFIED gating', () => {
  it('retourne 501 quand USE_GEOM_SIMPLIFIED=false', async () => {
    vi.resetModules()
    vi.doMock('@/lib/db', () => ({ default: { query: vi.fn() } }))
    vi.doMock('@/lib/dbSchema', () => ({
      vm: (name: string) => `web.${name}`,
      USE_GEOM_SIMPLIFIED: false,
    }))
    vi.doMock('@/lib/especeServerData', () => ({
      getEspeceIdentite: vi.fn().mockResolvedValue(identite),
    }))
    const { GET: GET501 } = await import('../route')
    const res = await GET501(new Request('http://localhost/api/especes/60630/gpkg'), {
      params: Promise.resolve({ cd_ref: '60630' }),
    })
    expect(res.status).toBe(501)
    const body = await res.json()
    expect(body.error).toMatch(/USE_GEOM_SIMPLIFIED/)
    vi.doUnmock('@/lib/especeServerData')
    vi.doUnmock('@/lib/dbSchema')
    vi.doUnmock('@/lib/db')
  })
})
