// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route `/api/especes/catalogue` — story `backlog-comptage-especes-1-lot-comptage`.
 *
 * Ce que ces tests tiennent, et pourquoi chacun est un test à part :
 *
 *  - **le repliement** (D2) : la route ne sert que les lignes `est_repr`, avec la mesure
 *    repliée du groupe. Une ligne non-espèce est son propre représentant (T-c).
 *  - **F1 / AC20** : une VM d'ANCIEN SCHÉMA (`42703`) n'est PAS une VM absente. La route
 *    introspecte la VM, NOMME la colonne manquante dans un `console.error`, puis relit la VM
 *    avec ce qu'elle porte. Avant ce lot, le premier message disait « colonne `lr_statuts`
 *    absente » quelle que soit la colonne en cause : un premier diagnostic faux, et refermé.
 *  - **F2 / NR-7** : colonne ABSENTE ⇒ repli sur le comptage historique ; colonne NULL ⇒ repli
 *    sur la valeur de zone de la ligne. ⛔ Jamais 0, jamais une liste vide. Deux tests, parce
 *    qu'un seul « la VM manque » couvre F1 et laisse F2 entier.
 *  - **F3** : `est_repr` faux partout (ou sur un groupe entier) ⇒ la route REFUSE de servir un
 *    catalogue amputé et retombe non filtrée, en le disant.
 *  - **T-a** : le chemin live (`42P01`) garde l'ancien comptage ET LE DIT.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: vi.fn() }))
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn(async () => []) }))
vi.mock('@/lib/statutsConfigServer', () => ({ getListeLrPreferee: vi.fn(async () => null) }))
vi.mock('@/lib/perimetreRegnes', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/perimetreRegnes')>()
  return { ...reel, getPerimetreRegnes: vi.fn(async () => ({ regnes: [] as string[] })) }
})

import pool from '@/lib/db'
import { GET } from '../catalogue/route'
import { corpsCatalogue } from '@/test/catalogueReponse'

const mockQuery = vi.mocked(pool.query)
const pgError = (code: string) => Object.assign(new Error(`pg ${code}`), { code })

beforeEach(() => {
  mockQuery.mockReset()
  vi.restoreAllMocks()
})

/** Ligne historique (colonnes d'avant le lot). */
const base = (over: Record<string, unknown> = {}) => ({
  cd_ref: 971791,
  cd_ref_sp: 971791,
  nom_valide: 'Gomphocerippus brunneus',
  nom_vern: 'Criquet duettiste',
  group1_inpn: 'Arthropodes',
  group2_inpn: 'Insectes',
  regne: 'Animalia',
  phylum: 'Arthropoda',
  classe: 'Insecta',
  ordre: 'Orthoptera',
  famille: 'Acrididae',
  cd_ref_regne: 1, cd_ref_phylum: 2, cd_ref_classe: 3, cd_ref_ordre: 4, cd_ref_famille: 5,
  nb_obs: 1179,
  nb_communes: 523,
  lr_statuts: null,
  ...over,
})

/**
 * Le cas de référence de la story, au nouveau schéma : l'espèce, sa sous-espèce, et un genre.
 * L'espèce représente le groupe, la sous-espèce ne le représente pas, le genre se représente.
 */
const lot = () => [
  base({ nb_obs_distinct: 1085, nb_obs_sp: 2415, nb_communes_sp: 947, est_repr: true }),
  base({
    cd_ref: 971792, nom_valide: 'Gomphocerippus brunneus brunneus', nb_obs: 1567, nb_communes: 522,
    nb_obs_distinct: 1330, nb_obs_sp: 2415, nb_communes_sp: 947, est_repr: false,
  }),
  base({
    cd_ref: 194000, cd_ref_sp: null, nom_valide: 'Bombus', nb_obs: 60, nb_communes: 20,
    nb_obs_distinct: 50, nb_obs_sp: 50, nb_communes_sp: 20, est_repr: true,
  }),
]

