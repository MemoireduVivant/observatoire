// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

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

// ⚠️ **`importOriginal` OBLIGATOIRE, et ce fichier vient de payer son absence** (B11,
// 2026-09-15). Le mock NU (`() => ({ default: { query: vi.fn() } })`) casse dès que la route
// vient à importer un export de plus de `@/lib/db` — ici `motifCoupure`, consulté à travers
// `@/lib/reponseCoupure` pour NOMMER une coupure d'infrastructure au lieu de rendre un 500 muet
// — avec le message `No "motifCoupure" export is defined on the "@/lib/db" mock`, qui n'a aucun
// rapport avec ce que ce fichier vérifie. C'est le défaut consigné en `A7-suite-3` de
// `deferred-work.md`, dont le remède y est prescrit : il a rougi sur SIX fichiers d'un coup.
// ⛔ Et le mock doit exposer le **VRAI** `motifCoupure` : un faux rendrait le classement
// tautologique, c'est-à-dire vert quelle que soit la classification réelle.
vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  return { ...reel, default: { query: vi.fn() } }
})
// Story 14-11 — on conserve la VRAIE `GpkgNativeUnavailableError` (via importOriginal) :
// la route fait `error instanceof GpkgNativeUnavailableError`, un mock sans la classe
// casserait l'`instanceof`. Seul `buildGpkg` est mocké.
vi.mock('@/lib/gpkgBuilder', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/gpkgBuilder')>()
  return { ...actual, buildGpkg: vi.fn(() => Buffer.from('mock-gpkg')) }
})

import pool from '@/lib/db'
import { buildGpkg, GpkgNativeUnavailableError } from '@/lib/gpkgBuilder'
import { GET } from '../route'

const mockQuery = vi.mocked(pool.query)
const mockBuildGpkg = vi.mocked(buildGpkg)

const req = (params = '') => new Request(`http://localhost/api/territoires/gpkg${params}`)

beforeEach(() => {
  mockQuery.mockReset()
  mockBuildGpkg.mockReset()
  mockBuildGpkg.mockReturnValue(Buffer.from('mock-gpkg'))
})

const geoRow = { code_zone: 'FR8000057', nom_zone: 'PNR Baie de Somme', geom_wkb: Buffer.from('wkb') }
const statsRow = { nb_obs: '457039', nb_especes: '4168', an_obs_min: '1817', an_obs_max: '2026' }
const especesRows = [
  {
    cd_ref: '4584', nom_valide: 'Turdus merula', nom_complet: 'Turdus merula Linnaeus, 1758',
    nom_vern: 'Merle noir', group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux',
    ordre: 'Passeriformes', famille: 'Turdidae', classe: 'Aves',
    phylum: 'Chordata', regne: 'Animalia', nb_obs: 1234,
  },
]

function setupMocks() {
  mockQuery
    .mockResolvedValueOnce({ rows: [geoRow] } as never)
    .mockResolvedValueOnce({ rows: [statsRow] } as never)
    .mockResolvedValueOnce({ rows: especesRows } as never)
}

