// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — route /api/especes/catalogue (Story 10-5, enrichissement LR
 * prep-postepic10-1, **source unique de sélection LR `backlog-statuts-c2`**).
 *
 * Mock `pool.query` (`vi.mock('@/lib/db')`) + `unstable_cache` en passthrough
 * (`vi.mock('next/cache')`) pour exécuter `queryCatalogue` à chaque GET sans
 * cache cross-test.
 *
 * ⚠️ **Ce que C2 a changé pour ces tests.** Le SQL ne rend plus un CODE choisi
 * (`lr_categorie`) mais les LIGNES LR candidates (`lr_statuts`, jsonb) ; la pilule est
 * calculée par `classifyStatuts` — celui-là même qui rend le badge de la fiche. Les
 * fixtures portent donc des lignes, et les assertions portent sur le code que la route
 * en DÉDUIT. Le cas nominal ci-dessous est la reproduction exacte du bug mesuré sur
 * une base réelle le 2026-08-04 (Butor étoilé : `NA` sur la carte, `VU` sur sa fiche).
 *
 * Les DEUX fallbacks gracieux restent couverts :
 *   - 42703 (colonne `lr_statuts` absente) → relecture VM SANS la colonne (badge off),
 *   - 42P01 (VM absente) → live GROUP BY (lignes candidates recalculées à chaud).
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
// unstable_cache(fn) → fn (passthrough) : pas de cache entre tests.
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
// Région de référence du tenant mockée (story prep-postepic10-7) → n'interroge
// pas pool.query, préserve l'indexation `mock.calls[0]` du chemin nominal.
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn(async () => []) }))
vi.mock('@/lib/statutsConfigServer', () => ({
  // Story `backlog-statuts-s6` — la route lit la Liste rouge préférée du tenant. Mocké au même
  // titre que `regionRef` : sans ça, sa lecture d'`admin_config` consommerait un
  // `mockResolvedValueOnce` de la file et décalerait toutes les requêtes suivantes.
  getListeLrPreferee: vi.fn(async () => null),
}))

import pool from '@/lib/db'
import { getRegionRefCdSig } from '@/lib/regionRef'
import { GET } from '../catalogue/route'
// B4 — la route sert la forme compacte : les tests lisent par le décodeur réel.
import { corpsCatalogue, introspectionCatalogue } from '@/test/catalogueReponse'

const mockQuery = vi.mocked(pool.query)
const mockRegion = vi.mocked(getRegionRefCdSig)

beforeEach(() => { mockQuery.mockReset(); mockRegion.mockReset(); mockRegion.mockResolvedValue([]) })

/** Ligne VM minimale (les champs absents → null via mapRow). */
const vmRow = (over: Record<string, unknown> = {}) => ({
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
  cd_ref_regne: 1,
  cd_ref_phylum: 2,
  cd_ref_classe: 3,
  cd_ref_ordre: 4,
  cd_ref_famille: 5,
  nb_obs: 1234,
  nb_communes: 42,
  ...over,
})

/** Lignes LR de MÊME portée (LRR, même cd_sig) — le cas où la sélection se joue. */
const lignesLR = (codes: string[], cdSig = 'INSEER22') =>
  codes.map((code) => ({ cd_type_statut: 'LRR', cd_sig: cdSig, code_statut: code, rq_statut: null, cd_doc: 1 }))

const pgError = (code: string) => Object.assign(new Error(`pg ${code}`), { code })

