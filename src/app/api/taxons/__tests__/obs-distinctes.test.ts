// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route `/api/taxons/[rang]/[cd_ref]/obs-distinctes` — story
 * `backlog-comptage-obs-distinctes-3-fiches-filtrees` (T4, AC18 à AC20).
 *
 * Ordre des `pool.query` (cas nominal) : [0] garde (total distinct du taxon), [1] taxons du
 * catalogue, [2] lignes distinctes. `getTaxonLbNom`, le seuil tenant et le périmètre de règnes sont
 * mockés : ils lisent la base par `pool.query` et décaleraient la séquence ordonnée des mocks.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/especeServerData', () => ({ getTaxonLbNom: vi.fn() }))
vi.mock('@/lib/adminConfig', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfig')>()),
  getDonneesVolumineusesThreshold: async () => 60_000,
}))
const filtreRegne = vi.fn(() => ({ clause: '', params: [] as unknown[] }))
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: async () => ({ regnes: [] }),
  sqlFiltreRegne: (...a: unknown[]) => filtreRegne(...(a as [])),
}))

import pool from '@/lib/db'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { GET } from '../[rang]/[cd_ref]/obs-distinctes/route'
import { hydraterObsDistinctes } from '@/lib/fiches/obsDistinctesPayload'

const mockQuery = vi.mocked(pool.query)
const mockLbNom = vi.mocked(getTaxonLbNom)

beforeEach(() => {
  mockQuery.mockReset()
  mockLbNom.mockReset()
  mockLbNom.mockResolvedValue('Paridae')
  filtreRegne.mockClear()
})

const call = (rang = 'famille', cdRef = '186220', headers: Record<string, string> = {}) =>
  GET(new Request(`http://localhost/api/taxons/${rang}/${cdRef}/obs-distinctes/`, { headers }), {
    params: Promise.resolve({ rang, cd_ref: cdRef }),
  })

const TAXONS = [
  { cd_ref: '100', cd_ref_sp: '100', nom_valide: 'Aaa bbb', nom_vern: 'A', group1_inpn: 'Chordés', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia' },
  { cd_ref: '101', cd_ref_sp: null, nom_valide: 'Aaa', nom_vern: null, group1_inpn: 'Chordés', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Paridae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia' },
]
const LIGNES = [
  { cd_ref: '100', an_obs: 2020, mois_obs: 5, nb_obs: '7' },
  { cd_ref: '101', an_obs: 2021, mois_obs: 6, nb_obs: '2' },
]

function nominal() {
  mockQuery
    .mockResolvedValueOnce({ rows: [{ total: '9' }] } as never)
    .mockResolvedValueOnce({ rows: TAXONS } as never)
    .mockResolvedValueOnce({ rows: LIGNES } as never)
}

describe('obs-distinctes — nominal', () => {
  it('sert taxons + lignes compactes ; l’hydratation rend le contrat ObservationFiltrableRow', async () => {
    nominal()
    const res = await call()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.lignes).toEqual([['100', 2020, 5, 7], ['101', 2021, 6, 2]])
    const rows = hydraterObsDistinctes(body)!
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ type_territoire: '', code_zone: '', cd_ref: '100', cd_ref_sp: '100', group2_inpn: 'Oiseaux', nb_obs: 7 })
    // INV-004 — `cd_ref_sp` NULL (« pas une espèce ») relayé verbatim, jamais remplacé par cd_ref.
    expect(rows[1].cd_ref_sp).toBeNull()
  })

  it('SQL : garde sur la VM de rang, taxons sur le catalogue par la colonne de rang, lignes sur la VM par cd_ref', async () => {
    nominal()
    await call()
    const [garde, taxons, lignes] = mockQuery.mock.calls.map((c) => String(c[0]))
    expect(garde).toMatch(/observatoire_taxon_temporel_distinct\b/)
    expect(mockQuery.mock.calls[0][1]).toEqual(['famille', 'Paridae'])
    expect(taxons).toMatch(/observatoire_especes_catalogue/)
    expect(taxons).toMatch(/WHERE c\.famille = \$1/)
    expect(lignes).toMatch(/observatoire_espece_temporel\b/)
    expect(lignes).toMatch(/cd_ref = ANY\(\$1::int\[\]\)/)
    expect(mockQuery.mock.calls[2][1]).toEqual([[100, 101]])
    // INV-003 : le schéma vient de `vm()` (résolu `web.` ici) — gardé statiquement par
    // `dbSchema.noHardcodedSchema.test.ts`, qui scanne aussi cette route.
  })

  it('règle 14 — le périmètre de règnes du tenant est appliqué sur le catalogue (alias c, $2)', async () => {
    nominal()
    filtreRegne.mockReturnValueOnce({ clause: ' AND c.regne = ANY($2::text[])', params: [['Animalia']] })
    await call()
    expect(filtreRegne).toHaveBeenCalledWith('c', 2, { regnes: [] })
    expect(String(mockQuery.mock.calls[1][0])).toContain(' AND c.regne = ANY($2::text[])')
    expect(mockQuery.mock.calls[1][1]).toEqual(['Paridae', ['Animalia']])
  })

  it('cache : famille observations-filtrables (s-maxage) + ETag, 304 sur If-None-Match', async () => {
    nominal()
    const res = await call()
    const etag = res.headers.get('etag')!
    expect(res.headers.get('cache-control')).toMatch(/s-maxage/)
    nominal()
    const res304 = await call('famille', '186220', { 'if-none-match': etag })
    expect(res304.status).toBe(304)
  })
})

