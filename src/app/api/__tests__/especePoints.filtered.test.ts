// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 17-6 — routes points filtrées.
 *   - /api/especes/[cd_ref]/points       (espèce)
 *   - /api/taxons/[rang]/[cd_ref]/points  (taxon supra)
 *
 * Vérifie : clauses EXTRACT(YEAR/MONTH FROM s.date_min) ; filtre absent = SQL
 * stateless identique à 8-7 (AC-CARTE.10) ; truncated→no-store inchangé ;
 * double-jointure TaxRef conservée ; 42P01 gracieux (taxon).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

// Story backlog-perimetre-regnes-admin — périmètre LIBRE (= instance sans ligne
// `admin_config['perimetre_regnes']`, le cas nominal). Mocké ICI plutôt que laissé
// au vrai résolveur parce que celui-ci lit `admin_config` VIA `pool.query` : sans ce
// mock il consommerait le premier `mockResolvedValueOnce` du fichier et décalerait
// l'ordre des appels que ces tests vérifient explicitement. Le câblage réel est
// couvert par `src/lib/__tests__/perimetreRegnesCablage.test.ts` (garde statique).
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: async () => ({ regnes: [] }),
  getPerimetreRegnesStored: async () => null,
  estPerimetreRestreint: () => false,
  estRegneInclus: () => true,
  sqlFiltreRegne: () => ({ clause: '', params: [] }),
  sqlPerimetreRegne: () => ({ joins: '', clause: '', params: [] }),
  invalidatePerimetreRegnesCache: () => {},
  PERIMETRE_REGNES_DEFAUT: { regnes: [] },
}))

vi.mock('@/lib/especeServerData', () => ({
  getTaxonLbNom: vi.fn(),
}))

import pool from '@/lib/db'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { GET as getEspecePoints } from '../especes/[cd_ref]/points/route'
import { GET as getTaxonPoints } from '../taxons/[rang]/[cd_ref]/points/route'

const mockQuery = vi.mocked(pool.query)
const mockGetTaxonLbNom = vi.mocked(getTaxonLbNom)

beforeEach(() => {
  mockQuery.mockReset()
  mockGetTaxonLbNom.mockReset()
})

const pointRows = [
  { id_synthese: 1, lon: 2.5, lat: 49.8, an: 2020, mois: 5, jour: '2020-05-17' },
  { id_synthese: 2, lon: 2.6, lat: 49.9, an: 2019, mois: 3, jour: '2019-03-02' },
]

function callEspece(cdRef: string, qs = '') {
  const url = `http://localhost/api/especes/${cdRef}/points${qs ? '?' + qs : ''}`
  return getEspecePoints(new Request(url), { params: Promise.resolve({ cd_ref: cdRef }) })
}

function callTaxon(rang: string, cdRef: string, qs = '') {
  const url = `http://localhost/api/taxons/${rang}/${cdRef}/points${qs ? '?' + qs : ''}`
  return getTaxonPoints(new Request(url), { params: Promise.resolve({ rang, cd_ref: cdRef }) })
}

// ─────────────────── Route espèce /points ────────────────────────────────────

