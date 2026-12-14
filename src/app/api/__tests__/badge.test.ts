// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — route /api/territoires/badge
 *
 * Stratégie : mock de pool.query + mock de satori et @resvg/resvg-js
 * pour tester la logique de routing sans générer réellement de PNG.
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
  // Story BAS-2 (AC8) — la route choisit désormais son régime de cache selon que la requête
  // porte un preview. Le chemin nominal (celui de ce fichier) est « pas de preview » : cache
  // partagé, exactement comme avant. Le chemin preview a son propre fichier
  // (`territoires-badge.preview.test.ts`), pour que la fuite fermée par D6 ait un verrou visible.
  requetePorteUnPreview: async () => false,
}))

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  return { ...reel, default: { query: vi.fn() } }
})

// Mocker satori : retourner une string SVG minimale
vi.mock('satori', () => ({
  default: vi.fn().mockResolvedValue('<svg></svg>'),
}))

// Mocker @resvg/resvg-js : retourner un Buffer vide.
// `function`, pas une fléchée : la route fait `new Resvg(…)`, et depuis vitest 4 une simulation
// appelée avec `new` refuse une fléchée (guide de migration de vitest 4). Avec une fléchée, la
// route rendait 500, et les deux tests « typeVal en $2 » restaient verts par la branche d'erreur.
vi.mock('@resvg/resvg-js', () => ({
  Resvg: vi.fn().mockImplementation(function () {
    return {
      render: vi.fn().mockReturnValue({
        asPng: vi.fn().mockReturnValue(Buffer.alloc(0)),
      }),
    }
  }),
}))

// Mocker fs pour la police locale — plus de fetch CDN
vi.mock('fs', () => ({
  default: { readFileSync: vi.fn().mockReturnValue(Buffer.alloc(0)) },
  readFileSync: vi.fn().mockReturnValue(Buffer.alloc(0)),
}))

vi.mock('path', () => ({
  default: { join: vi.fn((...args: string[]) => args.join('/')) },
  join: vi.fn((...args: string[]) => args.join('/')),
}))

import pool from '@/lib/db'
import satori from 'satori'
import { GET } from '../territoires/badge/route'

const mockQuery = vi.mocked(pool.query)

const req = (params = '') =>
  new Request(`http://localhost/api/territoires/badge${params}`)

beforeEach(() => {
  mockQuery.mockReset()
})

// ─── Validation des paramètres ───────────────────────────────────────────────

