// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC-2.1/2.2/2.3/2.4/2.5 — route /api/especes/[cd_ref]/observations-filtrables
 * (story 17-2, contrat « grain-ligne fiche »).
 *
 * Vérifie : nominal (rows + statutsParEspece keyed cd_ref), **fixture synonyme**
 * (AC-2.2 : filtre cd_ref=$1 canonique, jamais find_cdref/taxref), mode dégradé
 * `donneesPartielles` (AC-2.3, garde nb_obs avant fetch), 304 sur `If-None-Match`
 * (AC-2.4), fallback gracieux `v_bdc_status` absente + UNION par type (AC-2.5),
 * et la validation 400.
 *
 * Ordre des appels pool.query (cas nominal) : [0] garde nb_obs (observatoire_commune),
 * [1] seuil tenant (admin_config.fiche_config, story opt-in #2), [2] UNION cross-VM,
 * [3] statuts BDC. `getRegionRefCdSig` est mocké → [] neutre (pas d'appel pool.query).
 * Le seuil est résolu APRÈS le court-circuit 304 → le cas 304 garde une seule requête.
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
}))

// ⚠️ `POOL_MAX` ajouté par la revue de code de `backlog-perf-concurrence-bornee-pool` : le repli
// cross-VM d'`observationsFiltrablesService` borne désormais sa concurrence, donc il LIT cette
// constante. Sans elle, Vitest refuse le module — bruyamment, et c'est heureux. ⛔ La valeur est
// VÉRIFIÉE contre `db.ts` par `poolConcurrenceCablage.test.ts` : un `5` recopié ici ne peut pas
// diverger en silence.
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() }, POOL_MAX: 5 }))
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn().mockResolvedValue([]) }))
// ⚠️ **Mocké, et pas seulement par confort** : depuis `backlog-statuts-s6` la préférence de
// Liste rouge du tenant entre dans l'ETag (sans quoi un `If-None-Match` rejoué servait un
// verdict d'avant le réglage — INV-007 par la porte du cache HTTP). Elle est donc résolue AVANT
// le court-circuit 304 ; non mockée, elle consommerait un `pool.query` et décalerait tout
// l'ordre d'appels documenté ci-dessus.
vi.mock('@/lib/statutsConfigServer', () => ({ getListeLrPreferee: vi.fn().mockResolvedValue(null) }))

import pool from '@/lib/db'
import { invalidateFicheConfigCache } from '@/lib/adminConfig'
import { GET } from '../[cd_ref]/observations-filtrables/route'
import { buildAggregateETag } from '@/lib/cacheHeaders'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
  // ⚠️ A7/D3 — `getDonneesVolumineusesThreshold()` (le seuil lu par le service de défense
  // profonde) est CACHÉ depuis `backlog-perf-budget-clients-pool`. Sans cache froid, seul le
  // premier cas exécuté émet sa lecture, et la séquence de `mockResolvedValueOnce` que ces
  // tests comptent se décale selon l'ordre des cas — silencieusement.
  invalidateFicheConfigCache()
})

// Deux espèces du périmètre, chacune sur 2 cellules (zone × an × mois).
const unionRows = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 5, cd_ref: '100', nom_valide: 'Aaa bbb', nom_vern: 'Vern A', group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: '42' },
  { type_territoire: 'epci', code_zone: 'E1', nom_zone: 'CC X', an_obs: 2021, mois_obs: 6, cd_ref: '100', nom_valide: 'Aaa bbb', nom_vern: 'Vern A', group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: '8' },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 5, cd_ref: '200', nom_valide: 'Ccc ddd', nom_vern: null, group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: '3' },
]
const statutRows = [
  { cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'Vulnérable', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
]

function callRoute(cdRef: string, headers?: Record<string, string>) {
  return GET(new Request(`http://localhost/api/especes/${cdRef}/observations-filtrables`, { headers }), {
    params: Promise.resolve({ cd_ref: cdRef }),
  })
}

/** Garde sous le seuil → fetch UNION + statuts. */
function mockNominal(nbObs = 1200, anMin = 1998, anMax = 2025) {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ nb_obs: nbObs, an_min: anMin, an_max: anMax }] } as never) // garde
    .mockResolvedValueOnce({ rows: [] } as never)                                                 // seuil tenant → défaut 60 000
    .mockResolvedValueOnce({ rows: unionRows } as never)                                          // UNION
    .mockResolvedValueOnce({ rows: statutRows } as never)                                         // statuts
}

