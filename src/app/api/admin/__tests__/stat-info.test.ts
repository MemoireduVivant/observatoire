// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import { auth } from '@/auth'
import pool from '@/lib/db'
import { GET, POST } from '../stat-info/route'

const mockAuth = vi.mocked(auth)
const mockQuery = vi.mocked(pool.query)

const makeReq = (body?: unknown, withCsrf = true) =>
  new Request('http://localhost/api/admin/stat-info', {
    method: body !== undefined ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(withCsrf ? { 'X-Requested-With': 'XMLHttpRequest' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

// Requête GET nue (sans ?world=) — le handler exige désormais un `req: Request`
// requis (Next.js rejette un 1ᵉʳ argument optionnel). Une URL sans query reproduit
// le cas « sans ?world= → défaut territoire ».
const getReq = () => new Request('http://localhost/api/admin/stat-info')

beforeEach(() => {
  mockAuth.mockReset()
  mockQuery.mockReset()
})

// ─── GET /api/admin/stat-info ────────────────────────────────────────────────

describe('GET /api/admin/stat-info', () => {
  it('retourne 401 sans session', async () => {
    mockAuth.mockResolvedValue(null)

    const res = await GET(getReq())

    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toBe('Non autorisé')
  })

  it('retourne un objet indexé par stat_key avec les overrides non vides', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({
      rows: [
        { stat_key: 'groupes', abscisse: null, ordonnee: null, methode: 'Méthode test', interet: null },
        { stat_key: 'phenologie', abscisse: 'Mois', ordonnee: null, methode: null, interet: null },
      ],
    } as any)

    const res = await GET(getReq())

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body['groupes']).toEqual({ methode: 'Méthode test' })
    expect(body['phenologie']).toEqual({ abscisse: 'Mois' })
  })

  it('exclut les lignes sans aucun champ non-nul', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({
      rows: [
        { stat_key: 'groupes', abscisse: null, ordonnee: null, methode: null, interet: null },
      ],
    } as any)

    const res = await GET(getReq())

    const body = await res.json()
    expect(body['groupes']).toBeUndefined()
  })

  it('retourne {} si la table n\'existe pas (code 42P01)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    const err = Object.assign(new Error('relation does not exist'), { code: '42P01' })
    mockQuery.mockRejectedValueOnce(err)

    const res = await GET(getReq())

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({})
  })

  it('retourne 500 sur une vraie erreur DB (pas 42P01)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockRejectedValueOnce(new Error('connection refused'))

    const res = await GET(getReq())

    expect(res.status).toBe(500)
  })
})

// ─── POST /api/admin/stat-info ───────────────────────────────────────────────

describe('POST /api/admin/stat-info', () => {
  it('retourne 403 sans header CSRF', async () => {
    const res = await POST(makeReq({ stat_key: 'groupes', data: {} }, false))
    expect(res.status).toBe(403)
  })

  it('retourne 401 sans session', async () => {
    mockAuth.mockResolvedValue(null)

    const res = await POST(makeReq({ stat_key: 'groupes', data: {} }))

    expect(res.status).toBe(401)
  })

  it('retourne 400 pour une stat_key invalide (hors STATS_REGISTRY)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    const res = await POST(makeReq({ stat_key: 'cle-inexistante', data: {} }))

    expect(res.status).toBe(400)
  })

  it('retourne 400 si un champ dépasse 5000 caractères', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    const res = await POST(makeReq({
      stat_key: 'groupes',
      data: { methode: 'x'.repeat(5001) },
    }))

    expect(res.status).toBe(400)
  })

  it('retourne updated_at après upsert réussi', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    const now = new Date('2026-04-21T10:00:00Z')
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: now }] } as any)

    const res = await POST(makeReq({
      stat_key: 'groupes',
      data: { methode: 'Méthode personnalisée', interet: 'Très utile' },
    }))

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.updated_at).toBeDefined()
  })

  it('persiste les champs vides comme NULL', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    const now = new Date()
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: now }] } as any)

    await POST(makeReq({
      stat_key: 'groupes',
      data: { methode: '  ', interet: 'Test' },
    }))

    const callArgs = mockQuery.mock.calls[0]
    // $1 = world, $2 = stat_key, $3 = abscisse, $4 = ordonnee, $5 = methode (trim → null), $6 = interet
    expect(callArgs[1]![4]).toBeNull()   // methode vide → NULL
    expect(callArgs[1]![5]).toBe('Test') // interet conservé
  })
})

// ─── POST world-aware — whitelist par monde (story 19-17) ────────────────────

