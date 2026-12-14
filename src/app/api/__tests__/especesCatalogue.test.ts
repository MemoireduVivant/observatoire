// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests d'intégration — route /api/especes/catalogue (Story 10-5).
 *
 * Stratégie : mock de `pool.query` + `unstable_cache` (passthrough), appel direct
 * du handler GET. Vérifie : `vm()` utilisé, AUCUN filtrage serveur (pas de WHERE
 * issu d'un param sur le chemin nominal), payload = tableau direct, `nb_communes`
 * présent, et le **fallback C2** (VM absente 42P01 → live GROUP BY, jamais `[]`).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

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
// unstable_cache stubé en passthrough (cf. choropleth-ui.test.ts).
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
}))
// Région de référence mockée (story prep-postepic10-7) → pas de pool.query admin,
// `mock.calls[0]` reste la requête catalogue (assertions « aucun filtrage »).
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn(async () => []) }))
vi.mock('@/lib/statutsConfigServer', () => ({
  // Story `backlog-statuts-s6` — la route lit la Liste rouge préférée du tenant. Mocké au même
  // titre que `regionRef` : sans ça, sa lecture d'`admin_config` consommerait un
  // `mockResolvedValueOnce` de la file et décalerait toutes les requêtes suivantes.
  getListeLrPreferee: vi.fn(async () => null),
}))

import pool from '@/lib/db'
import { GET } from '../especes/catalogue/route'
// B4 — la route sert la forme compacte : les tests lisent par le décodeur réel.
import { corpsCatalogue, introspectionCatalogue } from '@/test/catalogueReponse'
import { CATALOGUE_FORME_VERSION, decoderCatalogue, decoderLibellesPorteesLr } from '@/lib/especes/catalogueCompact'
import { getRegionRefCdSig } from '@/lib/regionRef'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

// Ligne VM (entiers natifs) — cohérente avec observatoire_especes_catalogue.
const catalogueRow = {
  cd_ref: 60630,
  nom_valide: 'Lutra lutra',
  nom_complet: 'Lutra lutra (Linnaeus, 1758)',
  nom_vern: "Loutre d'Europe",
  group1_inpn: 'Vertébrés',
  group2_inpn: 'Mammifères',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Carnivora',
  famille: 'Mustelidae',
  cd_ref_regne: 183,
  cd_ref_phylum: 184,
  cd_ref_classe: 185,
  cd_ref_ordre: 186,
  cd_ref_famille: 187,
  nb_obs: 1234,
  nb_communes: 42,
}

describe('GET /api/especes/catalogue — chemin nominal (VM)', () => {
  it('lit la VM via vm() (le SQL contient observatoire_especes_catalogue)', async () => {
    mockQuery.mockResolvedValue({ rows: [catalogueRow] })
    await GET()
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain('observatoire_especes_catalogue')
  })

  it('n\'applique AUCUN filtrage serveur (pas de WHERE sur le chemin nominal)', async () => {
    mockQuery.mockResolvedValue({ rows: [catalogueRow] })
    await GET()
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).not.toMatch(/WHERE/i)
    // Aucun paramètre positionnel (catalogue global complet).
    expect(mockQuery.mock.calls[0][1]).toBeUndefined()
  })

  /**
   * ⚠️ **Le contrat de FIL a changé en B4** (D1) : la route ne sert plus un tableau d'objets
   * plats mais `{ v, sp, l, e }`. Ce test assertait « tableau JSON direct » ; le laisser lire
   * le corps *décodé* l'aurait laissé vert **sans plus rien prouver du fil** — c'est-à-dire
   * exactement le mode d'échec muet que R4 de la story nomme. Il assertait le fil, il
   * continue d'asserter le fil.
   */
  it('sert la forme COMPACTE de D1 sur le fil (`v`/`sp`/`l`/`e`), pas un wrapper {data}', async () => {
    mockQuery.mockResolvedValue({ rows: [catalogueRow] })
    const res = await GET()
    expect(res.status).toBe(200)
    const brut = await res.json()
    expect(Array.isArray(brut)).toBe(false)
    expect(brut).not.toHaveProperty('data')
    expect(brut.v).toBe(CATALOGUE_FORME_VERSION)
    expect(Array.isArray(brut.l)).toBe(true)
    expect(Array.isArray(brut.e)).toBe(true)
    // …et le décodeur en retire bien le `EspeceCatalogue[]` que les consommateurs attendent.
    expect(decoderCatalogue(brut)).toHaveLength(1)
  })

  it('mappe les colonnes (cd_ref number, nb_communes présent, cd_ref supra)', async () => {
    mockQuery.mockResolvedValue({ rows: [catalogueRow] })
    const res = await GET()
    const body = await corpsCatalogue(res)
    expect(body[0].cd_ref).toBe(60630)
    expect(typeof body[0].cd_ref).toBe('number')
    expect(body[0].nb_communes).toBe(42)
    expect(body[0].nb_obs).toBe(1234)
    expect(body[0].cd_ref_famille).toBe(187)
  })

  it('préserve cd_ref supra null (card sans bouton, UX §7)', async () => {
    mockQuery.mockResolvedValue({ rows: [{ ...catalogueRow, cd_ref_famille: null }] })
    const res = await GET()
    const body = await corpsCatalogue(res)
    expect(body[0].cd_ref_famille).toBeNull()
  })

  it('coerce les entiers reçus en string (driver pg) en number', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ ...catalogueRow, cd_ref: '60630', nb_obs: '1234', nb_communes: '42' }],
    })
    const res = await GET()
    const body = await corpsCatalogue(res)
    expect(body[0].cd_ref).toBe(60630)
    expect(body[0].nb_obs).toBe(1234)
    expect(body[0].nb_communes).toBe(42)
  })

  it('retourne un tableau vide si la VM existe mais est vide (état légitime)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    const res = await GET()
    const body = await corpsCatalogue(res)
    expect(body).toEqual([])
  })
})

