// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests d'intégration — route /api/territoires/calendar
 *
 * Stratégie : mock de pool.query, appel direct du handler GET,
 * vérification du statut HTTP, des paramètres SQL et de la transformation des données.
 * Depuis la story `backlog-sensibilite-5b`, le SQL vient de l'accesseur (`sqlCalendrierZone`) et
 * lit la couche de diffusion ; sa forme exacte est testée là-bas, ici ce que la route en fait.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

// Story A5 — la requête principale passe désormais par `queryWithTimeout` (ceinture de route).
// Le délégué ne transmet QUE (sql, params) : les assertions historiques sur `mockQuery`
// restent lisibles, et le 3ᵉ argument est vérifié séparément sur `queryWithTimeout`.
// ⚠️ A7 — `importOriginal` : la route consulte désormais `motifCoupure` (le VRAI, qui classe un
// rejet sans `code` en famine du pool ou en `query_timeout`). Un mock nu fait échouer le cas, et
// un faux `motifCoupure` recopié ici rendrait le classement tautologique. Les deux constantes
// cessent du même coup d'être des copies.
vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  const queryWithTimeout = vi.fn((sql: unknown, params: unknown) => query(sql, params))
  return {
    ...reel,
    default: { query },
    queryWithTimeout,
  }
})
// La garde de volume a ses propres tests (`src/lib/__tests__/territoireVolume.test.ts`) et sa
// propre lecture DB : la neutraliser ici garde `mockQuery` dédié à la requête du calendrier.
vi.mock('@/lib/territoireVolume', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/territoireVolume')>()),
  decideVolumeTerritoire: vi.fn(async () => ({ tooLarge: false, nbObs: 1_000 })),
}))

import pool, { queryWithTimeout } from '@/lib/db'
import { decideVolumeTerritoire } from '@/lib/territoireVolume'
import { GET as getCalendar } from '../territoires/calendar/route'

const mockQuery = vi.mocked(pool.query)
const mockTimeout = vi.mocked(queryWithTimeout)
const mockDecide = vi.mocked(decideVolumeTerritoire)
const req = (params = '') =>
  new Request(`http://localhost/api/territoires/calendar${params}`)

beforeEach(() => {
  mockQuery.mockReset()
  mockTimeout.mockClear()
  mockDecide.mockReset()
  mockDecide.mockResolvedValue({ tooLarge: false, nbObs: 1_000 })
})

// ─── Fixtures DB ────────────────────────────────────────────────────────────

const calendarRow = { day: '2024-03-15', value: 42 }
const calendarRows = [
  { day: '2024-01-15', value: 12 },
  { day: '2024-03-22', value: 87 },
  { day: '2024-06-01', value: 3 },
]

// ─── AC 6 : paramètre code obligatoire ──────────────────────────────────────