describe('POST /api/admin/stat-info — whitelist par monde (story 19-17)', () => {
  it('world="fiche" + clé fiche.kpi → 200 (upsert sur (fiche, fiche.kpi))', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }] } as any)

    const res = await POST(makeReq({
      world: 'fiche',
      stat_key: 'fiche.kpi',
      data: { methode: 'Méthode fiche', interet: 'Intérêt fiche' },
    }))

    expect(res.status).toBe(200)
    // $1 = world → 'fiche' : l'upsert cible la PK (fiche, fiche.kpi) — paramètres dans
    // l'ordre des colonnes (story 19-18, réparation de l'ex-$6 non-séquentiel).
    const callArgs = mockQuery.mock.calls[0]
    expect(callArgs[1]![0]).toBe('fiche')     // $1 = world
    expect(callArgs[1]![1]).toBe('fiche.kpi') // $2 = stat_key
    // La requête discrimine bien la PK composite (isolation inter-mondes)
    expect(callArgs[0]).toContain('ON CONFLICT (world, stat_key)')
  })

  it('world="fiche" + clé promue (groupes) → 200 (promue autorisée en fiche)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }] } as any)

    const res = await POST(makeReq({ world: 'fiche', stat_key: 'groupes', data: { methode: 'M' } }))

    expect(res.status).toBe(200)
    expect(mockQuery.mock.calls[0][1]![0]).toBe('fiche')
  })

  it('world="fiche" + clé inconnue → 400 (hors whitelist fiche, aucune écriture)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    const res = await POST(makeReq({ world: 'fiche', stat_key: 'cle-inexistante', data: {} }))

    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('world="territoire" + clé fiche.* → 400 (fiche.kpi hors whitelist territoire)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    const res = await POST(makeReq({ world: 'territoire', stat_key: 'fiche.kpi', data: {} }))

    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('un upsert (fiche, groupes) exécute une SEULE requête, ciblée par $1=world — aucun second upsert (territoire, groupes) déclenché', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }] } as any)

    await POST(makeReq({ world: 'fiche', stat_key: 'groupes', data: { methode: 'M fiche' } }))

    // La clé promue `groupes` existe DANS LES DEUX mondes. Au niveau unitaire (pool.query
    // mocké), la garantie d'isolation vérifiable est : UN SEUL appel SQL, portant $1='fiche'
    // dans la PK composite — jamais un second upsert visant (territoire, groupes).
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const callArgs = mockQuery.mock.calls[0]
    expect(callArgs[1]![0]).toBe('fiche')
    expect(callArgs[1]![1]).toBe('groupes')
  })

  // Story backlog-admin-parite-personnaliser-axes (AC4/AC5) — la route acceptait DÉJÀ les
  // 4 champs en monde fiche ; c'est l'UI admin qui les tronquait. On verrouille ici que les
  // 4 colonnes partent bien, et qu'un axe VIDÉ redevient NULL (donc effaçable depuis l'écran).
  it('world="fiche" + les 4 champs → les 4 colonnes sont écrites', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }] } as any)

    const res = await POST(makeReq({
      world: 'fiche',
      stat_key: 'phenologie',
      data: { abscisse: 'Mois', ordonnee: 'Observations', methode: 'M fiche', interet: 'I fiche' },
    }))

    expect(res.status).toBe(200)
    const params = mockQuery.mock.calls[0][1] as unknown as unknown[]
    // $1 world, $2 stat_key, $3 abscisse, $4 ordonnee, $5 methode, $6 interet
    expect(params.slice(0, 6)).toEqual(['fiche', 'phenologie', 'Mois', 'Observations', 'M fiche', 'I fiche'])
  })

  it('world="fiche" + abscisse vidée ("") → NULL en base (axe effaçable depuis l’écran fiche)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }] } as any)

    await POST(makeReq({
      world: 'fiche',
      stat_key: 'phenologie',
      data: { abscisse: '', ordonnee: 'Observations', methode: '', interet: '' },
    }))

    const params = mockQuery.mock.calls[0][1]!
    expect(params[2]).toBeNull()            // abscisse '' → NULL
    expect(params[3]).toBe('Observations')  // ordonnée conservée
  })

  it('payload SANS `world` (rétro-compat client existant) → défaut `territoire` (Zod `.default`)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }] } as any)

    const res = await POST(makeReq({ stat_key: 'groupes', data: { methode: 'M' } } as any))

    expect(res.status).toBe(200)
    expect(mockQuery.mock.calls[0][1]![0]).toBe('territoire')
  })
})

// ─── GET world-aware (story 19-17) ───────────────────────────────────────────

describe('GET /api/admin/stat-info — world-aware (story 19-17)', () => {
  it('?world=fiche filtre le slice fiche (WHERE world = $1 = "fiche")', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [] } as any)

    const req = new Request('http://localhost/api/admin/stat-info?world=fiche')
    await GET(req)

    expect(mockQuery.mock.calls[0][1]).toEqual(['fiche'])
  })

  it('sans ?world= (ou GET() sans requête) → défaut territoire', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)
    mockQuery.mockResolvedValueOnce({ rows: [] } as any)

    await GET(getReq())

    expect(mockQuery.mock.calls[0][1]).toEqual(['territoire'])
  })

  it('?world=bogus (valeur hors whitelist) → 400, aucune requête DB (story 19-18, réparation)', async () => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as any)

    const req = new Request('http://localhost/api/admin/stat-info?world=bogus')
    const res = await GET(req)

    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

// ─── resolveStatInfo ─────────────────────────────────────────────────────────
// Les tests du resolver ont MIGRÉ vers la signature world-aware `resolveStatInfo(key, world,
// overrides)` (story 19-15) → `src/lib/__tests__/statInfoResolver.test.ts`.