describe('GET /api/especes/catalogue — pilule LR (backlog-statuts-c2)', () => {
  it('lecture VM nominale : la pilule est DÉDUITE des lignes candidates', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: lignesLR(['NA', 'VU']) })] } as never)
    const res = await GET()
    expect(res.status).toBe(200)
    const body = await corpsCatalogue(res)
    expect(body).toHaveLength(1)
    // ⚠️ Le bug C2, en négatif : l'ancien `ORDER BY … code_statut` rendait 'NA'
    // (alphabétique) pendant que la fiche affichait 'VU' (gravité). Butor étoilé.
    expect(body[0].lr_categorie).toBe('VU')
    expect(body[0].lr_categorie).not.toBe('NA')
    expect(body[0].cd_ref).toBe(60630)
  })

  it('aucune ligne LR (null) ou tableau vide → lr_categorie null (card sans pilule)', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [vmRow({ cd_ref: 1, lr_statuts: null }), vmRow({ cd_ref: 2, lr_statuts: [] })],
    } as never)
    const body = await corpsCatalogue(await GET())
    expect(body[0].lr_categorie).toBeNull()
    expect(body[1].lr_categorie).toBeNull()
  })

  it('SQL VM nominal : sélectionne `lr_statuts`, PAS un code déjà choisi', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    await GET()
    const sql = String(mockQuery.mock.calls[0][0])
    expect(sql).toContain('lr_statuts')
    // La colonne d'avant C2 portait le code faux — on ne doit JAMAIS y retomber.
    expect(sql).not.toContain('lr_categorie')
  })

  it('la région du tenant gouverne la pilule sur le chemin VM AUSSI (C2)', async () => {
    // Avant C2, la portée LRN/LRR-régionale était figée dans la VM au REFRESH : une VM
    // construite avec une autre région servait un code que l'application ne pouvait plus
    // corriger. Elle est désormais tranchée à la lecture, sur les deux chemins.
    const lignes = [
      { cd_type_statut: 'LRR', cd_sig: 'INSEER99', code_statut: 'CR' },
      { cd_type_statut: 'LRR', cd_sig: 'INSEER22', code_statut: 'LC' },
    ]
    mockRegion.mockResolvedValue(['INSEER22'])
    mockQuery.mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: lignes })] } as never)
    const body = await corpsCatalogue(await GET())
    expect(body[0].lr_categorie).toBe('LC') // la LRR régionale prime la gravité

    mockQuery.mockReset()
    mockRegion.mockResolvedValue([]) // région neutre ⇒ même bucket ⇒ la gravité tranche
    mockQuery.mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: lignes })] } as never)
    const body2 = await corpsCatalogue(await GET())
    expect(body2[0].lr_categorie).toBe('CR')
  })

  it('fallback gracieux 42703 (colonne absente) → relit la VM SANS `lr_statuts` (null)', async () => {
    mockQuery
      .mockRejectedValueOnce(pgError('42703'))
      .mockResolvedValueOnce(introspectionCatalogue() as never) // lot comptage, AC20
      .mockResolvedValueOnce({ rows: [vmRow()] } as never) // pas de lr_statuts dans la ligne
    const res = await GET()
    expect(res.status).toBe(200)
    const body = await corpsCatalogue(res)
    expect(body[0].lr_categorie).toBeNull()
    // La relecture (3ᵉ requête depuis le lot comptage, après l'introspection) ne sélectionne
    // PAS la colonne et NE tombe PAS sur le live.
    const secondSql = String(mockQuery.mock.calls[2][0])
    expect(secondSql).not.toContain('lr_statuts')
    expect(secondSql).not.toContain('GROUP BY')
    // ⚠️ Et surtout : elle ne retombe PAS sur l'ancienne colonne d'une VM non rebâtie —
    // une pilule qui contredit la fiche est pire qu'une pilule absente.
    expect(secondSql).not.toContain('lr_categorie')
    expect(mockQuery).toHaveBeenCalledTimes(3)
  })

  it('fallback 42P01 (VM absente) → live GROUP BY, lignes candidates recalculées', async () => {
    mockQuery
      .mockRejectedValueOnce(pgError('42P01'))
      .mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: lignesLR(['DD', 'EN', 'NA']) })] } as never)
    const res = await GET()
    expect(res.status).toBe(200)
    const body = await corpsCatalogue(res)
    // Puffin yelkouan : l'ancien tri rendait 'DD', la gravité rend 'EN'.
    expect(body[0].lr_categorie).toBe('EN')
    const fallbackSql = String(mockQuery.mock.calls[1][0])
    expect(fallbackSql).toContain('GROUP BY')
    expect(fallbackSql).toContain('taxonomie.v_bdc_status')
    expect(fallbackSql).toContain('jsonb_agg')
    expect(fallbackSql).toMatch(/LR%/)
  })

  it('erreur SQL non gérée (autre code) → 500', async () => {
    mockQuery.mockRejectedValueOnce(pgError('42000'))
    const res = await GET()
    expect(res.status).toBe(500)
  })

  // AC6 — la région a quitté le SQL AVEC la sélection : plus de `$1`, donc plus rien à
  // interpoler. La garde anti-Picardie de prep-postepic10-7 reste vraie a fortiori.
  it('fallback live : AUCUN paramètre positionnel, aucune région dans le SQL', async () => {
    mockRegion.mockResolvedValue(['INSEER22', 'INSEER32'])
    mockQuery
      .mockRejectedValueOnce(pgError('42P01'))                                          // VM absente
      .mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: lignesLR(['LC', 'NT']) })] } as never) // live
    const res = await GET()
    expect(res.status).toBe(200)
    const fallbackSql = String(mockQuery.mock.calls[1][0])
    expect(fallbackSql).not.toContain('= ANY($1)')
    expect(fallbackSql).not.toContain('$1')
    expect(fallbackSql).not.toMatch(/picardie/i)
    expect(fallbackSql).not.toContain("'%PIC%'")
    expect(fallbackSql).not.toContain('INSEER22')
    // Aucun paramètre transmis : le SQL ne connaît plus la région.
    expect(mockQuery.mock.calls[1][1]).toBeUndefined()
    // Grande Aigrette : 'LC' alphabétique → 'NT' par gravité, même sur le chemin dégradé.
    const body = await corpsCatalogue(res)
    expect(body[0].lr_categorie).toBe('NT')
  })

  // T1 (backlog-robustesse-fallback-catalogue) — filet sur la relecture NO_LR.
  it('filet 42703 + échec secondaire NO_LR → bascule live GROUP BY (jamais 500)', async () => {
    mockQuery
      .mockRejectedValueOnce(pgError('42703'))            // VM sans colonne LR
      .mockResolvedValueOnce(introspectionCatalogue() as never) // introspection (lot comptage)
      .mockRejectedValueOnce(pgError('42P01'))            // relecture cassée (VM en course de DROP)
      .mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: lignesLR(['LC', 'NA', 'VU']) })] } as never)
    const res = await GET()
    expect(res.status).toBe(200)
    const body = await corpsCatalogue(res)
    // Fuligule milouin : 'LC' alphabétique → 'VU' par gravité.
    expect(body[0].lr_categorie).toBe('VU')
    // 4 appels : VM nominale, introspection, relecture (échoue), live GROUP BY.
    expect(mockQuery).toHaveBeenCalledTimes(4)
    const thirdSql = String(mockQuery.mock.calls[3][0])
    expect(thirdSql).toContain('GROUP BY')
    expect(thirdSql).toContain('taxonomie.v_bdc_status')
  })

  /**
   * AC5 au niveau route — les 5 espèces mesurées sur une base réelle le 2026-08-04. La colonne
   * « pilule » du tableau de la story est ce que rendait le tri alphabétique SQL ; la
   * colonne « badge » est ce que rend `classifyStatuts` sur la fiche. Les deux doivent
   * maintenant coïncider, sur les DEUX chemins de lecture.
   */
  // ⚠️ Ordre des tuples : (nom, codes, ATTENDU, ANCIEN). Il était inversé au premier jet et
  // le titre rendu affirmait, verbatim, la régression : « Butor étoilé : la carte affiche
  // ["NA","VU"] → NA (et non plus VU) » — le contraire exact des assertions juste dessous.
  // Un rapport de test vert qui énonce le bug est pire qu'un test absent : le prochain
  // lecteur « répare » l'assertion pour la faire coller au titre. Attrapé en revue C2.
  it.each([
    ['Butor étoilé', ['NA', 'VU'], 'VU', 'NA'],
    ['Fuligule milouin', ['LC', 'NA', 'VU'], 'VU', 'LC'],
    ["Sarcelle d'hiver", ['LC', 'NA', 'VU'], 'VU', 'LC'],
    ['Grande Aigrette', ['LC', 'NT'], 'NT', 'LC'],
    ['Puffin yelkouan', ['DD', 'EN', 'NA'], 'EN', 'DD'],
  ])('AC5 · %s : la carte affiche %j → %s (et non plus %s)', async (_nom, codes, attendu, ancien) => {
    // ⚠️ Les DEUX chemins de lecture, pas seulement la VM : la ligne de registre INV-007
    // promet « au niveau route, sur les deux chemins » et un seul `mockResolvedValueOnce`
    // ne tenait que la moitié de la promesse.
    mockQuery.mockResolvedValueOnce({
      rows: [vmRow({ lr_statuts: lignesLR(codes as string[]) })],
    } as never)
    const viaVm = await corpsCatalogue(await GET())
    expect(viaVm[0].lr_categorie).toBe(attendu)
    expect(viaVm[0].lr_categorie).not.toBe(ancien)

    mockQuery.mockReset()
    mockQuery
      .mockRejectedValueOnce(pgError('42P01')) // VM absente → live GROUP BY
      .mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: lignesLR(codes as string[]) })] } as never)
    const viaLive = await corpsCatalogue(await GET())
    expect(viaLive[0].lr_categorie).toBe(attendu)
  })
})