describe('D2 — la route sert une ligne par espèce, avec la mesure repliée', () => {
  it('seules les lignes `est_repr` sont servies ; la sous-espèce disparaît de la liste', async () => {
    mockQuery.mockResolvedValueOnce({ rows: lot() } as never)
    const body = await corpsCatalogue(await GET())
    expect(body.map((e) => e.cd_ref)).toEqual([971791, 194000])
  })

  it('la card de l’espèce porte le total REPLIÉ du groupe, observations et communes', async () => {
    mockQuery.mockResolvedValueOnce({ rows: lot() } as never)
    const [espece] = await corpsCatalogue(await GET())
    expect(espece.nb_obs).toBe(2415)
    // ⛔ Ni la somme (523 + 522 = 1 045) ni le maximum (523) : l'union, calculée au build.
    expect(espece.nb_communes).toBe(947)
  })

  it('T-c — une non-espèce est son propre représentant : elle reste dans le feed (volume)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: lot() } as never)
    const body = await corpsCatalogue(await GET())
    const genre = body.find((e) => e.cd_ref === 194000)
    expect(genre?.cd_ref_sp).toBeNull()
    expect(genre?.nb_obs).toBe(50)
  })

  it('la somme servie = la somme des observations distinctes, rien de perdu, rien de doublé', async () => {
    mockQuery.mockResolvedValueOnce({ rows: lot() } as never)
    const body = await corpsCatalogue(await GET())
    expect(body.reduce((s, e) => s + e.nb_obs, 0)).toBe(1085 + 1330 + 50)
  })

  it('le SQL nominal lit les colonnes du lot par leur NOM, sans alias `AS nb_obs`', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await GET()
    const sql = String(mockQuery.mock.calls[0][0])
    for (const c of ['nb_obs_distinct', 'nb_obs_sp', 'nb_communes_sp', 'est_repr']) expect(sql).toContain(c)
    expect(sql).not.toMatch(/AS\s+nb_obs\b/)
    // Le filtre est fait en TypeScript (F3), jamais par `WHERE est_repr` : un `WHERE` rendrait
    // un tableau vide sans que la route puisse le distinguer d'une VM légitimement vide.
    expect(sql).not.toMatch(/WHERE\s+est_repr/)
  })
})

describe('F3 — la route refuse de servir un catalogue amputé', () => {
  it('`est_repr` faux partout ⇒ catalogue NON filtré, et un console.error le dit', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockResolvedValueOnce({ rows: lot().map((r) => ({ ...r, est_repr: false })) } as never)
    const body = await corpsCatalogue(await GET())
    expect(body).toHaveLength(3)
    expect(err.mock.calls.flat().join(' ')).toMatch(/est_repr/)
  })

  it('un GROUPE sans représentant ⇒ non filtré : une espèce ne disparaît jamais en silence', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const rows = lot()
    rows[0].est_repr = false // ni l'espèce ni la sous-espèce ne représentent le groupe
    mockQuery.mockResolvedValueOnce({ rows } as never)
    const body = await corpsCatalogue(await GET())
    expect(body.map((e) => e.cd_ref).sort()).toEqual([194000, 971791, 971792])
    // Non replié ⇒ chaque ligne porte SA mesure distincte, jamais le total du groupe (doublon).
    expect(body.find((e) => e.cd_ref === 971791)?.nb_obs).toBe(1085)
    expect(err).toHaveBeenCalled()
  })

  it('T-c — une non-espèce marquée `est_repr = false` reste servie, et c’est journalisé', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const rows = lot()
    rows[2].est_repr = false
    mockQuery.mockResolvedValueOnce({ rows } as never)
    const body = await corpsCatalogue(await GET())
    expect(body.some((e) => e.cd_ref === 194000)).toBe(true)
    expect(err.mock.calls.flat().join(' ')).toMatch(/non-esp/)
  })
})

describe('F2 / NR-7 — colonne NULL : repli, jamais 0', () => {
  it('`nb_obs_sp` NULL (VM en retard) ⇒ la valeur de zone de la ligne, jamais 0', async () => {
    const rows = lot()
    rows[0].nb_obs_sp = null
    rows[0].nb_communes_sp = null
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockResolvedValueOnce({ rows } as never)
    const [espece] = await corpsCatalogue(await GET())
    expect(espece.nb_obs).toBe(1179)
    expect(espece.nb_communes).toBe(523)
    expect(espece.nb_obs).not.toBe(0)
  })
})