describe('GET /api/territoires/gpkg', () => {
  it('retourne 400 si code manquant', async () => {
    const res = await GET(req('?type=pnr'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
  })

  it('retourne 400 si type inconnu', async () => {
    const res = await GET(req('?type=invalid&code=X'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
  })

  it('retourne 404 si géométrie introuvable', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const res = await GET(req('?type=pnr&code=FR8000057'))
    expect(res.status).toBe(404)
  })

  it('retourne 200 avec Content-Type application/geopackage+sqlite3', async () => {
    setupMocks()
    const res = await GET(req('?type=pnr&code=FR8000057'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/geopackage+sqlite3')
  })

  it('retourne 200 avec Content-Disposition attachment filename=*.gpkg', async () => {
    setupMocks()
    const res = await GET(req('?type=pnr&code=FR8000057'))
    const cd = res.headers.get('Content-Disposition') ?? ''
    expect(cd).toContain('attachment')
    expect(cd).toMatch(/filename=".*\.gpkg"/)
  })

  it('la query géométrie reçoit [areaTypeCode, code]', async () => {
    setupMocks()
    await GET(req('?type=pnr&code=FR8000057'))
    expect(mockQuery.mock.calls[0][1]).toEqual(['PNR', 'FR8000057'])
  })

  it('les queries stats/espèces reçoivent [code] pour un type sans typeVal (com)', async () => {
    setupMocks()
    await GET(req('?type=com&code=80021'))
    expect(mockQuery.mock.calls[1][1]).toEqual(['80021'])
    expect(mockQuery.mock.calls[2][1]).toEqual(['80021'])
  })

  it('les queries stats/espèces reçoivent [code, typeVal] pour type=pnr', async () => {
    setupMocks()
    await GET(req('?type=pnr&code=FR8000057'))
    expect(mockQuery.mock.calls[1][1]).toEqual(['FR8000057', 'PNR'])
    expect(mockQuery.mock.calls[2][1]).toEqual(['FR8000057', 'PNR'])
  })

  it('les queries stats/espèces reçoivent [code, typeVal] pour type=rnn', async () => {
    setupMocks()
    await GET(req('?type=rnn&code=FR3600123'))
    expect(mockQuery.mock.calls[1][1]).toEqual(['FR3600123', 'RNN'])
    expect(mockQuery.mock.calls[2][1]).toEqual(['FR3600123', 'RNN'])
  })

  it('appelle buildGpkg avec territoire, especes et une date', async () => {
    setupMocks()
    await GET(req('?type=pnr&code=FR8000057'))
    expect(mockBuildGpkg).toHaveBeenCalledOnce()
    const [territoire, especes, date] = mockBuildGpkg.mock.calls[0]
    expect(territoire.code_zone).toBe('FR8000057')
    expect(territoire.nb_obs).toBe(457039)
    expect(especes).toHaveLength(1)
    expect(date).toMatch(/^\d{2}-\d{2}-\d{4}$/)
  })

  it('le buffer retourné correspond au résultat de buildGpkg', async () => {
    setupMocks()
    const res = await GET(req('?type=pnr&code=FR8000057'))
    const buf = Buffer.from(await res.arrayBuffer())
    expect(buf.toString()).toBe('mock-gpkg')
  })

  it('retourne 500 avec un corps JSON {error} si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB down'))
    const res = await GET(req('?type=pnr&code=FR8000057'))
    expect(res.status).toBe(500)
    // Story 14-1 (AC3) — le catch renvoie du JSON {error}, jamais du HTML :
    // res.json() côté client ne casse pas, le message serveur reste lisible.
    expect(res.headers.get('Content-Type')).toContain('application/json')
    const body = await res.json()
    expect(body.error).toBeTruthy()
  })

  // Story 14-11 (AC2) — discrimination native-unavailable
  it('retourne 503 + reason native-unavailable si buildGpkg lève GpkgNativeUnavailableError', async () => {
    setupMocks()
    mockBuildGpkg.mockRejectedValueOnce(
      new GpkgNativeUnavailableError(new Error('NODE_MODULE_VERSION 147')) as never
    )
    const res = await GET(req('?type=pnr&code=FR8000057'))
    expect(res.status).toBe(503)
    expect(res.headers.get('Content-Type')).toContain('application/json')
    const body = await res.json()
    expect(body.reason).toBe('native-unavailable')
    expect(body.error).toBeTruthy()
  })

  it('un bug applicatif reste un 500 SANS `reason` (non reclassé en 503)', async () => {
    // Garde-fou anti sur-capture. ⚠️ **Reformulé par B11 le 2026-09-15, et son message a
    // changé.** Il portait `'connection terminated unexpectedly'` (minuscule) et s'intitulait
    // « une vraie panne DB reste un 500 » : depuis B11, c'est FAUX — une panne d'INFRASTRUCTURE
    // sort désormais en `503` nommé (cas suivant). Ce cas-ci garde ce qu'il a toujours voulu
    // garder : **ce qui n'est ni un module natif absent ni une coupure** reste un 500 anonyme.
    // ⛔ Et son ancien message était à UNE MAJUSCULE d'être classé `'connexion'` : il ne
    // prouvait plus « erreur quelconque », il prouvait accidentellement la sensibilité à la casse.
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('null value in column'), { code: '23502' }))
    const res = await GET(req('?type=pnr&code=FR8000057'))
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.reason).toBeUndefined()
  })

  it('B11/D5 — une COUPURE sort en 503 avec un `reason` DISTINCT de `native-unavailable`', async () => {
    // ⛔ Deux pannes, deux codes machine : « le module natif manque » et « le pool est à sec »
    // appellent des remèdes opposés (redéployer contre dimensionner). Les confondre ferait
    // chercher un `.node` là où c'est l'infrastructure qui cède.
    // ⚠️ Le `503 native-unavailable` de 14-11 reste EN TÊTE du `catch` : le triage s'insère
    // après lui, jamais devant.
    mockQuery.mockRejectedValueOnce(
      Object.assign(new Error('timeout exceeded when trying to connect'), { code: undefined }),
    )
    const res = await GET(req('?type=pnr&code=FR8000057'))
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.reason).toBe('pool')
    expect(body.reason).not.toBe('native-unavailable')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })
})
