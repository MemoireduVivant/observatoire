// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-7-surcouche-observations` : `POST /api/especes/surcouche`.
 *
 * AC1 (validation, whitelist, paramètres positionnels, `vm()`, périmètre de règnes, réponse
 * compacte), AC2 (forme du compte : distinct sans lieu, somme de zone avec, mention multi-lieux),
 * AC8 côté serveur (503 nommé, jamais 500 ni repli menteur).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

const perimetre = vi.hoisted(() => ({ regnes: [] as string[] }))
vi.mock('@/lib/perimetreRegnes', () => ({
  getPerimetreRegnes: async () => perimetre,
}))

const query = vi.hoisted(() => vi.fn())
vi.mock('@/lib/db', () => ({
  default: { query: vi.fn() },
  queryWithTimeout: query,
  OPTIN_REFETCH_STATEMENT_TIMEOUT_MS: 5000,
  motifCoupure: (e: { code?: string } | null) => (e?.code === '57014' ? 'serveur' : null),
}))

import { POST } from '../surcouche/route'

function requete(corps: unknown): Request {
  return new Request('http://localhost/api/especes/surcouche', {
    method: 'POST',
    body: typeof corps === 'string' ? corps : JSON.stringify(corps),
  })
}

const sqlAppele = (): string => query.mock.calls[0][0] as string
const paramsAppeles = (): unknown[] => query.mock.calls[0][1] as unknown[]

beforeEach(() => {
  query.mockReset()
  perimetre.regnes = []
})

describe('validation (AC1, AC3)', () => {
  it.each([
    ['un corps vide', {}],
    ['un type_lieu hors whitelist', { type_lieu: 'region', lieux: ['32'] }],
    ['un mois 13', { mois: [13] }],
    ['un JSON illisible', '{mois:'],
  ])('400 sur %s, sans requête SQL', async (_cas, corps) => {
    const res = await POST(requete(corps))
    expect(res.status).toBe(400)
    expect(query).not.toHaveBeenCalled()
  })

  it('413 sur un corps démesuré', async () => {
    const res = await POST(requete(JSON.stringify({ mois: [5], bourrage: 'x'.repeat(10_000) })))
    expect(res.status).toBe(413)
    expect(query).not.toHaveBeenCalled()
  })

  it('force-dynamic et réponse privée', async () => {
    const mod = await import('../surcouche/route')
    expect(mod.dynamic).toBe('force-dynamic')
    query.mockResolvedValueOnce({ rows: [] })
    const res = await POST(requete({ mois: [5] }))
    expect(res.headers.get('Cache-Control')).toContain('no-store')
  })
})

describe('sans lieu : observations distinctes (AC2)', () => {
  it('lit la VM temporelle jointe au catalogue, jamais observatoire_commune', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    await POST(requete({ annee_min: 2015, annee_max: 2020, mois: [5, 4] }))
    const sql = sqlAppele()
    expect(sql).toContain('web.observatoire_espece_temporel')
    expect(sql).toContain('JOIN web.observatoire_especes_catalogue c')
    expect(sql).toContain('SUM(t.nb_obs_distinct)')
    expect(sql).not.toContain('observatoire_commune')
    expect(sql).not.toContain('gn_synthese')
    expect(sql).not.toContain('2015')
    expect(paramsAppeles()).toEqual([2015, 2020, [4, 5]])
  })

  it('rend la réponse compacte, nb_communes null (aucun chemin rapide sans lieu)', async () => {
    query.mockResolvedValueOnce({
      rows: [
        { cd_ref: 10, cd_ref_sp: 10, nb_obs_distinct: '120' },
        { cd_ref: 20, cd_ref_sp: null, nb_obs_distinct: '4' },
      ],
    })
    const res = await POST(requete({ mois: [5] }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      lignes: [[10, 10, 120, null], [20, null, 4, null]],
      groupes: [],
      somme_lieux: false,
    })
  })

  it('périmètre de règnes appliqué sur le catalogue, en paramètre positionnel', async () => {
    perimetre.regnes = ['Animalia']
    query.mockResolvedValueOnce({ rows: [] })
    await POST(requete({ annee_min: 2010 }))
    expect(sqlAppele()).toContain('c.regne = ANY($2::text[])')
    expect(paramsAppeles()).toEqual([2010, ['Animalia']])
  })
})