describe('GET /api/territoires/badge — validation', () => {
  it('retourne 400 si type est absent', async () => {
    const res = await GET(req('?code=80021'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/type invalide/i)
  })

  it('retourne 400 si type est invalide (non dans TERRITOIRE_CONFIG)', async () => {
    const res = await GET(req('?type=invalid&code=80021'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/type invalide/i)
  })

  it('retourne 400 si code est absent', async () => {
    const res = await GET(req('?type=com'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/code manquant/i)
  })

  it('retourne 400 si code dépasse 32 caractères ou contient des caractères invalides', async () => {
    const longCode = 'A'.repeat(33)
    const res = await GET(req(`?type=com&code=${longCode}`))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/code invalide/i)
  })

  it('retourne 400 si code contient des caractères spéciaux (injection potentielle)', async () => {
    const res = await GET(req('?type=com&code=../admin'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/code invalide/i)
  })
})

// ─── Cas nominal ─────────────────────────────────────────────────────────────

describe('GET /api/territoires/badge — cas nominal', () => {
  it('retourne 200 avec Content-Type image/png pour une commune valide', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ nom_zone: 'Abbeville', total_obs: 1234, nb_especes: 56 }],
    })
    const res = await GET(req('?type=com&code=80021'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/png')
  })

  it('homonyme : le badge nomme la zone comme la liste, « Abancourt (Nord) » (backlog-communes-homonymes-departement)', async () => {
    mockQuery.mockImplementation((async (sql: string) =>
      /zones_referentiel/.test(sql)
        ? { rows: [{ code: '59001', dep_nom: 'Nord', dep_ambigu: false }] }
        : { rows: [{ nom_zone: 'Abancourt', total_obs: 3, nb_especes: 2 }] }) as never)
    const res = await GET(req('?type=com&code=59001'))
    expect(res.status).toBe(200)
    const arbre = JSON.stringify(vi.mocked(satori).mock.calls.at(-1)?.[0])
    expect(arbre).toContain('Abancourt (Nord)')
    const lecture = mockQuery.mock.calls.find(([sql]) => /zones_referentiel/.test(String(sql)))
    expect(lecture?.[1]).toEqual(['COM', ['59001']])
  })

  it('zones_referentiel absente : le nom nu, toujours 200', async () => {
    mockQuery.mockImplementation((async (sql: string) => {
      if (/zones_referentiel/.test(sql)) throw Object.assign(new Error('absente'), { code: '42P01' })
      return { rows: [{ nom_zone: 'Abancourt', total_obs: 3, nb_especes: 2 }] }
    }) as never)
    const res = await GET(req('?type=com&code=59001'))
    expect(res.status).toBe(200)
    expect(JSON.stringify(vi.mocked(satori).mock.calls.at(-1)?.[0])).toContain('"Abancourt"')
  })

  it('retourne 200 pour un type znieff valide', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ nom_zone: 'Forêt de Crécy', total_obs: 800, nb_especes: 120 }],
    })
    const res = await GET(req('?type=znieff&code=FR220080001'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/png')
  })

  it('passe typeVal en paramètre positionnel $2 pour pnr', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ nom_zone: 'PNR Baie de Somme', total_obs: 5000, nb_especes: 300 }],
    })
    const res = await GET(req('?type=pnr&code=FR8000013'))
    // Le statut d'abord : sans lui, ce test restait vert quand la route rendait 500 après sa
    // requête (vu le 2026-11-26, simulation de `Resvg` refusée par vitest 4).
    expect(res.status).toBe(200)
    expect(mockQuery).toHaveBeenCalledWith(
      expect.any(String),
      ['FR8000013', 'PNR']
    )
  })

  it('passe typeVal en paramètre positionnel $2 pour rnn', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ nom_zone: 'RNN Baie de Somme', total_obs: 2000, nb_especes: 150 }],
    })
    const res = await GET(req('?type=rnn&code=FR3600058'))
    expect(res.status).toBe(200)
    expect(mockQuery).toHaveBeenCalledWith(
      expect.any(String),
      ['FR3600058', 'RNN']
    )
  })
})

// ─── Territoire sans données ──────────────────────────────────────────────────

describe('GET /api/territoires/badge — territoire sans données', () => {
  it('retourne 200 (badge "0 espèces") quand rows est vide', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    const res = await GET(req('?type=com&code=80999'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/png')
  })

  it('retourne 200 quand les agrégats sont null (absence de données)', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ nom_zone: null, total_obs: null, nb_especes: null }],
    })
    const res = await GET(req('?type=ens&code=ENS80001'))
    expect(res.status).toBe(200)
  })
})

// ─── Param ?filters= (résumé filtres affiché sur le badge) ──────────────────

describe('GET /api/territoires/badge — param filters', () => {
  it('accepte un paramètre ?filters= valide et retourne 200', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ nom_zone: 'Abbeville', total_obs: 100, nb_especes: 20 }],
    })
    const filters = encodeURIComponent('Groupe : Trachéophytes · Sous-groupe : Ptéridophytes')
    const res = await GET(req(`?type=com&code=80021&filters=${filters}`))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/png')
  })

  it('ignore silencieusement un ?filters= dépassant 200 caractères (anti-DoS) et retourne 200', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ nom_zone: 'Abbeville', total_obs: 100, nb_especes: 20 }],
    })
    const longFilters = encodeURIComponent('A'.repeat(500))
    const res = await GET(req(`?type=com&code=80021&filters=${longFilters}`))
    expect(res.status).toBe(200)
  })
})

// ─── Cache-Control ────────────────────────────────────────────────────────────

describe('GET /api/territoires/badge — headers', () => {
  it('retourne Cache-Control long (badge quasi-statique, CDN cache)', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ nom_zone: 'Abbeville', total_obs: 10, nb_especes: 5 }],
    })
    const res = await GET(req('?type=com&code=80021'))
    const cc = res.headers.get('Cache-Control')
    expect(cc).toContain('public')
    expect(cc).toContain('max-age=3600')
    expect(cc).toContain('s-maxage=86400')
  })
})
