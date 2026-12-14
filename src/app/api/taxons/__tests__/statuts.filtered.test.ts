// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 17-7 — route /api/taxons/[rang]/[cd_ref]/statuts EN MODE FILTRÉ.
 *
 * Le cube obs (pass 1) applique TOUS les axes (intersection — parité `statutsFromRows`,
 * AC-7.7) ; `buildTaxonStatutsSql` (pass 2, par cd_ref) reste INCHANGÉ. Lieu résolu via
 * type_lieu (AC-7.5). URL nue ⇒ params byte-identiques (AC-7.11).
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

import pool from '@/lib/db'
import { GET as getStatuts } from '../[rang]/[cd_ref]/statuts/route'

const mockQuery = vi.mocked(pool.query)
beforeEach(() => { mockQuery.mockReset() })

const obsRows = [{ cd_ref: '100', group2_inpn: 'Oiseaux', an_obs: 2010, nb_obs: 5 }]
const statutRows = [{ cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'CR', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' }]

function mockCube() {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never)
    .mockResolvedValueOnce({ rows: obsRows } as never)
    .mockResolvedValueOnce({ rows: statutRows } as never)
}
function call(qs: string) {
  return getStatuts(new Request(`http://localhost/api/taxons/classe/60630/statuts${qs}`), {
    params: Promise.resolve({ rang: 'classe', cd_ref: '60630' }),
  })
}

describe('taxons/statuts filtré (AC-7.7/7.5/7.11)', () => {
  it('?mois=5 → cube obs porte la clause mois (intersection complète)', async () => {
    mockCube()
    await call('?mois=5')
    const [obsSql, obsParams] = mockQuery.mock.calls[1]
    expect(obsSql).toContain('mois_obs = ANY($2::int[])')
    expect(obsParams).toEqual(['Aves', [5]])
  })

  it('pass 2 (statuts BDC par cd_ref) reste INCHANGÉ (= ANY)', async () => {
    mockCube()
    await call('?mois=5')
    const [statutsSql, statutsParams] = mockQuery.mock.calls[2]
    expect(statutsSql).toContain('= ANY($1::int[])')
    expect(statutsParams).toEqual([[100]])
  })

  it('lieu epci → VM observatoire_epci + code_zone', async () => {
    mockCube()
    await call('?lieu=200000172&type_lieu=epci')
    const [obsSql, obsParams] = mockQuery.mock.calls[1]
    expect(obsSql).toContain('web.observatoire_epci')
    expect(obsSql).toContain('code_zone = $2')
    expect(obsParams).toEqual(['Aves', '200000172'])
  })

  it('story filtres-especes-8 : plusieurs EPCI → `code_zone = ANY($2::text[])`, codes en un paramètre', async () => {
    mockCube()
    await call('?lieu=200000172,200070035&type_lieu=epci')
    const [obsSql, obsParams] = mockQuery.mock.calls[1]
    expect(obsSql).toContain('web.observatoire_epci')
    expect(obsSql).toContain('code_zone = ANY($2::text[])')
    expect(obsParams).toEqual(['Aves', ['200000172', '200070035']])
  })

  it('URL nue → chemin froid VM-first, params [rang, nom_taxon] (AC-7.11 : aucune clause filtre)', async () => {
    // [backlog-perf-fiche-taxon T1] le non filtré passe par la VM species (params [rang, nom_taxon]) ;
    // le contrat de non-régression (aucune clause filtre sur URL nue) reste tenu car la VM n'en porte pas.
    mockCube()
    await call('')
    expect(mockQuery.mock.calls[1][1]).toEqual(['classe', 'Aves'])
    expect(mockQuery.mock.calls[1][0]).not.toContain('= ANY')
  })
})
