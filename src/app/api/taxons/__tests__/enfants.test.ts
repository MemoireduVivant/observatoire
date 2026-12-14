// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — route /api/taxons/[rang]/[cd_ref]/enfants (Story prep-postepic17-8, D-NAV.1).
 *
 * Vérifie : validation rang/cd_ref ; court-circuit `famille`→[] (D-NAV.2, sans
 * requête) ; SQL nominal GROUP BY VM catalogue par `cd_ref_{childRang}` (colonnes
 * whitelistées, cd_ref parent en $1) ; tri nb_obs DESC + filtre cd_ref null/nom
 * vide ; fallback live 42P01 (résolution lb_nom + GROUP BY observatoire_commune).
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


import pool from '@/lib/db'
import { GET as getEnfants } from '../[rang]/[cd_ref]/enfants/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => { mockQuery.mockReset() })

function callRoute(rang: string, cdRef: string) {
  return getEnfants(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/enfants`), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

describe('GET /api/taxons/[rang]/[cd_ref]/enfants — validation & plafond famille', () => {
  it('retourne 400 sur rang invalide (genre non routable)', async () => {
    const res = await callRoute('genre', '185961')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 sur cd_ref invalide', async () => {
    const res = await callRoute('classe', 'abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('court-circuite famille → { enfants: [] } SANS requête (D-NAV.2)', async () => {
    const res = await callRoute('famille', '186141')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ enfants: [] })
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/enfants — SQL nominal (VM catalogue)', () => {
  it('GROUP BY par cd_ref_{childRang} sur la VM catalogue, cd_ref parent en $1', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { nom: 'Passeriformes', cd_ref: '3000', nb_obs: 5000, nb_especes: 120 },
        { nom: 'Anseriformes', cd_ref: '2500', nb_obs: 1200, nb_especes: 30 },
      ],
    } as never)
    // classe (Aves) → enfant = ordre
    const res = await callRoute('classe', '185961')
    expect(res.status).toBe(200)
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('web.observatoire_especes_catalogue')
    expect(sql).toContain('cd_ref_classe = $1') // parent
    expect(sql).toContain('ordre AS nom') // childNameCol
    expect(sql).toContain('cd_ref_ordre AS cd_ref') // childCdRefCol
    expect(sql).toContain('GROUP BY ordre, cd_ref_ordre')
    expect(sql).toContain('ORDER BY nb_obs DESC')
    expect(sql).toContain('cd_ref_ordre IS NOT NULL')
    expect(params).toEqual([185961]) // cd_ref ENTIER positionnel
  })

  it('résout childRang = R+1 strict (regne→phylum, ordre→famille)', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await callRoute('regne', '1')
    expect(mockQuery.mock.calls[0][0]).toContain('cd_ref_phylum AS cd_ref')
    expect(mockQuery.mock.calls[0][0]).toContain('cd_ref_regne = $1')
    mockQuery.mockClear()
    await callRoute('ordre', '3000')
    expect(mockQuery.mock.calls[0][0]).toContain('cd_ref_famille AS cd_ref')
    expect(mockQuery.mock.calls[0][0]).toContain('cd_ref_ordre = $1')
  })

  it('mappe les lignes, filtre cd_ref null / nom vide, préserve l’ordre DESC', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { nom: 'Passeriformes', cd_ref: '3000', nb_obs: 5000, nb_especes: 120 },
        { nom: 'SansCdRef', cd_ref: null, nb_obs: 999, nb_especes: 1 }, // exclu
        { nom: '   ', cd_ref: '4000', nb_obs: 10, nb_especes: 1 },       // nom vide → exclu
        { nom: 'Anseriformes', cd_ref: 2500, nb_obs: 1200, nb_especes: 30 },
      ],
    } as never)
    const res = await callRoute('classe', '185961')
    const body = await res.json()
    expect(body.enfants).toEqual([
      { nom: 'Passeriformes', cdRef: 3000, nbObs: 5000, nbEspeces: 120 },
      { nom: 'Anseriformes', cdRef: 2500, nbObs: 1200, nbEspeces: 30 },
    ])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/enfants — fallback live 42P01', () => {
  it('bascule sur GROUP BY observatoire_commune avec lb_nom résolu + id_rang enfant', async () => {
    const err = Object.assign(new Error('relation does not exist'), { code: '42P01' })
    mockQuery
      .mockRejectedValueOnce(err)                                  // [0] catalogue VM absente
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never) // [1] getTaxonLbNom
      .mockResolvedValueOnce({                                      // [2] fallback live
        rows: [{ nom: 'Passeriformes', cd_ref: '3000', nb_obs: 5000, nb_especes: 120 }],
      } as never)
    const res = await callRoute('classe', '185961')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.enfants).toEqual([
      { nom: 'Passeriformes', cdRef: 3000, nbObs: 5000, nbEspeces: 120 },
    ])
    const [fallbackSql, fallbackParams] = mockQuery.mock.calls[2]
    expect(fallbackSql).toContain('web.observatoire_commune')
    expect(fallbackSql).toContain('taxonomie.taxref')
    expect(fallbackSql).toContain('classe = $1') // parentNameCol
    expect(fallbackParams).toEqual(['Aves', 'OR']) // lb_nom + id_rang enfant (ordre = OR)
  })

  it('fallback : cd_ref parent introuvable → { enfants: [] } sans GROUP BY live', async () => {
    const err = Object.assign(new Error('relation does not exist'), { code: '42P01' })
    mockQuery
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce({ rows: [] } as never) // getTaxonLbNom → null
    const res = await callRoute('classe', '999999')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.enfants).toEqual([])
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/enfants — erreurs', () => {
  it('retourne 500 générique sans fuiter le détail SQL (erreur non-42P01)', async () => {
    mockQuery.mockRejectedValue(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('classe', '185961')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
