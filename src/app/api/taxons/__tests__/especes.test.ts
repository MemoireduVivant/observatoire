// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC8 — route /api/taxons/[rang]/[cd_ref]/especes (Story 9-4).
 *
 * Vérifie validation, `GROUP BY cd_ref`, jointure statuts BDC sur les cd_ref
 * retournés, et le calcul serveur de `statutsAgreges` (nbLR = CR+EN+VU+NT, M3).
 *
 * Ordre des appels pool.query (chemin froid VM-first, backlog-perf-fiche-taxon T1/T3) :
 * [0] getTaxonLbNom, [1] liste espèces via **VM species** (`buildTaxonEspecesFromEspecesSql`,
 * représentant `repr_cd_ref` précalculé, params [rang, nom_taxon]), [2] statuts BDC. En cas
 * d'absence/vide de la VM, [1] retombe sur le **live** `buildTaxonEspecesSql` (params [lbNom]).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// ⚠️ La route consulte `requetePorteUnPreview()` pour décider de son régime de cache quand elle
// sert une réponse dérivée d'une clé PRÉVISUALISABLE (`region_ref`, `statuts_config`). Le
// prédicat appelle `headers()`, qui lève hors contexte de requête : sous Vitest il n'y en a
// aucun, et c'est DÉLIBÉRÉ côté production (le `DynamicServerError` doit remonter, cf.
// `adminConfigEffective.ts`). On le rebranche donc sur « pas de preview », le régime nominal,
// celui de 100 % des tenants, sans rien changer au chemin exercé.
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
import { GET as getEspeces } from '../[rang]/[cd_ref]/especes/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => { mockQuery.mockReset() })

const especeRows = [
  { cd_ref: '100', nom_vern: 'Mésange bleue',    nom_valide: 'Cyanistes caeruleus', group2_inpn: 'Oiseaux', nb_obs: 420 },
  { cd_ref: '200', nom_vern: 'Mésange charbonnière', nom_valide: 'Parus major',     group2_inpn: 'Oiseaux', nb_obs: 380 },
  { cd_ref: '300', nom_vern: null,                nom_valide: 'Poecile palustris',  group2_inpn: 'Oiseaux', nb_obs: 90  },
]

// cd_ref 100 : LR VU (LRN) + protection (PN) ; 200 : LR LC ; 300 : ZNIEFF déterminante (ZDET)
const statutRows = [
  { cd_ref: 100, cd_type_statut: 'LRN',  code_statut: 'VU', label_statut: 'Vulnérable',  cd_sig: null, lb_type_statut: 'Liste rouge nationale', regroupement_type: 'Liste rouge' },
  { cd_ref: 100, cd_type_statut: 'PN',   code_statut: 'PN', label_statut: 'Protégée',    cd_sig: null, lb_type_statut: 'Protection nationale',  regroupement_type: 'Protection' },
  { cd_ref: 200, cd_type_statut: 'LRN',  code_statut: 'LC', label_statut: 'Préoccupation mineure', cd_sig: null, lb_type_statut: 'Liste rouge nationale', regroupement_type: 'Liste rouge' },
  { cd_ref: 300, cd_type_statut: 'ZDET', code_statut: 'D',  label_statut: 'Déterminante', cd_sig: null, lb_type_statut: 'ZNIEFF déterminante',   regroupement_type: 'ZNIEFF' },
]

