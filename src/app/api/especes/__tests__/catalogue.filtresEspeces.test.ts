// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route `/api/especes/catalogue` : story `backlog-filtres-especes-3-catalogue-statuts-annees`.
 *
 *  - AC1 : Liste rouge par portée, calculée par la route depuis `lr_statuts` ; la pilule ne bouge pas.
 *  - AC2 : statuts réglementaires (libellé du filtre territoire + code du type).
 *  - AC3 : première et dernière année, repliées comme `nb_obs`.
 *  - AC5 : le repli live (`42P01`, instances `mdv`) rend les MÊMES colonnes que la lecture VM.
 *  - AC6 : VM d'ancien schéma (`42703`) ⇒ les colonnes manquantes sont NOMMÉES, et les filtres
 *    correspondants masqués (clés absentes), jamais un 500, jamais une valeur vide qui mentirait.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: vi.fn() }))
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn(async () => ['INSEER32']) }))
vi.mock('@/lib/statutsConfigServer', () => ({ getListeLrPreferee: vi.fn(async () => null) }))
vi.mock('@/lib/perimetreRegnes', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/perimetreRegnes')>()
  return { ...reel, getPerimetreRegnes: vi.fn(async () => ({ regnes: [] as string[] })) }
})

import pool from '@/lib/db'
import { GET } from '../catalogue/route'
import { corpsCatalogue, introspectionCatalogue } from '@/test/catalogueReponse'
import { filtresCatalogueDisponibles } from '@/lib/especes/catalogueFiltres'

const mockQuery = vi.mocked(pool.query)
const pgError = (code: string) => Object.assign(new Error(`pg ${code}`), { code })

beforeEach(() => {
  mockQuery.mockReset()
  vi.restoreAllMocks()
})

const LR = [
  { cd_type_statut: 'LRN', regroupement_type: 'Liste rouge', cd_sig: 'TERFXFR', code_statut: 'LC', rq_statut: 'hivernant', cd_doc: 1 },
  { cd_type_statut: 'LRN', regroupement_type: 'Liste rouge', cd_sig: 'TERFXFR', code_statut: 'VU', rq_statut: 'nicheur', cd_doc: 1 },
  { cd_type_statut: 'LRE', regroupement_type: 'Liste rouge', cd_sig: 'EUROPE', code_statut: 'NT', rq_statut: null, cd_doc: 2 },
  { cd_type_statut: 'LRR', regroupement_type: 'Liste rouge', cd_sig: 'INSEER32', code_statut: 'EN', rq_statut: null, cd_doc: 3 },
  { cd_type_statut: 'LRR', regroupement_type: 'Liste rouge', cd_sig: 'INSEER22', code_statut: 'CR', rq_statut: null, cd_doc: 4 },
]
const REGL = [
  { cd_type_statut: 'PN', label_statut: 'Protection nationale' },
  { cd_type_statut: 'DO', label_statut: 'Directive Oiseaux annexe I' },
]

/** Colonnes communes aux trois lectures. */
const commun = (over: Record<string, unknown> = {}) => ({
  cd_ref: 3570,
  nom_valide: 'Aythya ferina',
  nom_vern: 'Fuligule milouin',
  group1_inpn: 'Vertébrés', group2_inpn: 'Oiseaux',
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Anseriformes', famille: 'Anatidae',
  cd_ref_regne: 1, cd_ref_phylum: 2, cd_ref_classe: 3, cd_ref_ordre: 4, cd_ref_famille: 5,
  nb_obs: 900, nb_communes: 40,
  lr_statuts: LR,
  regl_statuts: REGL,
  premiere_annee: 1985, derniere_annee: 2023,
  ...over,
})

/** Ligne VM au schéma de la story (lot comptage compris). */
const vm = (over: Record<string, unknown> = {}) =>
  commun({
    cd_ref_sp: 3570, nb_obs_distinct: 800, nb_obs_sp: 820, nb_communes_sp: 41, est_repr: true,
    premiere_annee_sp: 1980, derniere_annee_sp: 2025,
    ...over,
  })

describe('lecture VM nominale', () => {
  it('le SQL lit `regl_statuts` et les quatre colonnes d’années', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await GET()
    const sql = String(mockQuery.mock.calls[0][0])
    for (const c of ['regl_statuts', 'premiere_annee', 'derniere_annee', 'premiere_annee_sp', 'derniere_annee_sp']) {
      expect(sql, c).toContain(c)
    }
  })

  it('AC1 : Liste rouge par portée, région courante seulement, et la pilule INCHANGÉE', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [vm()] } as never)
    const [e] = await corpsCatalogue(await GET())
    // La pilule : la nationale, la plus grave (INV-007), comme avant la story.
    expect(e.lr_categorie).toBe('VU')
    expect(e.lr_portee).toBe('Nationale')
    expect(e.lr_nb_statuts).toBe(5)
    expect(e.lr_portees).toEqual({
      nationale: 'VU',
      europeenne: 'NT',
      mondiale: null,
      // INSEER22 n'est pas la région du tenant : jamais proposée.
      regionale: [{ cd_sig: 'INSEER32', code: 'EN' }],
    })
  })

  it('AC2 : statuts réglementaires : libellé ET code, triés', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [vm()] } as never)
    const [e] = await corpsCatalogue(await GET())
    expect(e.statuts_regl).toEqual([
      { cd_type_statut: 'DO', label: 'Directive Oiseaux annexe I' },
      { cd_type_statut: 'PN', label: 'Protection nationale' },
    ])
  })

  it('AC3 : catalogue replié : l’empan du groupe, comme `nb_obs`', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [vm()] } as never)
    const [e] = await corpsCatalogue(await GET())
    expect(e.nb_obs).toBe(820)
    expect([e.premiere_annee, e.derniere_annee]).toEqual([1980, 2025])
  })

  it('une espèce sans statut : `null` / `[]`, filtres disponibles (elle sera écartée, pas ignorée)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [vm({ lr_statuts: null, regl_statuts: null })] } as never)
    const body = await corpsCatalogue(await GET())
    expect(body[0].lr_portees).toBeNull()
    expect(body[0].statuts_regl).toEqual([])
    expect(filtresCatalogueDisponibles(body)).toEqual({ lrParPortee: true, reglementaire: true, annees: true })
  })
})