describe('GET observations-filtrables — validation', () => {
  it('400 sur cd_ref invalide, sans toucher la DB', async () => {
    const res = await callRoute('abc')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('GET observations-filtrables — nominal (AC-2.1)', () => {
  it('rows grain mois + statutsParEspece keyed cd_ref (forme normalisée)', async () => {
    mockNominal()
    const res = await callRoute('100')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.rows).toHaveLength(3)
    expect(body.rows[0].cd_ref).toBe('100')
    // statuts NON répétés sur chaque ligne : lookup keyed cd_ref. La PORTÉE de la ligne LR
    // retenue (`lrTypeStatut`/`lrCdSig`) voyage avec le code depuis `backlog-statuts-s2` —
    // c'est ce qui permet à l'axe de filtre de nommer sa Liste Rouge.
    expect(body.statutsParEspece).toEqual({
      '100': { lrCode: 'VU', lrTypeStatut: 'LRN', lrCdSig: null, protege: false, znieff: false },
    })
    expect(body.donneesPartielles).toBeUndefined()
  })

  it('garde nb_obs cheap d’abord (observatoire_commune), puis UNION cross-VM', async () => {
    mockNominal()
    await callRoute('100')
    const [gardeSql, gardeParams] = mockQuery.mock.calls[0]
    expect(gardeSql).toContain('web.observatoire_commune')
    expect(gardeSql).toContain('SUM(nb_obs)')
    expect(gardeSql).not.toContain('UNION')
    expect(gardeParams).toEqual([100])
    const [unionSql] = mockQuery.mock.calls[2]
    expect(unionSql).toContain('UNION ALL')
    expect(unionSql).toContain('GROUP BY type_territoire, code_zone, nom_zone, an_obs, mois_obs, cd_ref')
  })

  it('2ᵉ passe statuts sur les cd_ref DISTINCTS retournés (= ANY array)', async () => {
    mockNominal()
    await callRoute('100')
    const [statutsSql, statutsParams] = mockQuery.mock.calls[3]
    expect(statutsSql).toContain('taxonomie.v_bdc_status')
    expect(statutsSql).toContain('= ANY($1::int[])')
    expect(statutsParams).toEqual([[100, 200]])
  })

  it('pose un ETag (proxy refresh-VM) + headers cache', async () => {
    mockNominal(1200, 1998, 2025)
    const res = await callRoute('100')
    expect(res.headers.get('ETag')).toBe(
      buildAggregateETag(['cd_ref', 100, 1200, 1998, 2025, null]),
    )
    expect(res.headers.get('Cache-Control')).toContain('s-maxage')
  })
})

describe('GET observations-filtrables — synonymes TaxRef (AC-2.2)', () => {
  it('filtre cd_ref=$1 canonique (hérité du build VM) : jamais find_cdref ni re-jointure taxref', async () => {
    // Le grain VM résout déjà les synonymes (double-jointure TaxRef au build) :
    // nb_obs du cd_ref canonique 100 inclut les obs saisies sous un synonyme.
    mockNominal()
    await callRoute('100')
    const [gardeSql, gardeParams] = mockQuery.mock.calls[0]
    const [unionSql, unionParams] = mockQuery.mock.calls[2]
    // cd_ref canonique en paramètre positionnel, sur les deux requêtes VM
    expect(gardeParams).toEqual([100])
    expect(unionParams[0]).toBe(100)
    // aucune résolution de synonyme côté route
    expect(gardeSql).not.toContain('find_cdref')
    expect(unionSql).not.toContain('find_cdref')
    expect(unionSql).not.toContain('taxonomie.taxref')
  })
})

describe('GET observations-filtrables — mode dégradé (AC-2.3)', () => {
  it('nb_obs ≥ seuil → donneesPartielles 200 sans matérialiser (garde + seuil)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ nb_obs: 70000, an_min: 1990, an_max: 2025 }] } as never) // garde
      .mockResolvedValueOnce({ rows: [] } as never)                                                // seuil tenant → 60 000
    const res = await callRoute('100')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({ rows: [], statutsParEspece: {}, donneesPartielles: true, count: 70000 })
    // garde + résolution seuil tenant (story opt-in #2) : aucune matérialisation de l'UNION lourde
    expect(mockQuery).toHaveBeenCalledTimes(2)
  })
})

describe('GET observations-filtrables — 304 If-None-Match (AC-2.4)', () => {
  it('ETag correspondant → 304 sans fetch lourd (garde seule)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ nb_obs: 1200, an_min: 1998, an_max: 2025 }] } as never)
    const etag = buildAggregateETag(['cd_ref', 100, 1200, 1998, 2025, null])
    const res = await callRoute('100', { 'if-none-match': etag })
    expect(res.status).toBe(304)
    expect(res.headers.get('ETag')).toBe(etag)
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

describe('GET observations-filtrables — fallback gracieux (AC-2.5)', () => {
  it('v_bdc_status absente (42P01) → rows servies, statutsParEspece {}', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ nb_obs: 1200, an_min: 1998, an_max: 2025 }] } as never) // garde
      .mockResolvedValueOnce({ rows: [] } as never)                                              // seuil tenant → 60 000
      .mockResolvedValueOnce({ rows: unionRows } as never)                                       // UNION
      .mockRejectedValueOnce({ code: '42P01' })                                                  // statuts absents
    const res = await callRoute('100')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.rows).toHaveLength(3)
    expect(body.statutsParEspece).toEqual({})
  })

  it('UNION en bloc échoue (42P01) → fallback par type, jamais 500', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)                                            // défaut per-type
    mockQuery
      .mockResolvedValueOnce({ rows: [{ nb_obs: 1200, an_min: 1998, an_max: 2025 }] } as never)   // garde
      .mockResolvedValueOnce({ rows: [] } as never)                                                // seuil tenant → 60 000
      .mockRejectedValueOnce({ code: '42P01' })                                                    // UNION bloc KO
    const res = await callRoute('100')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.rows).toEqual([])
    expect(body.statutsParEspece).toEqual({})
  })

  it('erreur générique → 500 sans fuiter le détail SQL', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ nb_obs: 1200, an_min: 1998, an_max: 2025 }] } as never) // garde
      .mockResolvedValueOnce({ rows: [] } as never)                                              // seuil tenant → 60 000
      .mockRejectedValueOnce(new Error('DB connection refused: secret-host:5432'))               // UNION KO générique
    const res = await callRoute('100')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