describe('GET /api/territoires/calendar — validation', () => {
  it('retourne 400 si le paramètre code est absent', async () => {
    const res = await getCalendar(req('?type=com'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('code')
  })

  it('retourne 400 pour un type invalide (AC 7)', async () => {
    const res = await getCalendar(req('?type=invalid&code=80021'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('non supporté')
    // backlog-cleanup-routes-hybrides AC2 : format canonique sans clé `data` sur erreur 400
    expect(body).not.toHaveProperty('data')
  })

  it('retourne 400 pour une métrique invalide', async () => {
    const res = await getCalendar(req('?type=com&code=80021&metric=invalid'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('Métrique')
    // backlog-cleanup-routes-hybrides AC1 : format canonique sans clé `data` sur erreur 400
    expect(body).not.toHaveProperty('data')
  })
})

// ─── AC 1 : métrique obs (défaut) ──────────────────────────────────────────

describe('GET /api/territoires/calendar — metric=obs', () => {
  it('retourne 200 avec les données journalières (AC 1)', async () => {
    mockQuery.mockResolvedValue({ rows: calendarRows })
    const res = await getCalendar(req('?type=com&code=80021&metric=obs'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.days).toHaveLength(3)
    expect(data.days[0]).toEqual({ day: '2024-01-15', value: 12 })
    expect(data.days[2]).toEqual({ day: '2024-06-01', value: 3 })
    expect(data.degrade).toBeUndefined()
  })

  // Story backlog-sensibilite-7 (AC5) : le jour dont toutes les observations sont diluées.
  it('non_localise : servi seulement quand il est vrai, dans la même requête, sans toucher value', async () => {
    mockQuery.mockResolvedValue({ rows: [
      { day: '2024-01-15', value: 2, non_localise: true },
      { day: '2024-01-16', value: 3, non_localise: false },
      { day: '2024-01-17', value: 1, non_localise: null },
    ] })
    const data = await (await getCalendar(req('?type=com&code=80021&metric=obs'))).json()
    expect(data.days).toEqual([
      { day: '2024-01-15', value: 2, non_localise: true },
      { day: '2024-01-16', value: 3 },
      { day: '2024-01-17', value: 1 },
    ])
    expect(mockQuery).toHaveBeenCalledTimes(1)
    expect(mockQuery.mock.calls[0][0]).toContain("bool_and(z.appartenance = 'diluee') AS non_localise")
  })

  it('passe [areaTypeCode, code] à pool.query pour com : plus aucun identifiant de nomenclature', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getCalendar(req('?type=com&code=80021&metric=obs'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['COM', '80021'])
  })

  it('la requête lit la couche de diffusion, jamais la source', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getCalendar(req('?type=com&code=80021&metric=obs'))
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain('diffusion.obs_zone_publique z')
    expect(sql).not.toMatch(/gn_synthese|cor_area_synthese/)
  })

  it('metric=obs compte chaque observation de la zone une fois (COUNT DISTINCT id_synthese)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getCalendar(req('?type=com&code=80021&metric=obs'))
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain('COUNT(DISTINCT z.id_synthese)')
    expect(sql).not.toContain('cd_ref_sp')
  })

  it('la requête SQL utilise TO_CHAR pour garantir le format YYYY-MM-DD', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getCalendar(req('?type=com&code=80021&metric=obs'))
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain("TO_CHAR(z.date_min::date, 'YYYY-MM-DD')")
  })

  it('la requête SQL ne contient PAS de jointure taxref pour metric=obs', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getCalendar(req('?type=com&code=80021&metric=obs'))
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).not.toContain('taxonomie.taxref')
  })
})

// ─── AC 2 : métrique especes ────────────────────────────────────────────────

describe('GET /api/territoires/calendar — metric=especes', () => {
  it('retourne 200 avec espèces distinctes (AC 2)', async () => {
    mockQuery.mockResolvedValue({ rows: [calendarRow] })
    const res = await getCalendar(req('?type=com&code=80021&metric=especes'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.days).toHaveLength(1)
    expect(data.days[0]).toEqual({ day: '2024-03-15', value: 42 })
  })

  // [20-2] metric=especes replie sous-espèce → espèce parente via taxref_species_map
  // (jointure directe, cas spécial hors VM : le grain journalier n'a pas la colonne).
  //
  // ⚠️ INV-004 / backlog-comptage-especes-rangs-supra — SANS `COALESCE(…, t.cd_ref)` : ce
  // repli sur soi-même comptait un genre comme une espèce. Un taxon supra n'a pas de ligne
  // dans la map ⇒ NULL ⇒ ignoré par `COUNT(DISTINCT)`. C'est ce que cette assertion tient :
  // le COALESCE ne doit PAS revenir, ici pas plus que dans les 6 VMs.
  it('metric=especes compte sur cd_ref_sp SEUL — jamais un COALESCE qui recompte les genres', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getCalendar(req('?type=com&code=80021&metric=especes'))
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain('COUNT(DISTINCT m.cd_ref_sp)')
    expect(sql).not.toMatch(/COALESCE\s*\(\s*m\.cd_ref_sp/i)
  })

  // AC4/D4 — on retire des espèces, jamais des observations : la métrique de volume ne
  // joint même pas la map (une obs déterminée au genre reste une obs).
  it('metric=obs compte les observations sans jointure taxref (nb_obs intouché)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getCalendar(req('?type=com&code=80021&metric=obs'))
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain('COUNT(DISTINCT z.id_synthese)')
    expect(sql).not.toContain('taxref_species_map')
  })

  it('la requête SQL contient une jointure taxref pour metric=especes', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getCalendar(req('?type=com&code=80021&metric=especes'))
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain('taxonomie.taxref')
  })
})

// ─── AC 3 : métrique par défaut ─────────────────────────────────────────────

describe('GET /api/territoires/calendar — default metric', () => {
  it('la métrique par défaut est obs (AC 3)', async () => {
    mockQuery.mockResolvedValue({ rows: [calendarRow] })
    const res = await getCalendar(req('?type=com&code=80021'))
    expect(res.status).toBe(200)
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain('COUNT(DISTINCT z.id_synthese)')
    expect(sql).not.toContain('cd_ref_sp')
  })
})

// ─── AC 4 : filtres de qualité des données ──────────────────────────────────

describe('GET /api/territoires/calendar — filtres qualité', () => {
  it('exclut les absences et les invalides par leur CODE, comme les VMs zonales (AC 4, A3 de la story 4)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getCalendar(req('?type=com&code=80021'))
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain("z.statut_observation <> 'No'")
    expect(sql).toContain("z.statut_validation NOT IN ('3', '4', '5')")
    expect(sql).not.toMatch(/id_nomenclature|get_id_nomenclature/)
  })

  // ⚠️ Cette garde existe parce que le motif NU était verrouillé ICI, et qu'un test qui
  // verrouille un défaut le rend immortel. Sur un tenant dont la colonne de statut est NULL
  // (mesuré : 47 000 lignes sur 47 000, sur une base réelle), un `<>` nu exclut TOUT : la
  // route rend `[]` avec un 200 et un cache partagé, pendant que les 6 VMs corrigées sont
  // pleines. Panne muette, sur une seule surface. Relevé en revue adverse le 2026-09-13.
  it('CONSERVE les lignes dont le statut n’est pas renseigné (portabilité multi-tenant)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getCalendar(req('?type=com&code=80021'))
    const sql = mockQuery.mock.calls[0][0] as string
    // Les deux prédicats sont des alternatives (OR), jamais des conditions supplémentaires
    // (AND) : un `AND … IS NULL` ne garderait QUE les NULL.
    expect(sql).toContain("(z.statut_observation IS NULL OR z.statut_observation <> 'No')")
    expect(sql).toContain("(z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))")
  })
})