function callRoute(rang: string, cdRef: string) {
  return getEspeces(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/especes`), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

function mockResolveAndEspeces(lbNom = 'Paridae') {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ lb_nom: lbNom }] } as never)
    .mockResolvedValueOnce({ rows: especeRows } as never)
    .mockResolvedValueOnce({ rows: statutRows } as never)
}

describe('GET /api/taxons/[rang]/[cd_ref]/especes — validation', () => {
  it('retourne 400 sur rang invalide', async () => {
    const res = await callRoute('genre', '60630')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 sur cd_ref invalide', async () => {
    const res = await callRoute('famille', 'abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('payload vide cohérent quand cd_ref inexistant', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // getTaxonLbNom → null
    const res = await callRoute('famille', '9999999')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      especes: [],
      statutsAgreges: { nbTotal: 0, nbLR: 0, parCategorie: {}, nbProtegees: 0, nbZnieff: 0 },
    })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/especes — SQL', () => {
  it('liste les espèces via VM species (repli cd_ref_sp + repr_cd_ref précalculé T3), params [rang, nom_taxon]', async () => {
    mockResolveAndEspeces()
    await callRoute('famille', '60630')
    const [especesSql, especesParams] = mockQuery.mock.calls[1]
    expect(especesSql).toContain('GROUP BY cd_ref_sp') // repli sous-espèce → espèce
    expect(especesSql).toContain('repr_cd_ref')         // T3 : représentant précalculé, zéro array_agg/requête
    expect(especesSql).not.toContain('array_agg')
    expect(especesSql).not.toContain('GROUP BY cd_nom')
    expect(especesSql).toContain('rang = $1 AND nom_taxon = $2')
    expect(especesSql).toContain('observatoire_taxon_especes')
    expect(especesParams).toEqual(['famille', 'Paridae'])
  })

  it('fallback live : VM absente (42P01) → live buildTaxonEspecesSql (array_agg représentant) "famille = $1", [lbNom]', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
      .mockRejectedValueOnce({ code: '42P01' })                          // VM species absente
      .mockResolvedValueOnce({ rows: especeRows } as never)             // fallback live
      .mockResolvedValueOnce({ rows: statutRows } as never)            // statuts BDC
    await callRoute('famille', '60630')
    const [liveSql, liveParams] = mockQuery.mock.calls[2]
    expect(liveSql).toContain('array_agg') // le live recalcule le représentant par requête
    expect(liveSql).toContain('famille = $1')
    expect(liveSql).toContain('web.observatoire_commune')
    expect(liveParams).toEqual(['Paridae'])
  })

  it('joint les statuts BDC sur les cd_ref retournés (= ANY array)', async () => {
    mockResolveAndEspeces()
    await callRoute('famille', '60630')
    const [statutsSql, statutsParams] = mockQuery.mock.calls[2]
    expect(statutsSql).toContain('taxonomie.v_bdc_status')
    expect(statutsSql).toContain('= ANY($1::int[])')
    expect(statutsParams).toEqual([[100, 200, 300]])
  })

  it('ne lance pas la 2ᵉ passe statuts si aucune espèce (VM+live vides)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Paridae' }] } as never) // getTaxonLbNom
      .mockResolvedValueOnce({ rows: [] } as never)                       // VM species vide
      .mockResolvedValueOnce({ rows: [] } as never)                       // fallback live vide
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.especes).toEqual([])
    expect(mockQuery).toHaveBeenCalledTimes(3) // lbNom + VM + live, jamais les statuts BDC
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/especes — payload + statutsAgreges', () => {
  it('enrichit chaque espèce de lrCode/protege/znieff', async () => {
    mockResolveAndEspeces()
    const res = await callRoute('famille', '60630')
    const body = await res.json()
    expect(body.especes).toEqual([
      { cd_ref: '100', nom_vern: 'Mésange bleue', nom_valide: 'Cyanistes caeruleus', group2_inpn: 'Oiseaux', nb_obs: 420, lrCode: 'VU', protege: true,  znieff: false },
      { cd_ref: '200', nom_vern: 'Mésange charbonnière', nom_valide: 'Parus major',  group2_inpn: 'Oiseaux', nb_obs: 380, lrCode: 'LC', protege: false, znieff: false },
      { cd_ref: '300', nom_vern: null, nom_valide: 'Poecile palustris', group2_inpn: 'Oiseaux', nb_obs: 90, lrCode: null, protege: false, znieff: true },
    ])
  })

  it('agrège statutsAgreges côté serveur (nbLR = CR+EN+VU+NT)', async () => {
    mockResolveAndEspeces()
    const res = await callRoute('famille', '60630')
    const body = await res.json()
    expect(body.statutsAgreges).toEqual({
      nbTotal: 3,
      nbLR: 1, // seul VU compte parmi CR+EN+VU+NT ; LC exclu
      parCategorie: { VU: 1, LC: 1 },
      nbProtegees: 1,
      nbZnieff: 1,
    })
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/especes — erreurs', () => {
  it('retourne 500 générique sans fuiter le détail SQL', async () => {
    mockQuery.mockRejectedValue(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