describe('GET /api/especes/[cd_ref]/points', () => {
  it('cd_ref invalide → 400', async () => {
    const res = await callEspece('abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('sans filtre → SQL contient double-jointure TaxRef (non-régression)', async () => {
    mockQuery.mockResolvedValue({ rows: pointRows } as never)
    await callEspece('67890')

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toContain('taxonomie.taxref t')
    expect(calledSql).toContain('taxonomie.taxref tref')
    expect(calledSql).toContain('tref.cd_ref = $1')
    expect(calledSql).toContain('LIMIT $2')
    // Pas de clause temporelle dans le WHERE sans filtre (EXTRACT présent dans SELECT, pas dans WHERE)
    expect(calledSql).not.toContain('= ANY($3::int[])')
    expect(calledSql).not.toContain('>= $3')
  })

  it('sans filtre → params [cdRef, 25001]', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callEspece('67890')
    expect(mockQuery.mock.calls[0]?.[1]).toEqual([67890, 25001])
  })

  it('?mois=5,6 → clause EXTRACT(MONTH …) en $3', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callEspece('67890', 'mois=5,6')

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toContain('EXTRACT(MONTH FROM o.date_min) = ANY($3::int[])')

    const calledParams = mockQuery.mock.calls[0]?.[1] as unknown[]
    expect(calledParams).toEqual([67890, 25001, [5, 6]])
  })

  it('?annee_min=2010&annee_max=2022 → clauses EXTRACT(YEAR …) en $3/$4', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callEspece('67890', 'annee_min=2010&annee_max=2022')

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toContain('EXTRACT(YEAR FROM o.date_min) >= $3')
    expect(calledSql).toContain('EXTRACT(YEAR FROM o.date_min) <= $4')

    const calledParams = mockQuery.mock.calls[0]?.[1] as unknown[]
    expect(calledParams).toEqual([67890, 25001, 2010, 2022])
  })

  it('?annees=2018,2019 → clause ANY($3::int[]) set années', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callEspece('67890', 'annees=2018,2019')

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toContain('EXTRACT(YEAR FROM o.date_min) = ANY($3::int[])')
    expect(mockQuery.mock.calls[0]?.[1]).toEqual([67890, 25001, [2018, 2019]])
  })

  it('truncated=true → Cache-Control: no-store inchangé', async () => {
    // 25001 lignes → tronqué
    const truncRows = Array.from({ length: 25001 }, (_, i) => ({
      id_synthese: i, lon: 2.5, lat: 49.8, an: 2020, mois: 5,
    }))
    mockQuery.mockResolvedValue({ rows: truncRows } as never)
    const res = await callEspece('67890')
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = await res.json() as { meta: { truncated: boolean } }
    expect(body.meta.truncated).toBe(true)
  })

  it('features GeoJSON correctement construites', async () => {
    mockQuery.mockResolvedValue({ rows: pointRows } as never)
    const res = await callEspece('67890')
    const body = await res.json() as { features: { geometry: { coordinates: number[] }; properties: { a: number; m: number } }[] }
    expect(body.features).toHaveLength(2)
    expect(body.features[0].geometry.coordinates).toEqual([2.5, 49.8])
    expect(body.features[0].properties.a).toBe(2020)
    expect(body.features[0].properties.m).toBe(5)
  })

  // ── Story backlog-popup-points-obs-cachees — AC-3 / D5 ────────────────────

  it('AC-3 — chaque feature porte `d` au jour, clé COURTE (jamais `date_min`)', async () => {
    mockQuery.mockResolvedValue({ rows: pointRows } as never)
    const res = await callEspece('67890')
    const body = await res.json() as { features: { properties: Record<string, unknown> }[] }

    expect(body.features[0].properties.d).toBe('2020-05-17')
    expect(body.features[1].properties.d).toBe('2019-03-02')
    // La clé longue coûterait 7 octets × 25 000 pour zéro information (D5).
    expect(body.features[0].properties).not.toHaveProperty('date_min')
  })

  it('AC-3 — la date est formatée en SQL, jamais sérialisée depuis un objet Date', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callEspece('67890')
    // `pg` remonte `date_min` en `Date` JS, dont le JSON est UTC : une obs saisie en soirée
    // s'afficherait la veille. `TO_CHAR` côté serveur est ce qui l'empêche.
    expect(mockQuery.mock.calls[0]?.[0] as string).toContain("TO_CHAR(o.date_min, 'YYYY-MM-DD')")
  })

  it("AC-3 (négatif) — `d` est le SEUL champ ajouté : ni `n`, ni `total`, ni agrégation", async () => {
    mockQuery.mockResolvedValue({ rows: pointRows } as never)
    const res = await callEspece('67890')
    const body = await res.json() as {
      features: { properties: Record<string, unknown> }[]
      meta: Record<string, unknown>
    }

    // D1 : le compte se fait côté client sur les features rendues. Un champ de plus est payé
    // × 25 000 ; un `COUNT(*) OVER (PARTITION BY …)` serait mort-né sur deux des trois routes.
    expect(Object.keys(body.features[0].properties).sort()).toEqual(['a', 'd', 'id', 'm'])
    // Story `backlog-sensibilite-5a` : UN scalaire de plus dans `meta`, payé une fois, jamais par
    // feature : les observations diffusées qui ne se dessinent pas, par une seconde lecture.
    expect(Object.keys(body.meta).sort()).toEqual(['limit', 'nb_non_ponctuelles', 'returned', 'truncated'])

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).not.toContain('OVER (PARTITION BY')
    expect(calledSql).not.toContain('GROUP BY')
  })
})

// ─────────────────── Route taxon /points ─────────────────────────────────────

describe('GET /api/taxons/[rang]/[cd_ref]/points', () => {
  it('rang invalide → 400', async () => {
    const res = await callTaxon('genre', '12345')
    expect(res.status).toBe(400)
  })

  it('lbNom null → 200 features=[]', async () => {
    mockGetTaxonLbNom.mockResolvedValue(null)
    const res = await callTaxon('classe', '12345')
    expect(res.status).toBe(200)
    const body = await res.json() as { features: unknown[] }
    expect(body.features).toEqual([])
  })

  it('sans filtre → SQL stateless (tref.classe = $1, LIMIT $2)', async () => {
    mockGetTaxonLbNom.mockResolvedValue('Aves')
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callTaxon('classe', '12345')

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toContain('tref.classe = $1')
    expect(calledSql).toContain('LIMIT $2')
    // Pas de clause temporelle dans le WHERE sans filtre
    expect(calledSql).not.toContain('= ANY($3::int[])')
    expect(calledSql).not.toContain('>= $3')

    expect(mockQuery.mock.calls[0]?.[1]).toEqual(['Aves', 25001])
  })

  it('?mois=5 → EXTRACT(MONTH …) en $3, params [lbNom, 25001, [5]]', async () => {
    mockGetTaxonLbNom.mockResolvedValue('Aves')
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callTaxon('classe', '12345', 'mois=5')

    const calledSql = mockQuery.mock.calls[0]?.[0] as string
    expect(calledSql).toContain('EXTRACT(MONTH FROM o.date_min) = ANY($3::int[])')
    expect(mockQuery.mock.calls[0]?.[1]).toEqual(['Aves', 25001, [5]])
  })

  // Story `backlog-sensibilite-5a` (B7) : la route lit la couche ; une couche absente n'est plus
  // le repli gracieux d'une VM absente, c'est un 503 nommé, jamais une collection vide.
  it('42P01 sur la couche → 503 diffusion_indisponible, no-store', async () => {
    mockGetTaxonLbNom.mockResolvedValue('Aves')
    mockQuery.mockRejectedValue({ code: '42P01' })
    const res = await callTaxon('classe', '12345')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'diffusion_indisponible' })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('une erreur PG_UNDEFINED hors couche (getTaxonLbNom) garde son repli vide', async () => {
    mockGetTaxonLbNom.mockRejectedValue({ code: '42703' })
    const res = await callTaxon('classe', '12345')
    expect(res.status).toBe(200)
    expect((await res.json() as { features: unknown[] }).features).toEqual([])
  })
})