// ─── AC 5 : tous les types de territoire ────────────────────────────────────

describe('GET /api/territoires/calendar — tous types', () => {
  const typeToAreaCode: Array<[string, string]> = [
    ['com', 'COM'],
    ['znieff', 'ZNIEFF1'],
    ['ens', 'ENS'],
    ['pnr', 'PNR'],
    ['rnn', 'RNN'],
    ['epci', 'EPCI'],
    ['mailles', 'M10'],
  ]

  it.each(typeToAreaCode)(
    'type=%s → areaTypeCode=%s (AC 5)',
    async (type, expectedAreaCode) => {
      mockQuery.mockResolvedValue({ rows: [] })
      await getCalendar(req(`?type=${type}&code=TESTCODE`))
      expect(mockQuery).toHaveBeenCalledWith(expect.any(String), [expectedAreaCode, 'TESTCODE'])
    }
  )
})

// ─── Gestion des erreurs ────────────────────────────────────────────────────

describe('GET /api/territoires/calendar — erreurs', () => {
  it('retourne 500 avec le message générique "Erreur serveur" (pas de fuite de détail SQL)', async () => {
    // Erreur SQL typique qui exposerait schéma/table en clair avec String(error)
    mockQuery.mockRejectedValue(new Error('relation "web.observatoire_secret" does not exist'))
    const res = await getCalendar(req('?type=com&code=80021'))
    expect(res.status).toBe(500)
    const body = await res.json()
    // Story 7-10 AC2 : le body ne doit contenir que le message générique, pas le détail SQL
    expect(body.error).toBe('Erreur serveur')
    expect(JSON.stringify(body)).not.toContain('observatoire_secret')
    expect(JSON.stringify(body)).not.toContain('web.')
  })

  it('couche absente (42P01 nommant diffusion) → 503 diffusion_indisponible, no-store, jamais un repli', async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error('relation "diffusion.obs_zone_publique" does not exist'), { code: '42P01' }))
    const res = await getCalendar(req('?type=com&code=80021'))
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({ error: 'diffusion_indisponible' })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('droits non posés sur la couche (42501) → 503 diffusion_indisponible', async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error('permission denied for schema diffusion'), { code: '42501' }))
    const res = await getCalendar(req('?type=com&code=80021'))
    expect(res.status).toBe(503)
  })

  it('retourne un tableau vide si aucune donnée', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    const res = await getCalendar(req('?type=com&code=99999'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toEqual({ days: [] })
  })
})

// ─── Cache headers ──────────────────────────────────────────────────────────

describe('GET /api/territoires/calendar — cache', () => {
  it('retourne les headers CACHE_AGGREGATES', async () => {
    mockQuery.mockResolvedValue({ rows: [calendarRow] })
    const res = await getCalendar(req('?type=com&code=80021'))
    // backlog-perf-home-precompute-aggregates 2026-05-07 :
    // CACHE_AGGREGATES élargi `private, max-age=300` → `public, max-age=3600,
    // s-maxage=86400, stale-while-revalidate=604800`.
    // Légitime depuis que les agrégats sont précalculés via VMs nocturnes
    // (data publique, sans PII). Cf. src/lib/cacheHeaders.ts.
    // backlog-fiches-cache-24h-dedup-catalogue 2026-08-27 : max-age aligné sur
    // s-maxage (3600 → 86400) pour éviter un retéléchargement complet des
    // agrégats à chaque réouverture de fiche > 1 h sur une instance sans CDN.
    const cc = res.headers.get('Cache-Control')
    expect(cc).toContain('public')
    expect(cc).toContain('max-age=86400')
    expect(cc).toContain('s-maxage=86400')
    expect(cc).toContain('stale-while-revalidate=604800')
  })
})
