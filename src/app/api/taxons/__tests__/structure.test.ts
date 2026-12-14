// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC11,13 — route /api/taxons/[rang]/[cd_ref]/structure (Story 16-3).
 *
 * Vérifie la validation 3 couches, les 2 passes SQL (cube par espèce × année +
 * ascendance, puis saisonnalité mois × groupe), le payload cube (lignes par espèce
 * préservant l'identité cd_ref + ascendance), et le **fallback gracieux** `42P01`
 * → cube vide en 200 (jamais 500).
 *
 * Ordre des appels pool.query (chemin froid VM-first, backlog-perf-fiche-taxon T1) :
 * [0] getTaxonLbNom, [1] cube structure via **VM species** (`buildTaxonStructureFromEspecesSql`,
 * params [rang, nom_taxon]), [2] saison (live). En cas d'absence/vide de la VM, [1] retombe
 * gracieusement sur le **live** `buildTaxonStructureSql` (params [lbNom]) avant la saison.
 * Route VM-only : pas de getRegionRefCdSig (versant structure, pas conservation).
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
import { GET as getStructure } from '../[rang]/[cd_ref]/structure/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => { mockQuery.mockReset() })

// cd_ref 100 (Paridae) : 2010 + 2011 (clé non-additivité) ; 200 (Paridae) : 2011 ; 300 (Corvidae) : 2010.
const structureRows = [
  { cd_ref: '100', nom_valide: 'Parus major', nom_vern: 'Mésange charbonnière', group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', an_obs: 2010, nb_obs: 5 },
  { cd_ref: '100', nom_valide: 'Parus major', nom_vern: 'Mésange charbonnière', group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', an_obs: 2011, nb_obs: 8 },
  { cd_ref: '200', nom_valide: 'Cyanistes caeruleus', nom_vern: 'Mésange bleue', group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', an_obs: 2011, nb_obs: 3 },
  { cd_ref: '300', nom_valide: 'Corvus corone', nom_vern: 'Corneille noire', group2_inpn: 'Oiseaux', famille: 'Corvidae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', an_obs: 2010, nb_obs: 2 },
]
// Grain enrichi S0 (ADR-18Cx-01) : ordre/famille sur chaque point ; une ligne
// null/null prouve le NON-filtre côté SQL (parité AC3).
const saisonRows = [
  { mois_obs: 4, group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', nb_obs: 10 },
  { mois_obs: 5, group2_inpn: 'Oiseaux', ordre: null, famille: null, nb_obs: 8 },
]

function callRoute(rang: string, cdRef: string) {
  return getStructure(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/structure`), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })
}

function mockResolveAndCube(lbNom = 'Aves') {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ lb_nom: lbNom }] } as never)
    .mockResolvedValueOnce({ rows: structureRows } as never)
    .mockResolvedValueOnce({ rows: saisonRows } as never)
}

describe('GET /api/taxons/[rang]/[cd_ref]/structure — validation', () => {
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

  it('cube vide cohérent quand cd_ref inexistant (lbNom null) — pas de passe SQL', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never) // getTaxonLbNom → null
    const res = await callRoute('classe', '9999999')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ especes: [], saisonnaliteGroupe: [] })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('cube vide si pass 1 (structure) VM+live vides — pas de 2ᵉ passe (saison)', async () => {
    // VM-first : VM vide → fallback live → live vide → cube vide, PAS de passe saison.
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never) // getTaxonLbNom
      .mockResolvedValueOnce({ rows: [] } as never)                    // VM species vide
      .mockResolvedValueOnce({ rows: [] } as never)                    // fallback live vide
    const res = await callRoute('classe', '60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ especes: [], saisonnaliteGroupe: [] })
    expect(mockQuery).toHaveBeenCalledTimes(3) // lbNom + VM + live, jamais la saison
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/structure — SQL 2 passes', () => {
  it('pass 1 : VM species pré-agrégée (GROUP BY cd_ref, an_obs + ascendance), params [rang, nom_taxon]', async () => {
    mockResolveAndCube()
    await callRoute('classe', '60630')
    const [structSql, structParams] = mockQuery.mock.calls[1]
    expect(structSql).toContain('GROUP BY cd_ref, an_obs')
    for (const col of ['famille', 'ordre', 'classe', 'phylum', 'regne', 'group2_inpn']) {
      expect(structSql).toContain(col)
    }
    // VM species : filtre (rang, nom_taxon) en $1/$2, jamais la colonne-rang en dur.
    expect(structSql).toContain('rang = $1 AND nom_taxon = $2')
    expect(structSql).toContain('observatoire_taxon_especes')
    // VM-only : aucune source gn_synthese/v_bdc_status/taxref.
    expect(structSql).not.toContain('gn_synthese')
    expect(structSql).not.toContain('v_bdc_status')
    expect(structParams).toEqual(['classe', 'Aves'])
  })

  it('fallback live : VM absente (42P01) → live buildTaxonStructureSql whitelisté "classe = $1", params [lbNom]', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never) // getTaxonLbNom
      .mockRejectedValueOnce({ code: '42P01' })                        // VM species absente
      .mockResolvedValueOnce({ rows: structureRows } as never)         // fallback live
      .mockResolvedValueOnce({ rows: saisonRows } as never)            // saison
    await callRoute('classe', '60630')
    const [liveSql, liveParams] = mockQuery.mock.calls[2]
    expect(liveSql).toContain('GROUP BY cd_ref, an_obs')
    expect(liveSql).toContain('classe = $1')
    expect(liveSql).toContain('web.observatoire_commune')
    expect(liveParams).toEqual(['Aves'])
  })

  it('pass 2 : GROUP BY (mois × group2 × ordre × famille), sans filtre ordre/famille (S0), même param périmètre', async () => {
    mockResolveAndCube()
    await callRoute('classe', '60630')
    const [saisonSql, saisonParams] = mockQuery.mock.calls[2]
    expect(saisonSql).toContain('GROUP BY mois_obs, group2_inpn, ordre, famille')
    // Garde de parité (AC3) : aucun drop des obs ordre/famille null.
    expect(saisonSql).not.toContain('ordre IS NOT NULL')
    expect(saisonSql).not.toContain('famille IS NOT NULL')
    expect(saisonSql).toContain('classe = $1')
    expect(saisonParams).toEqual(['Aves'])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/structure — payload cube', () => {
  it('émet une ligne par cd_ref avec ascendance + années + saisonnaliteGroupe', async () => {
    mockResolveAndCube()
    const res = await callRoute('classe', '60630')
    const body = await res.json()
    expect(body.especes).toEqual([
      { cd_ref: '100', nom_valide: 'Parus major', nom_vern: 'Mésange charbonnière', group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2010, nb_obs: 5 }, { an_obs: 2011, nb_obs: 8 }] },
      { cd_ref: '200', nom_valide: 'Cyanistes caeruleus', nom_vern: 'Mésange bleue', group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2011, nb_obs: 3 }] },
      { cd_ref: '300', nom_valide: 'Corvus corone', nom_vern: 'Corneille noire', group2_inpn: 'Oiseaux', famille: 'Corvidae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2010, nb_obs: 2 }] },
    ])
    expect(body.saisonnaliteGroupe).toEqual([
      { mois_obs: 4, group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', nb_obs: 10 },
      // S0 : ordre/famille null propagés (non filtrés).
      { mois_obs: 5, group2_inpn: 'Oiseaux', ordre: null, famille: null, nb_obs: 8 },
    ])
  })
})

describe('GET /api/taxons/[rang]/[cd_ref]/structure — fallback gracieux + erreurs', () => {
  it('VM ET live absentes (42P01, instance mdv minimale) → cube vide en 200, jamais 500', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never)
      .mockRejectedValueOnce({ code: '42P01' }) // VM species absente
      .mockRejectedValueOnce({ code: '42P01' }) // observatoire_commune absente aussi
    const res = await callRoute('classe', '60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ especes: [], saisonnaliteGroupe: [] })
  })

  it('colonne d\'ascendance absente (42703) VM+live → cube vide en 200', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ lb_nom: 'Aves' }] } as never)
      .mockRejectedValueOnce({ code: '42703' }) // VM species : colonne absente
      .mockRejectedValueOnce({ code: '42703' }) // live : colonne absente
    const res = await callRoute('classe', '60630')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ especes: [], saisonnaliteGroupe: [] })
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