describe('GET /api/especes/catalogue — portée et compte de la pilule (backlog-statuts-s5)', () => {
  it('sert la PORTÉE de la ligne retenue et le NOMBRE de lignes Liste rouge', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        vmRow({
          // ⚠️ `regroupement_type` est RENSEIGNÉ — comme dans la vraie base, et comme le
          // transporte `LR_STATUTS_SUBQUERY`. Une fixture qui omet une colonne que le SQL
          // projette est précisément le motif que le volet 2 d'INV-007 décrit : le test
          // reste vert pendant que la card perd ce que la fiche affiche.
          lr_statuts: [
            { cd_type_statut: 'LRN', regroupement_type: 'Liste rouge', cd_sig: 'TERFXFR', code_statut: 'LC', rq_statut: null, cd_doc: 1 },
            { cd_type_statut: 'LRM', regroupement_type: 'Liste rouge', cd_sig: 'WORLD', code_statut: 'VU', rq_statut: null, cd_doc: 2 },
            { cd_type_statut: 'LRR', regroupement_type: 'Liste rouge', cd_sig: 'INSEER32', code_statut: 'NT', rq_statut: null, cd_doc: 3 },
          ],
        }),
      ],
    } as never)
    const body = await corpsCatalogue(await GET())
    // Cas mesuré (Salamandre tachetée) : la portée tranche avant la gravité ⇒ `LC` national.
    expect(body[0].lr_categorie).toBe('LC')
    // ⚠️ Sans la portée, l'`aria-label` de la card dirait « Liste rouge » sans dire LAQUELLE —
    // et elle varie : nationale pour 59,2 % des cards seulement (mesuré sur une base réelle, 2026-08-05).
    expect(body[0].lr_portee).toBe('Nationale')
    // Le marqueur `+2` de la card se déduit de ce nombre : il rachète les 276 pilules (12,3 %)
    // qui affichent un code moins grave qu'une autre ligne de la même espèce.
    expect(body[0].lr_nb_statuts).toBe(3)
  })

  it('aucune ligne LR ⇒ portée nulle et compte à 0 (card inchangée, AC8)', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [vmRow({ cd_ref: 1, lr_statuts: null }), vmRow({ cd_ref: 2, lr_statuts: [] })],
    } as never)
    const body = await corpsCatalogue(await GET())
    for (const ligne of body) {
      expect(ligne.lr_portee).toBeNull()
      expect(ligne.lr_nb_statuts).toBe(0)
    }
  })

  it('VM sans la colonne `lr_statuts` (42703) ⇒ dégradation gracieuse, jamais un compte inventé', async () => {
    mockQuery.mockRejectedValueOnce(pgError('42703'))
    mockQuery.mockResolvedValueOnce(introspectionCatalogue() as never)
    mockQuery.mockResolvedValueOnce({ rows: [vmRow()] } as never)
    const body = await corpsCatalogue(await GET())
    expect(body[0].lr_categorie).toBeNull()
    expect(body[0].lr_portee).toBeNull()
    expect(body[0].lr_nb_statuts).toBe(0)
  })

  it('⛔ une ligne à code VIDE ne gonfle pas le compte — c\'est un trou, pas un statut', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        vmRow({
          lr_statuts: [
            { cd_type_statut: 'LRN', regroupement_type: 'Liste rouge', cd_sig: 'TERFXFR', code_statut: '', rq_statut: null, cd_doc: 1 },
            { cd_type_statut: 'LRR', regroupement_type: 'Liste rouge', cd_sig: 'INSEER32', code_statut: 'VU', rq_statut: null, cd_doc: 2 },
          ],
        }),
      ],
    } as never)
    const body = await corpsCatalogue(await GET())
    // Le trou de C2 : la `LRN` sans code battait la `LRR VU` par la PORTÉE. Elle est écartée du
    // badge ; la compter ferait promettre « +1 » pour une ligne rendue sans pastille.
    expect(body[0].lr_categorie).toBe('VU')
    expect(body[0].lr_nb_statuts).toBe(1)
  })

  /**
   * ⛔ **Le marqueur promet ce que le BLOC rendra, pas ce que le SQL a remonté.** Relevé en revue
   * adverse le 2026-08-05 : `construireBlocStatuts` écarte les lignes à `regroupement_type` vide
   * (`estFamilleConservation`, S1) là où `isLR` les accepte — une espèce à 3 lignes LR dont une
   * sans famille promettait « +2 » vers un bloc qui en montre 2. Une SUR-promesse, alors que la
   * story et le travail différé affirmaient deux fois « sous-promet, jamais l'inverse ».
   * Mesuré à 0 sur une base réelle (fait de DONNÉE, pas de construction) : c'est pour les autres tenants.
   */
  it('⛔ une ligne LR sans FAMILLE ne gonfle pas le compte — le bloc ne la rendra pas', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        vmRow({
          lr_statuts: [
            { cd_type_statut: 'LRN', regroupement_type: 'Liste rouge', cd_sig: 'TERFXFR', code_statut: 'VU', rq_statut: null, cd_doc: 1 },
            { cd_type_statut: 'LRR', regroupement_type: 'Liste rouge', cd_sig: 'INSEER32', code_statut: 'EN', rq_statut: null, cd_doc: 2 },
            { cd_type_statut: 'LRM', regroupement_type: null, cd_sig: 'WORLD', code_statut: 'NT', rq_statut: null, cd_doc: 3 },
          ],
        }),
      ],
    } as never)
    const body = await corpsCatalogue(await GET())
    expect(body[0].lr_categorie).toBe('VU')
    // 3 lignes remontées, 2 rendables ⇒ « +1 », jamais « +2 ».
    expect(body[0].lr_nb_statuts).toBe(2)
  })

  it('la région du tenant gouverne aussi le LIBELLÉ de portée servi', async () => {
    const lignes = [{ cd_type_statut: 'LRR', cd_sig: 'INSEER32', code_statut: 'EN', rq_statut: null, cd_doc: 1 }]
    mockQuery.mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: lignes })] } as never)
    // Sans région configurée : neutre. Affirmer « autre région » serait une affirmation fausse
    // produite par une ABSENCE d'information.
    expect((await corpsCatalogue(await GET()))[0].lr_portee).toBe('Régionale')

    mockRegion.mockResolvedValue(['INSEER99'])
    mockQuery.mockResolvedValueOnce({ rows: [vmRow({ lr_statuts: lignes })] } as never)
    expect((await corpsCatalogue(await GET()))[0].lr_portee).toBe('Régionale (autre région)')
  })
})