describe('AC6 : VM d’ancien schéma : colonnes nommées, filtres masqués', () => {
  it('VM d’avant la story (`42703`) : relecture sans les colonnes, filtres réglementaire et années masqués', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const anciennes = ['lr_statuts', 'nb_obs_distinct', 'nb_obs_sp', 'nb_communes_sp', 'est_repr']
    const ligne = vm()
    for (const k of ['regl_statuts', 'premiere_annee', 'derniere_annee', 'premiere_annee_sp', 'derniere_annee_sp']) {
      delete (ligne as Record<string, unknown>)[k]
    }
    mockQuery
      .mockRejectedValueOnce(pgError('42703'))
      .mockResolvedValueOnce(introspectionCatalogue(anciennes) as never)
      .mockResolvedValueOnce({ rows: [ligne] } as never)
    const res = await GET()
    expect(res.status).toBe(200)
    const body = await corpsCatalogue(res)
    // La relecture ne demande pas ce que la VM n'a pas.
    const relecture = String(mockQuery.mock.calls[2][0])
    expect(relecture).not.toContain('regl_statuts')
    expect(relecture).not.toContain('premiere_annee')
    // `lr_statuts` est là : la Liste rouge par portée reste servie.
    expect(filtresCatalogueDisponibles(body)).toEqual({ lrParPortee: true, reglementaire: false, annees: false })
    expect('statuts_regl' in body[0]).toBe(false)
    // Les colonnes manquantes sont NOMMÉES.
    const log = err.mock.calls.flat().join(' ')
    for (const c of ['regl_statuts', 'premiere_annee', 'derniere_annee_sp']) expect(log).toContain(c)
  })

  it('un bloc d’années INCOMPLET n’est pas relu (il referait le `42703`)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery
      .mockRejectedValueOnce(pgError('42703'))
      .mockResolvedValueOnce(introspectionCatalogue(['lr_statuts', 'regl_statuts', 'premiere_annee', 'derniere_annee']) as never)
      .mockResolvedValueOnce({ rows: [commun({ premiere_annee: undefined, derniere_annee: undefined })] } as never)
    const body = await corpsCatalogue(await GET())
    const relecture = String(mockQuery.mock.calls[2][0])
    expect(relecture).toContain('regl_statuts')
    expect(relecture).not.toContain('premiere_annee')
    expect(filtresCatalogueDisponibles(body)).toEqual({ lrParPortee: true, reglementaire: true, annees: false })
  })

  it('VM d’avant C2 (ni `lr_statuts`) : AUCUN des trois filtres, jamais un 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery
      .mockRejectedValueOnce(pgError('42703'))
      .mockResolvedValueOnce(introspectionCatalogue() as never)
      .mockResolvedValueOnce({ rows: [{ ...commun(), lr_statuts: undefined, regl_statuts: undefined, premiere_annee: undefined, derniere_annee: undefined }] } as never)
    const res = await GET()
    expect(res.status).toBe(200)
    expect(filtresCatalogueDisponibles(await corpsCatalogue(res))).toEqual({ lrParPortee: false, reglementaire: false, annees: false })
  })
})

describe('AC5 : le repli live `mdv` rend les mêmes colonnes que la lecture VM', () => {
  it('le SQL du repli calcule les années et les statuts réglementaires', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockRejectedValueOnce(pgError('42P01')).mockResolvedValueOnce({ rows: [] } as never)
    await GET()
    const sql = String(mockQuery.mock.calls[1][0])
    expect(sql).toMatch(/MIN\(an_obs\)::int\s+AS premiere_annee/)
    expect(sql).toMatch(/MAX\(an_obs\)::int\s+AS derniere_annee/)
    expect(sql).toContain('AS regl_statuts')
  })

  it('PARITÉ DE FORME : mêmes clés décodées sur les deux chemins (hors `cd_ref_sp`, INV-004)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockResolvedValueOnce({ rows: [vm()] } as never)
    const [parVm] = await corpsCatalogue(await GET())

    mockQuery.mockReset()
    mockQuery.mockRejectedValueOnce(pgError('42P01')).mockResolvedValueOnce({ rows: [commun()] } as never)
    const [parLive] = await corpsCatalogue(await GET())

    const cles = (o: object) => Object.keys(o).filter((k) => k !== 'cd_ref_sp').sort()
    expect(cles(parLive)).toEqual(cles(parVm))
    // INV-004 : le repli live ne porte pas `cd_ref_sp`, la clé reste ABSENTE.
    expect('cd_ref_sp' in parLive).toBe(false)
    // Mêmes valeurs de statuts : le calcul est le même, seul le SQL diffère.
    expect(parLive.lr_portees).toEqual(parVm.lr_portees)
    expect(parLive.statuts_regl).toEqual(parVm.statuts_regl)
    // Non replié : l'empan de la ligne.
    expect([parLive.premiere_annee, parLive.derniere_annee]).toEqual([1985, 2023])
  })
})