describe('avec lieu(x) : somme de la VM de zone (AC1, AC2)', () => {
  it('VM du type par la whitelist, codes en tableau positionnel', async () => {
    query.mockResolvedValueOnce({ rows: [{ cd_ref: 10, cd_ref_sp: 10, nb_obs_zone: '7' }] })
    const res = await POST(requete({ type_lieu: 'znieff', lieux: ['220013'], mois: [5] }))
    const sql = sqlAppele()
    expect(sql).toContain('FROM web.observatoire_znieff z')
    expect(sql).toContain('z.code_zone = ANY($1::text[])')
    expect(sql).toContain('SUM(z.nb_obs)')
    expect(sql).not.toContain('220013')
    expect(paramsAppeles()).toEqual([['220013'], [5]])
    // Un seul lieu : somme exacte, pas de mention ; pas de commune hors lieu communal.
    expect(await res.json()).toEqual({ lignes: [[10, 10, 7, null]], groupes: [], somme_lieux: false })
  })

  it('pnr : typeVal en paramètre positionnel, jamais interpolé', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    await POST(requete({ type_lieu: 'pnr', lieux: ['FR8000001'] }))
    const sql = sqlAppele()
    expect(sql).toContain('FROM web.observatoire_protection z')
    expect(sql).toContain('z.type_zone = $2')
    expect(sql).not.toContain("'PNR'")
    expect(paramsAppeles()).toEqual([['FR8000001'], 'PNR'])
  })

  it('plusieurs lieux : somme_lieux vrai (mention à l’écran)', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    const res = await POST(requete({ type_lieu: 'epci', lieux: ['200071876', '200070761'] }))
    expect((await res.json()).somme_lieux).toBe(true)
  })

  it('lieu communal : communes distinctes par cd_ref ET par groupe (GROUPING SETS)', async () => {
    query.mockResolvedValueOnce({
      rows: [
        { cd_ref: 10, cd_ref_sp: 10, nb_obs_zone: '5', nb_communes: 3, par_groupe: 0 },
        { cd_ref: 11, cd_ref_sp: 10, nb_obs_zone: '2', nb_communes: 2, par_groupe: 0 },
        { cd_ref: null, cd_ref_sp: 10, nb_obs_zone: '7', nb_communes: 4, par_groupe: 1 },
        // Groupe des non-espèces : n'existe pas comme groupe, écarté.
        { cd_ref: null, cd_ref_sp: null, nb_obs_zone: '9', nb_communes: 4, par_groupe: 1 },
      ],
    })
    const res = await POST(requete({ type_lieu: 'com', lieux: ['80021', '80022'] }))
    expect(sqlAppele()).toContain('COUNT(DISTINCT z.insee)')
    expect(sqlAppele()).toContain('GROUPING SETS')
    expect(await res.json()).toEqual({
      lignes: [[10, 10, 5, 3], [11, 10, 2, 2]],
      groupes: [[10, 4]],
      somme_lieux: true,
    })
  })

  it('périmètre de règnes appliqué sur la VM de zone', async () => {
    perimetre.regnes = ['Animalia', 'Plantae']
    query.mockResolvedValueOnce({ rows: [] })
    await POST(requete({ type_lieu: 'com', lieux: ['80021'], annee_min: 2000 }))
    expect(sqlAppele()).toContain('z.regne = ANY($3::text[])')
    expect(paramsAppeles()).toEqual([['80021'], 2000, ['Animalia', 'Plantae']])
  })
})

describe('échecs (AC8 côté serveur)', () => {
  it('VM absente (42P01) : 503 indisponible, jamais 500', async () => {
    query.mockRejectedValueOnce(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await POST(requete({ mois: [5] }))
    spy.mockRestore()
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ erreur: 'indisponible' })
  })

  it('délai dépassé (57014) : 503 delai', async () => {
    query.mockRejectedValueOnce(Object.assign(new Error('canceling statement'), { code: '57014' }))
    const res = await POST(requete({ mois: [5] }))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ erreur: 'delai' })
  })

  it('erreur inattendue : 500', async () => {
    query.mockRejectedValueOnce(new Error('boom'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await POST(requete({ mois: [5] }))
    spy.mockRestore()
    expect(res.status).toBe(500)
  })
})
