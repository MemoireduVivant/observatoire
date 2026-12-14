// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story opt-in #1 — route /api/taxons/[rang]/[cd_ref]/statuts : axes grain-ligne.
 * Le cube obs (pass 1) honore le set cd_ref (D-B) + groupe/taxo ; pass 2 (statuts par
 * cd_ref) reste INCHANGÉ. Non-régression byte-identique URL nue.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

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

vi.mock('@/lib/db', () => {
  // story opt-in #3 : queryWithTimeout (re-fetch filtré) délègue au MÊME mock query → l'ordre
  // des appels et la séquence mockResolvedValueOnce restent inchangés.
  const query = vi.fn()
  return { default: { query }, queryWithTimeout: (s: unknown, p: unknown) => query(s, p), OPTIN_REFETCH_STATEMENT_TIMEOUT_MS: 5000 }
})
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn().mockResolvedValue([]) }))

import pool from '@/lib/db'
import { GET as getStatuts } from '../[rang]/[cd_ref]/statuts/route'

const mockQuery = vi.mocked(pool.query)
beforeEach(() => { mockQuery.mockReset() })

const obsRows = [{ cd_ref: '100', group2_inpn: 'Oiseaux', an_obs: 2010, nb_obs: 5 }]
const statutRows = [{ cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' }]

function call(qs: string) {
  return getStatuts(new Request(`http://localhost/api/taxons/classe/60630/statuts${qs}`), {
    params: Promise.resolve({ rang: 'classe', cd_ref: '60630' }),
  })
}

describe('taxons/statuts — LR/statut → set cd_ref (D-B) appliqué au cube obs', () => {
  it('?liste_rouge=VU → cube obs porte cd_ref = ANY (set passant)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never)               // 0 lbNom
      .mockResolvedValueOnce({ rows: [{ cd_ref: 100 }, { cd_ref: 200 }] } as never) // 1 périmètre (résolveur)
      .mockResolvedValueOnce({                                                       // 2 statuts (résolveur)
        rows: [
          { cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
          { cd_ref: 200, cd_type_statut: 'LRN', code_statut: 'EN', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
        ],
      } as never)
      .mockResolvedValueOnce({ rows: obsRows } as never)                             // 3 cube obs
      .mockResolvedValueOnce({ rows: statutRows } as never)                          // 4 pass 2
    await call('?liste_rouge=VU')
    const [cubeSql, cubeParams] = mockQuery.mock.calls[3]
    expect(cubeSql).toContain('cd_ref = ANY($2::int[])')
    expect(cubeParams).toEqual(['Aves', [100]]) // seul 100 passe VU
    // pass 2 inchangé (= ANY sur cd_ref du cube filtré)
    expect(mockQuery.mock.calls[4][0]).toContain('= ANY($1::int[])')
  })
})

describe('taxons/statuts — groupe / taxo sans résolveur', () => {
  function mockNoResolver() {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never)  // 0 lbNom
      .mockResolvedValueOnce({ rows: obsRows } as never)               // 1 cube obs
      .mockResolvedValueOnce({ rows: statutRows } as never)            // 2 pass 2
  }

  it('?groupe=Oiseaux → cube obs porte group2_inpn = ANY (3 requêtes, pas de résolveur)', async () => {
    mockNoResolver()
    await call('?groupe=Oiseaux')
    expect(mockQuery).toHaveBeenCalledTimes(3)
    const [cubeSql, cubeParams] = mockQuery.mock.calls[1]
    expect(cubeSql).toContain('group2_inpn = ANY($2::text[])')
    expect(cubeParams).toEqual(['Aves', ['Oiseaux']])
  })

  it('?taxo=Passeriformes&taxo_col=ordre → AND ordre = $N', async () => {
    mockNoResolver()
    await call('?taxo=Passeriformes&taxo_col=ordre')
    const [cubeSql, cubeParams] = mockQuery.mock.calls[1]
    // Story comptage 3 (D4) — sans lieu, le cube filtré lit les observations distinctes : l'axe taxo
    // y est porté par le CATALOGUE (`c.ordre`), sur la même colonne whitelistée et le même indice.
    expect(cubeSql).toContain('AND c.ordre = $2')
    expect(cubeSql).toMatch(/observatoire_espece_temporel\b/)
    expect(cubeParams).toEqual(['Aves', 'Passeriformes'])
  })
})

describe('taxons/statuts — non-régression byte-identique (AC4)', () => {
  it('URL nue → cube obs VM-first params [rang, nom_taxon], pas de clause grain-ligne', async () => {
    // [backlog-perf-fiche-taxon T1] chemin froid non filtré = VM species (params [rang, nom_taxon]).
    // La VM ne porte PAS les axes grain-ligne → non-régression AC4 préservée (aucune clause filtre).
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never)
      .mockResolvedValueOnce({ rows: obsRows } as never)
      .mockResolvedValueOnce({ rows: statutRows } as never)
    await call('')
    expect(mockQuery.mock.calls[1][1]).toEqual(['classe', 'Aves'])
    expect(mockQuery.mock.calls[1][0]).not.toContain('cd_ref = ANY')
    expect(mockQuery.mock.calls[1][0]).not.toContain('group2_inpn = ANY')
  })
})