describe('F1 / AC20 — `42703` : VM d’ANCIEN SCHÉMA, pas VM absente', () => {
  const introspection = (colonnes: string[]) => ({ rows: colonnes.map((attname) => ({ attname })) })
  const ANCIENNES = [
    'cd_ref', 'cd_ref_sp', 'nom_valide', 'nom_complet', 'nom_vern', 'group1_inpn', 'group2_inpn',
    'regne', 'phylum', 'classe', 'ordre', 'famille',
    'cd_ref_regne', 'cd_ref_phylum', 'cd_ref_classe', 'cd_ref_ordre', 'cd_ref_famille',
    'nb_obs', 'nb_communes', 'lr_statuts',
  ]

  it('NOMME les colonnes manquantes, puis relit la VM avec ce qu’elle porte (repli historique)', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ancienne = { ...base(), cd_ref: 971792, nb_obs: 1567 }
    mockQuery
      .mockRejectedValueOnce(pgError('42703'))
      .mockResolvedValueOnce(introspection(ANCIENNES) as never)
      .mockResolvedValueOnce({ rows: [base(), ancienne] } as never)
    const res = await GET()
    expect(res.status).toBe(200)
    const body = await corpsCatalogue(res)
    // Ancien comptage : pas de repli, chaque ligne sa valeur de zone. Jamais vide, jamais 0.
    expect(body.map((e) => e.nb_obs)).toEqual([1179, 1567])
    const messages = err.mock.calls.flat().join(' ')
    expect(messages).toContain('nb_obs_distinct')
    expect(messages).toContain('est_repr')
    // ⛔ Le diagnostic faux d'avant le lot ne doit plus être le premier message.
    expect(String(err.mock.calls[0][0])).not.toMatch(/badge LR désactivé/)
    // La relecture ne sélectionne que des colonnes PRÉSENTES, et ne bascule pas sur le live.
    const relecture = String(mockQuery.mock.calls[2][0])
    expect(relecture).not.toContain('nb_obs_sp')
    expect(relecture).toContain('lr_statuts')
    expect(relecture).not.toContain('GROUP BY')
  })

  it('VM sans `lr_statuts` NI les colonnes du lot : les deux sont nommées, pilule absente', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery
      .mockRejectedValueOnce(pgError('42703'))
      .mockResolvedValueOnce(introspection(ANCIENNES.filter((c) => c !== 'lr_statuts')) as never)
      .mockResolvedValueOnce({ rows: [base({ lr_statuts: undefined })] } as never)
    const body = await corpsCatalogue(await GET())
    expect(body[0].lr_categorie).toBeNull()
    const messages = err.mock.calls.flat().join(' ')
    expect(messages).toContain('lr_statuts')
    expect(messages).toContain('nb_obs_sp')
    expect(String(mockQuery.mock.calls[2][0])).not.toContain('lr_statuts')
  })

  it('la relecture échoue à son tour ⇒ live, jamais un 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery
      .mockRejectedValueOnce(pgError('42703'))
      .mockResolvedValueOnce(introspection(ANCIENNES) as never)
      .mockRejectedValueOnce(pgError('42P01'))
      .mockResolvedValueOnce({ rows: [base()] } as never)
    const res = await GET()
    expect(res.status).toBe(200)
    expect(String(mockQuery.mock.calls[3][0])).toContain('GROUP BY')
  })
})

describe('T-a — le chemin live garde l’ancien comptage ET LE DIT', () => {
  it('`42P01` ⇒ live GROUP BY, et le message nomme le comptage servi', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockRejectedValueOnce(pgError('42P01')).mockResolvedValueOnce({ rows: [base()] } as never)
    const body = await corpsCatalogue(await GET())
    expect(body[0].nb_obs).toBe(1179)
    expect(err.mock.calls.flat().join(' ')).toMatch(/D-CATALOGUE-FALLBACK/)
  })
})