describe('obs-distinctes — indisponible, jamais 0 ni 500 (AC15)', () => {
  it('F1 — VM absente (42P01) ⇒ 200 indisponible + console.error qui nomme l’objet', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    const res = await call()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.indisponible).toBe(true)
    expect(hydraterObsDistinctes(body)).toBeNull()
    expect(String(err.mock.calls[0][0])).toMatch(/42P01/)
    err.mockRestore()
  })

  it('F2 — colonne absente (42703) ⇒ indisponible', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: '9' }] } as never)
      .mockRejectedValueOnce(Object.assign(new Error('column does not exist'), { code: '42703' }))
    const body = await (await call()).json()
    expect(body).toMatchObject({ indisponible: true })
    err.mockRestore()
  })

  it('F3 — VM vide pour ce taxon (garde NULL) ⇒ indisponible, pas de lignes vides', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockResolvedValueOnce({ rows: [{ total: null }] } as never)
    const body = await (await call()).json()
    expect(body).toMatchObject({ indisponible: true })
    expect(mockQuery).toHaveBeenCalledTimes(1)
    err.mockRestore()
  })

  it('F4 — catalogue présent mais aucune ligne ⇒ indisponible (jamais une matière vide servie comme mesure)', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: '9' }] } as never)
      .mockResolvedValueOnce({ rows: TAXONS } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
    const body = await (await call()).json()
    expect(body).toMatchObject({ indisponible: true })
    err.mockRestore()
  })

  it('volume ≥ seuil ⇒ indisponible, aucune matérialisation', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ total: '60000' }] } as never)
    const body = await (await call()).json()
    expect(body).toEqual({ indisponible: true, raison: 'volume' })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('erreur SQL inattendue ⇒ 500 générique (pas un repli silencieux)', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('boom'), { code: '57014' }))
    expect((await call()).status).toBe(500)
    err.mockRestore()
  })
})

describe('obs-distinctes — validation', () => {
  it('400 sur rang invalide et sur cd_ref invalide, sans DB', async () => {
    expect((await call('genre', '1')).status).toBe(400)
    expect((await call('famille', 'abc')).status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('taxon introuvable ⇒ indisponible', async () => {
    mockLbNom.mockResolvedValueOnce(null)
    const body = await (await call()).json()
    expect(body).toMatchObject({ indisponible: true })
  })
})
