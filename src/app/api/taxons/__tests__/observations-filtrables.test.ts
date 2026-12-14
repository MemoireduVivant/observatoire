// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC-2.1/2.5 — route /api/taxons/[rang]/[cd_ref]/observations-filtrables
 * (story 17-2, miroir taxon supra du contrat « grain-ligne fiche »).
 *
 * Vérifie : validation 3 couches (rang whitelist + cd_ref), périmètre `lb_nom`
 * résolu serveur (`getTaxonLbNom` → `WHERE {RANG_COL} = $1`), nominal supra
 * (rows + statutsParEspece), et le payload vide cohérent quand lb_nom est null.
 *
 * Ordre des appels pool.query (cas nominal) : [0] getTaxonLbNom (taxref), [1] garde
 * nb_obs, [2] seuil tenant (admin_config.fiche_config, story opt-in #2), [3] UNION
 * cross-VM, [4] statuts BDC. `getRegionRefCdSig` mocké → []. Le seuil est résolu APRÈS
 * le court-circuit 304 (cas lb_nom null → payload vide avant la garde, reste 1 requête).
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

vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn().mockResolvedValue([]) }))

import pool from '@/lib/db'
import { GET } from '../[rang]/[cd_ref]/observations-filtrables/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => { mockQuery.mockReset() })

const unionRows = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 5, cd_ref: '100', nom_valide: 'Aaa bbb', nom_vern: 'Vern A', group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: '42' },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 5, cd_ref: '200', nom_valide: 'Ccc ddd', nom_vern: null, group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: '3' },
]
const statutRows = [
  { cd_ref: 200, cd_type_statut: 'ZDET', code_statut: 'D', label_statut: 'Déterminante', cd_sig: null, lb_type_statut: 'ZNIEFF', regroupement_type: 'ZNIEFF' },
]

function callRoute(rang: string, cdRef: string) {
  return GET(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/observations-filtrables`), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

function mockNominal(lbNom = 'Paridae') {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ lb_nom: lbNom }] } as never)                                  // getTaxonLbNom
    .mockResolvedValueOnce({ rows: [{ nb_obs: 5821, an_min: 1995, an_max: 2025 }] } as never)       // garde
    .mockResolvedValueOnce({ rows: [] } as never)                                                   // seuil tenant → 60 000
    .mockResolvedValueOnce({ rows: unionRows } as never)                                            // UNION
    .mockResolvedValueOnce({ rows: statutRows } as never)                                           // statuts
}

describe('GET taxons/observations-filtrables — validation', () => {
  it('400 sur rang invalide (genre exclu), sans DB', async () => {
    const res = await callRoute('genre', '60630')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('400 sur cd_ref invalide, sans DB', async () => {
    const res = await callRoute('famille', 'abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('lb_nom null (cd_ref inexistant/incohérent) → payload vide 200, garde seule', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // getTaxonLbNom → null
    const res = await callRoute('famille', '9999999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rows: [], statutsParEspece: {} })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

describe('GET taxons/observations-filtrables — nominal supra (AC-2.1)', () => {
  it('périmètre WHERE {RANG_COL} = $1 (lb_nom résolu serveur), rows + statuts keyed', async () => {
    mockNominal()
    const res = await callRoute('famille', '60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.rows).toHaveLength(2)
    // `backlog-statuts-s2` — portée de la ligne LR retenue transportée ; `null` ici (aucune LR).
    expect(body.statutsParEspece).toEqual({
      '200': { lrCode: null, lrTypeStatut: null, lrCdSig: null, protege: false, znieff: true },
    })
    // garde + UNION filtrées par la colonne-rang whitelistée, lb_nom en $1
    const [gardeSql, gardeParams] = mockQuery.mock.calls[1]
    expect(gardeSql).toContain('WHERE famille = $1')
    expect(gardeParams).toEqual(['Paridae'])
    const [unionSql, unionParams] = mockQuery.mock.calls[3]
    expect(unionSql).toContain('WHERE famille = $1')
    expect(unionParams[0]).toBe('Paridae')
  })

  it('lb_nom jamais reçu du client : résolu via getTaxonLbNom (taxref, id_rang positionnel)', async () => {
    mockNominal()
    await callRoute('famille', '60630')
    const [lbSql, lbParams] = mockQuery.mock.calls[0]
    expect(lbSql).toContain('taxonomie.taxref')
    expect(lbParams).toEqual([60630, 'FM'])
  })
})
