// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC10,12 — route /api/taxons/[rang]/[cd_ref]/statuts (Story 16-2).
 *
 * Vérifie la validation 3 couches, les 2 passes SQL (obs cube × année + statuts
 * BDC), le payload cube (lignes par espèce préservant l'identité cd_ref), et le
 * **fallback gracieux** `42P01` → cube vide en 200 (jamais 500).
 *
 * Ordre des appels pool.query (chemin froid VM-first, backlog-perf-fiche-taxon T1) :
 * [0] getTaxonLbNom, [1] obs cube via **VM species** (`buildTaxonStatutsCubeFromEspecesSql`,
 * params [rang, nom_taxon]), [2] statuts BDC. En cas d'absence/vide de la VM, [1] retombe
 * gracieusement sur le **live** `buildTaxonStatutsCubeObsSql` (params [lbNom, …]) avant les statuts.
 * (getRegionRefCdSig passe par getAdminConfigCached, memoïsé / fallback [] neutre.)
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// BAS-1 (correctif de revue adverse du 2026-09-03) — cette route consulte désormais
// `requetePorteUnPreview()` pour refuser d'écrire dans un cache PARTAGÉ quand la requête porte
// un preview. Le prédicat appelle `headers()`, qui lève hors contexte de requête : sous Vitest
// il n'y en a aucun, et c'est DÉLIBÉRÉ côté production (le `DynamicServerError` doit remonter,
// cf. `adminConfigEffective.ts`). On le rebranche donc sur « pas de preview » — le régime
// nominal, celui de 100 % des tenants —, sans rien changer au chemin exercé.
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
import { GET as getStatuts } from '../[rang]/[cd_ref]/statuts/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => { mockQuery.mockReset() })

// cd_ref 100 : CR présent 2010 + 2011 (clé non-additivité) ; 200 : 2011 ; 300 : 2010.
const obsRows = [
  { cd_ref: '100', group2_inpn: 'Oiseaux', an_obs: 2010, nb_obs: 5 },
  { cd_ref: '100', group2_inpn: 'Oiseaux', an_obs: 2011, nb_obs: 8 },
  { cd_ref: '200', group2_inpn: 'Mammifères', an_obs: 2011, nb_obs: 3 },
  { cd_ref: '300', group2_inpn: 'Oiseaux', an_obs: 2010, nb_obs: 2 },
]
const statutRows = [
  { cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'CR', label_statut: 'En danger critique', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
  { cd_ref: 200, cd_type_statut: 'ZDET', code_statut: 'D', label_statut: 'Déterminante', cd_sig: null, lb_type_statut: 'ZNIEFF', regroupement_type: 'ZNIEFF' },
  { cd_ref: 300, cd_type_statut: 'LRN', code_statut: 'LC', label_statut: 'Préoccupation mineure', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
]

function callRoute(rang: string, cdRef: string) {
  return getStatuts(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/statuts`), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

function mockResolveAndCube(lbNom = 'Aves') {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ lb_nom: lbNom }] } as never)
    .mockResolvedValueOnce({ rows: obsRows } as never)
    .mockResolvedValueOnce({ rows: statutRows } as never)
}

describe('GET /api/taxons/[rang]/[cd_ref]/statuts — validation', () => {
  it('retourne 400 sur rang invalide (genre exclu)', async () => {
    const res = await callRoute('genre', '60630')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 sur cd_ref invalide', async () => {
    const res = await callRoute('classe', 'abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('cube vide cohérent quand cd_ref inexistant (lbNom null)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // getTaxonLbNom → null
    const res = await callRoute('classe', '9999999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ especes: [] })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('cube vide si pass 1 (obs) VM+live vides — pas de 2ᵉ passe (statuts BDC)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never) // getTaxonLbNom
      .mockResolvedValueOnce({ rows: [] } as never)                    // VM species vide
      .mockResolvedValueOnce({ rows: [] } as never)                    // fallback live vide
    const res = await callRoute('classe', '60630')
    expect(res.status).toBe(200)
    expect((await res.json()).especes).toEqual([])
    expect(mockQuery).toHaveBeenCalledTimes(3) // lbNom + VM + live, jamais les statuts BDC
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/statuts — SQL 2 passes', () => {
  it('pass 1 : VM species pré-agrégée (GROUP BY cd_ref, an_obs), params [rang, nom_taxon]', async () => {
    mockResolveAndCube()
    await callRoute('classe', '60630')
    const [obsSql, obsParams] = mockQuery.mock.calls[1]
    expect(obsSql).toContain('GROUP BY cd_ref, an_obs')
    expect(obsSql).toContain('group2_inpn')
    expect(obsSql).toContain('rang = $1 AND nom_taxon = $2')
    expect(obsSql).toContain('observatoire_taxon_especes')
    expect(obsParams).toEqual(['classe', 'Aves'])
  })

  it('fallback live : VM absente (42P01) → live buildTaxonStatutsCubeObsSql whitelisté "classe = $1", params [lbNom]', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never) // getTaxonLbNom
      .mockRejectedValueOnce({ code: '42P01' })                        // VM species absente
      .mockResolvedValueOnce({ rows: obsRows } as never)               // fallback live
      .mockResolvedValueOnce({ rows: statutRows } as never)            // statuts BDC
    await callRoute('classe', '60630')
    const [liveSql, liveParams] = mockQuery.mock.calls[2]
    expect(liveSql).toContain('GROUP BY cd_ref, an_obs')
    expect(liveSql).toContain('classe = $1')
    expect(liveSql).toContain('web.observatoire_commune')
    expect(liveParams).toEqual(['Aves'])
  })

  it('pass 2 : statuts BDC sur les cd_ref DISTINCTS retournés (= ANY array)', async () => {
    mockResolveAndCube()
    await callRoute('classe', '60630')
    const [statutsSql, statutsParams] = mockQuery.mock.calls[2]
    expect(statutsSql).toContain('taxonomie.v_bdc_status')
    expect(statutsSql).toContain('= ANY($1::int[])')
    // cd_ref 100 dédupliqué malgré 2 lignes obs (2010 + 2011).
    expect(statutsParams).toEqual([[100, 200, 300]])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/statuts — payload cube', () => {
  it('émet une ligne par cd_ref avec groupe + statut classé + années', async () => {
    mockResolveAndCube()
    const res = await callRoute('classe', '60630')
    const body = await res.json()
    expect(body.especes).toEqual([
      { cd_ref: '100', group2_inpn: 'Oiseaux', lrCode: 'CR', protege: false, znieff: false, annees: [{ an_obs: 2010, nb_obs: 5 }, { an_obs: 2011, nb_obs: 8 }] },
      { cd_ref: '200', group2_inpn: 'Mammifères', lrCode: null, protege: false, znieff: true, annees: [{ an_obs: 2011, nb_obs: 3 }] },
      { cd_ref: '300', group2_inpn: 'Oiseaux', lrCode: 'LC', protege: false, znieff: false, annees: [{ an_obs: 2010, nb_obs: 2 }] },
    ])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/statuts — fallback gracieux + erreurs', () => {
  it('VM ET live absentes (42P01, instance mdv minimale) → cube vide en 200, jamais 500', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never)
      .mockRejectedValueOnce({ code: '42P01' }) // VM species absente
      .mockRejectedValueOnce({ code: '42P01' }) // observatoire_commune absente aussi
    const res = await callRoute('classe', '60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ especes: [] })
  })

  it('colonne absente (42703) VM+live → cube vide en 200', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never)
      .mockRejectedValueOnce({ code: '42703' }) // VM species : colonne absente
      .mockRejectedValueOnce({ code: '42703' }) // live : colonne absente
    const res = await callRoute('classe', '60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ especes: [] })
  })

  it('erreur générique (VM) → 500 sans fuiter le détail SQL', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never)
      .mockRejectedValueOnce(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('classe', '60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