describe('GET /api/especes/catalogue — fallback C2 (VM absente, `[]` interdit)', () => {
  it('42P01 → bascule sur le live GROUP BY sur observatoire_commune (jamais [])', async () => {
    const pgErr = Object.assign(new Error('relation does not exist'), { code: '42P01' })
    mockQuery
      .mockRejectedValueOnce(pgErr)                 // VM absente
      .mockResolvedValueOnce({ rows: [catalogueRow] }) // live GROUP BY

    const res = await GET()
    expect(res.status).toBe(200)
    const body = await corpsCatalogue(res)
    expect(body).toHaveLength(1)
    expect(body).not.toEqual([])

    // 2ᵉ requête = live GROUP BY sur la VM grain fin.
    const fallbackSql = mockQuery.mock.calls[1][0] as string
    expect(fallbackSql).toContain('observatoire_commune')
    expect(fallbackSql).toMatch(/GROUP BY/i)
    expect(fallbackSql).toContain('nb_communes')
  })

  // Lot comptage (AC20) : `42703` n'est plus traité comme une VM absente. La route introspecte la
  // VM, nomme les colonnes manquantes, puis RELIT la VM ; le live n'arrive que si la relecture
  // échoue à son tour (colonnes de base absentes, VM en course de DROP).
  it('42703 (VM d’ancien schéma) → introspection puis relecture de la VM, 200', async () => {
    const pgErr = Object.assign(new Error('column does not exist'), { code: '42703' })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery
      .mockRejectedValueOnce(pgErr)
      .mockResolvedValueOnce(introspectionCatalogue() as never)
      .mockResolvedValueOnce({ rows: [catalogueRow] })
    const res = await GET()
    expect(res.status).toBe(200)
    expect(mockQuery).toHaveBeenCalledTimes(3)
    expect(String(mockQuery.mock.calls[2][0])).not.toContain('GROUP BY')
  })

  it('42703 et colonnes de BASE absentes → fallback live, jamais un 500', async () => {
    const pgErr = Object.assign(new Error('column does not exist'), { code: '42703' })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery
      .mockRejectedValueOnce(pgErr)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [catalogueRow] })
    const res = await GET()
    expect(res.status).toBe(200)
    expect(mockQuery).toHaveBeenCalledTimes(3)
    expect(String(mockQuery.mock.calls[2][0])).toContain('GROUP BY')
  })

  /**
   * ⚠️ INV-004 — le mode d'échec SYMÉTRIQUE, et il est muet.
   *
   * Le live GROUP BY ne sélectionne pas `cd_ref_sp` (l'y mettre casserait le dernier filet
   * sur un tenant qui n'a pas la colonne). Si la route coerçait cette ABSENCE en `null`, le
   * client — pour qui `null` veut dire « pas une espèce » depuis
   * backlog-comptage-especes-rangs-supra — déclarerait CHAQUE ligne non comptable :
   * catalogue à 0 espèce, arbre du vivant vide, page par ailleurs normale. Exactement le
   * tenant que le fallback existe pour servir (Couesnon/AuRA).
   */
  it('la colonne ABSENTE reste absente du payload — jamais coercée en `null` (0 espèce)', async () => {
    const pgErr = Object.assign(new Error('relation does not exist'), { code: '42P01' })
    mockQuery
      .mockRejectedValueOnce(pgErr)
      .mockResolvedValueOnce({ rows: [catalogueRow] }) // fixture SANS cd_ref_sp, comme le live

    const body = await corpsCatalogue(await GET())
    expect('cd_ref_sp' in body[0]).toBe(false)
    expect(body[0].cd_ref_sp).toBeUndefined()
  })

  it('la colonne PRÉSENTE et NULLE est reportée telle quelle (le taxon n\'est pas une espèce)', async () => {
    // Chemin nominal VM : `null` porte le prédicat, il ne doit pas être avalé.
    mockQuery.mockResolvedValue({ rows: [{ ...catalogueRow, cd_ref_sp: null }] })
    const body = await corpsCatalogue(await GET())
    expect(body[0].cd_ref_sp).toBeNull()
  })

  it('une erreur SQL NON-undefined (ex 53300) ne déclenche PAS le fallback → 500', async () => {
    const pgErr = Object.assign(new Error('too many connections'), { code: '53300' })
    mockQuery.mockRejectedValueOnce(pgErr)
    const res = await GET()
    expect(res.status).toBe(500)
    // pas de 2ᵉ requête : on ne masque pas une vraie panne par le fallback.
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

/**
 * Story `backlog-lr-regionale-noms-de-lieux` (AC1) : le payload joint les noms de lieux des
 * portées servies, lus dans `taxonomie.bdc_statut_text` pour les seuls `cd_sig` servis.
 */
describe('GET /api/especes/catalogue — noms de lieux des portées Liste rouge (AC1)', () => {
  const avecLr = {
    ...catalogueRow,
    lr_statuts: [
      { cd_type_statut: 'LRN', regroupement_type: 'Liste rouge', cd_sig: 'TERFXFR', code_statut: 'VU' },
      { cd_type_statut: 'LRR', regroupement_type: 'Liste rouge', cd_sig: 'INSEER32', code_statut: 'EN' },
      // Région non courante : ni servie, ni demandée à la base.
      { cd_type_statut: 'LRR', regroupement_type: 'Liste rouge', cd_sig: 'INSEER22', code_statut: 'NT' },
    ],
  }

  it('une requête paramétrée : `$1` reçoit le tableau, aucun cd_sig littéral dans le SQL', async () => {
    vi.mocked(getRegionRefCdSig).mockResolvedValueOnce(['INSEER32'])
    mockQuery
      .mockResolvedValueOnce({ rows: [avecLr] } as never)
      .mockResolvedValueOnce({
        rows: [
          { cd_sig: 'TERFXFR', lb_adm_tr: 'France métropolitaine' },
          { cd_sig: 'INSEER32', lb_adm_tr: 'Hauts-de-France' },
        ],
      } as never)
    const res = await GET()
    expect(res.status).toBe(200)
    expect(mockQuery).toHaveBeenCalledTimes(2)
    const [sql, params] = mockQuery.mock.calls[1] as [string, unknown[]]
    expect(sql).toContain('taxonomie.bdc_statut_text')
    expect(sql).toMatch(/= ANY\(\$1/)
    expect(sql).not.toMatch(/INSEE|TERFXFR|EUROPE|WORLD/)
    expect(params).toEqual([['INSEER32', 'TERFXFR']])
    expect(decoderLibellesPorteesLr(await res.json())).toEqual({
      nationale: 'France métropolitaine',
      regions: { INSEER32: 'Hauts-de-France' },
    })
  })

  it('aucune Liste rouge servie : aucune requête de noms', async () => {
    mockQuery.mockResolvedValue({ rows: [catalogueRow] } as never)
    const res = await GET()
    expect(mockQuery).toHaveBeenCalledTimes(1)
    expect(await res.json()).not.toHaveProperty('pl')
  })

  it('base sans `bdc_statut_text` : catalogue servi sans noms (repli AC3), jamais un 500', async () => {
    const pgErr = Object.assign(new Error('relation does not exist'), { code: '42P01' })
    mockQuery.mockResolvedValueOnce({ rows: [avecLr] } as never).mockRejectedValueOnce(pgErr)
    const res = await GET()
    expect(res.status).toBe(200)
    const brut = await res.json()
    expect(brut).not.toHaveProperty('pl')
    expect(decoderCatalogue(brut)).toHaveLength(1)
  })
})
