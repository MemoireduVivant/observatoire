// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests d'intégration — routes /api/territoires/*
 *
 * Stratégie : mock de pool.query, appel direct des handlers GET,
 * vérification du statut HTTP et de la transformation des données.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

// Story A5 — la requête principale passe par `queryWithTimeout` (ceinture de route) ; le
// délégué ne transmet que (sql, params) pour garder les assertions historiques lisibles.
// ⚠️ A7 — `importOriginal` : la route consulte désormais `motifCoupure` (le VRAI, qui classe un
// rejet sans `code` en famine du pool ou en `query_timeout`). Un mock nu fait échouer le cas, et
// un faux `motifCoupure` recopié ici rendrait le classement tautologique. Les deux constantes
// cessent du même coup d'être des copies.
vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  const queryWithTimeout = vi.fn((sql: unknown, params: unknown) => query(sql, params))
  return {
    ...reel,
    default: { query },
    queryWithTimeout,
  }
})
// Story A5 — la garde de volume a ses propres tests ; neutralisée ici pour que `mockQuery`
// reste dédié à la requête de la route.
vi.mock('@/lib/territoireVolume', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/territoireVolume')>()),
  decideVolumeTerritoire: vi.fn(async () => ({ tooLarge: false, nbObs: 1_000 })),
}))

import pool from '@/lib/db'
import { GRILLE_MAILLE_SERVIE } from '@/lib/grilleMailles'
import { GET as getSynthese   } from '../territoires/synthese/route'
import { GET as getPheno      } from '../territoires/pheno/route'
import { GET as getPhenoAnnuel} from '../territoires/pheno-annuel/route'
import { GET as getStats      } from '../territoires/stats/route'
import { GET as getTaxonomie  } from '../territoires/taxonomie/route'
import { GET as getStatuts    } from '../territoires/statuts/route'
import { GET as getPoints     } from '../territoires/points/route'

const mockQuery = vi.mocked(pool.query)
const req = (params = '') =>
  new Request(`http://localhost/api/territoires${params}`)

beforeEach(() => { mockQuery.mockReset() })

// ─── Fixtures DB ────────────────────────────────────────────────────────────

const syntheseRow  = { code_zone: 'FR220080001', an_obs: 2023, cd_ref: '12345', nb_obs: 10 }
const phenoRow     = { code_zone: 'FR220080001', mois_obs: 6,  cd_ref: '12345', nb_donnees: 5 }
const statsRow     = { code: 'FR220080001', nom: 'Forêt de Crécy', nb_obs: 500, nb_esp: 120 }
const taxRow       = {
  cd_ref: '12345', nom_valide: 'Turdus merula', nom_complet: 'Turdus merula L.',
  nom_vern: 'Merle noir', group1_inpn: 'Oiseaux', group2_inpn: 'Passereaux',
  ordre: 'Passeriformes', famille: 'Turdidae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia',
}
const lrRow        = { cd_ref: '12345', code_statut: 'LC', label_statut: 'Préoccupation mineure', lb_adm_tr: 'EUROPE', lb_type_statut: 'Liste rouge européenne', cd_type_statut: 'LRE', regroupement_type: 'Liste rouge', cd_doc: '144' }
const statutRow    = { cd_ref: '12345', cd_type_statut: 'PN', code_statut: 'PN', label_statut: 'Protection nationale', lb_type_statut: 'Protection', regroupement_type: 'Protection' }
const pointRow     = {
  id_synthese: 1, lon: 2.3522, lat: 48.8566, an_obs: 2023, mois_obs: 6, jour: '2023-06-14',
  cd_ref: '12345', groupe: 'Oiseaux', group2: 'Passereaux',
  ordre: 'Passeriformes', famille: 'Turdidae',
  nom_scientifique: 'Turdus merula', nom_vulgaire: 'Merle noir',
}

// ─── /api/territoires/synthese ──────────────────────────────────────────────

describe('GET /api/territoires/synthese', () => {
  it('retourne 400 pour un type invalide', async () => {
    const res = await getSynthese(req('/synthese?type=invalid&code=X'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
    // backlog-cleanup-routes-hybrides post-review : verrou symétrique R4 synthese:16 (canonique post-R4)
    expect(body).not.toHaveProperty('data')
  })

  it('retourne 200 avec les données correctement mappées', async () => {
    mockQuery.mockResolvedValue({ rows: [syntheseRow] })
    const res = await getSynthese(req('/synthese?type=znieff&code=FR220080001'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toHaveLength(1)
    expect(data[0]['Insee (Synthese!Insee)']).toBe('FR220080001')
    expect(data[0]['An Obs']).toBe(2023)
    expect(data[0]['Cd Ref']).toBe('12345')
    expect(data[0]['Nb Obs']).toBe(10)
  })

  it('rend 400 sans code, sans lire la VM (backlog-revue-demo, AC6)', async () => {
    const res = await getSynthese(req('/synthese?type=znieff'))
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('passe [code] à pool.query si code est présent', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getSynthese(req('/synthese?type=epci&code=200066587'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['200066587'])
  })

  it('passe [code, typeVal] pour pnr (discriminant type_zone)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getSynthese(req('/synthese?type=pnr&code=CODE_PNR'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['CODE_PNR', 'PNR'])
  })

  it('passe [code, typeVal] pour rnn (discriminant type_zone)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getSynthese(req('/synthese?type=rnn&code=CODE_RNN'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['CODE_RNN', 'RNN'])
  })

  it('retourne 500 si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await getSynthese(req('/synthese?type=znieff&code=X'))
    expect(res.status).toBe(500)
  })

  // Story 7-10 AC2 — garde-fou générique : aucun détail SQL (nom de table/schéma) ne doit fuiter
  // dans la réponse 500. Le test s'applique au pattern uniforme des 17 routes territoires/data/communes.
  it("retourne le message générique 'Erreur serveur' sans fuite de schéma SQL (AC2)", async () => {
    mockQuery.mockRejectedValue(new Error('relation "web.observatoire_znieff" does not exist'))
    const res = await getSynthese(req('/synthese?type=znieff&code=X'))
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur')
    expect(JSON.stringify(body)).not.toContain('observatoire_znieff')
    expect(JSON.stringify(body)).not.toContain('web.')
  })
})

// ─── Story backlog-sensibilite-7 : la dilution arrive jusqu'à l'écran (AC0) ──

describe('synthese et pheno : la dilution, et son repli', () => {
  const colonneAbsente = Object.assign(new Error('column "nb_obs_diluees" does not exist'), { code: '42703' })

  it('synthese sert la part diluée, la part signalée, le grain et les grains des signalées, à la ligne', async () => {
    mockQuery.mockResolvedValue({ rows: [{ ...syntheseRow, nb_obs_diluees: 6, nb_obs_signalees: 4, grain_dilue: 'maille5', grains_signales: 6 }] })
    const data = await (await getSynthese(req('/synthese?type=com&code=80021'))).json()
    expect(data[0]['Nb Obs Diluees']).toBe(6)
    expect(data[0]['Nb Obs Signalees']).toBe(4)
    expect(data[0]['Grain Dilue']).toBe('maille5')
    expect(data[0]['Grains Signales']).toBe(6)
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const sql = mockQuery.mock.calls[0][0] as string
    expect(sql).toContain('SUM(nb_obs_signalees)::int AS nb_obs_signalees')
    // Story backlog-diffusion-etiquette-compte (D3) : le OU des masques, sans perte sur le GROUP BY.
    expect(sql).toContain('bit_or(grains_signales)::int AS grains_signales')
    // Jamais MIN(grain_dilue) : l'ordre alphabétique rendrait maille10 avant maille5.
    expect(sql).not.toMatch(/MIN\(grain_dilue\)/)
  })

  it('synthese, VM de la story 7 (42703 sur grains_signales) : les colonnes de la story 7, sans masque', async () => {
    const masqueAbsent = Object.assign(new Error('column "grains_signales" does not exist'), { code: '42703' })
    mockQuery.mockRejectedValueOnce(masqueAbsent).mockResolvedValueOnce({ rows: [{ ...syntheseRow, nb_obs_diluees: 6, nb_obs_signalees: 4, grain_dilue: 'maille10' }] })
    const res = await getSynthese(req('/synthese?type=com&code=80021'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data[0]['Nb Obs Signalees']).toBe(4)
    expect(data[0]['Grain Dilue']).toBe('maille10')
    expect(data[0]).not.toHaveProperty('Grains Signales')
    expect(mockQuery).toHaveBeenCalledTimes(2)
    expect(mockQuery.mock.calls[1][0]).toContain('SUM(nb_obs_signalees)::int AS nb_obs_signalees')
    expect(mockQuery.mock.calls[1][0]).not.toContain('grains_signales')
  })

  it('synthese, VM de la story 4 (42703 sur les colonnes de la story 7) : garde nb_obs_diluees, sans étiquette', async () => {
    mockQuery.mockRejectedValueOnce(colonneAbsente).mockRejectedValueOnce(colonneAbsente).mockResolvedValueOnce({ rows: [{ ...syntheseRow, nb_obs_diluees: 4 }] })
    const res = await getSynthese(req('/synthese?type=com&code=80021'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data[0]['Nb Obs Diluees']).toBe(4)
    expect(data[0]['Nb Obs Signalees']).toBe(0)
    expect(data[0]['Grain Dilue']).toBeNull()
    expect(data[0]).not.toHaveProperty('Grains Signales')
    expect(mockQuery).toHaveBeenCalledTimes(3)
    expect(mockQuery.mock.calls[2][0]).toContain('nb_obs_diluees')
    expect(mockQuery.mock.calls[2][0]).not.toContain('nb_obs_signalees')
  })

  it('synthese, VM sans aucune colonne de dilution (42703 trois fois) : relue sans elles, 200, le feed d’avant', async () => {
    mockQuery.mockRejectedValueOnce(colonneAbsente).mockRejectedValueOnce(colonneAbsente).mockRejectedValueOnce(colonneAbsente).mockResolvedValueOnce({ rows: [syntheseRow] })
    const res = await getSynthese(req('/synthese?type=com&code=80021'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data[0]['Nb Obs']).toBe(10)
    expect(data[0]).not.toHaveProperty('Nb Obs Diluees')
    expect(data[0]).not.toHaveProperty('Grain Dilue')
    expect(data[0]).not.toHaveProperty('Grains Signales')
    expect(mockQuery).toHaveBeenCalledTimes(4)
    expect(mockQuery.mock.calls[3][0]).not.toContain('nb_obs_diluees')
  })

  it('synthese, toute autre erreur : pas de seconde lecture, 500 comme avant', async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error('x'), { code: '42P01' }))
    const res = await getSynthese(req('/synthese?type=com&code=80021'))
    expect(res.status).toBe(500)
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('pheno sert la part diluée par mois ; 42703 : relue sans elle', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ ...phenoRow, nb_donnees_diluees: 5 }] })
    const data = await (await getPheno(req('/pheno?type=com&code=80021'))).json()
    expect(data[0]['Nb Donnees Diluees']).toBe(5)
    mockQuery.mockReset()
    mockQuery.mockRejectedValueOnce(colonneAbsente).mockResolvedValueOnce({ rows: [phenoRow] })
    const res = await getPheno(req('/pheno?type=com&code=80021'))
    expect(res.status).toBe(200)
    expect((await res.json())[0]).not.toHaveProperty('Nb Donnees Diluees')
  })
})

// ─── /api/territoires/pheno ─────────────────────────────────────────────────

describe('GET /api/territoires/pheno', () => {
  it('retourne 400 pour un type invalide', async () => {
    const res = await getPheno(req('/pheno?type=invalid&code=X'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
    // backlog-cleanup-routes-hybrides AC1 : format canonique sans clé `data` sur erreur 400
    expect(body).not.toHaveProperty('data')
  })

  it('retourne 200 avec les données phénologiques mappées', async () => {
    mockQuery.mockResolvedValue({ rows: [phenoRow] })
    const res = await getPheno(req('/pheno?type=znieff&code=FR220080001'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data[0]['Insee (Pheno!Mois!Insee)']).toBe('FR220080001')
    expect(data[0]['Mois Obs']).toBe(6)
    expect(data[0]['CD REF (pheno!mois!insee)']).toBe('12345')
    expect(data[0]['Nb Donnees']).toBe(5)
  })

  it('rend 400 sans code, sans lire la VM (backlog-revue-demo, AC6)', async () => {
    const res = await getPheno(req('/pheno?type=epci'))
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('passe [code, typeVal] pour pnr', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getPheno(req('/pheno?type=pnr&code=CODE_PNR'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['CODE_PNR', 'PNR'])
  })

  it('retourne 500 si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await getPheno(req('/pheno?type=epci&code=X'))
    expect(res.status).toBe(500)
  })
})

// ─── /api/territoires/stats ─────────────────────────────────────────────────

describe('GET /api/territoires/stats', () => {
  it('retourne 400 pour un type invalide', async () => {
    const res = await getStats(req('/stats?type=invalid'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
    // backlog-cleanup-routes-hybrides AC1 : format canonique sans clé `data` sur erreur 400
    expect(body).not.toHaveProperty('data')
  })

  it('retourne 200 avec la liste des zones et leurs stats', async () => {
    mockQuery.mockResolvedValue({ rows: [statsRow] })
    const res = await getStats(req('/stats?type=znieff'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data[0].code).toBe('FR220080001')
    expect(data[0].nom).toBe('Forêt de Crécy')
    expect(data[0].nb_obs).toBe(500)
    expect(data[0].nb_esp).toBe(120)
  })

  it('lit depuis web.territoire_stats_summary avec WHERE area_type = $1 (pnr)', async () => {
    // backlog-perf-home-precompute-aggregates — discriminant pnr/rnn déplacé
    // dans la VM précalculée (UNION ALL avec WHERE type_zone). Côté route,
    // un seul paramètre positionnel : le type lui-même.
    mockQuery.mockResolvedValue({ rows: [] })
    await getStats(req('/stats?type=pnr'))
    // [backlog-communes-homonymes-departement] `$2` : le code `ref_geo` du type, pour la jointure
    // des faits du libellé (`zones_referentiel`).
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('territoire_stats_summary'),
      ['pnr', 'PNR']
    )
  })

  it('lit les mailles dans territoire_stats_summary avec WHERE area_type = $1 (mailles)', async () => {
    // backlog-choropleth-mailles-sans-filtre — la vue porte les mailles depuis cette story :
    // la choroplèthe sans filtre en dépend, sur toute instance qui sert les mailles.
    const maille = { code: 'E080N250', nom: 'E080N250', nb_obs: 42, nb_esp: 7 }
    mockQuery.mockResolvedValue({ rows: [maille] })
    const res = await getStats(req('/stats?type=mailles'))
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('territoire_stats_summary'),
      ['mailles', GRILLE_MAILLE_SERVIE]
    )
    expect(mockQuery.mock.calls[0][0]).toMatch(/WHERE\s+s\.area_type\s*=\s*\$1/)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([maille])
  })

  it('passe [type] à pool.query pour les types sans discriminant', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getStats(req('/stats?type=epci'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['epci', 'EPCI'])
  })

  it('retourne 400 pour un type inconnu (whitelist getTerritoireConfig)', async () => {
    // Miroir de data-communes.test.ts > /api/data/global-stats — même garde whitelist,
    // même comportement attendu : 400 + pool.query jamais appelé.
    const res = await getStats(req('/stats?type=invalid'))
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 500 si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await getStats(req('/stats?type=znieff'))
    expect(res.status).toBe(500)
  })

  // ── Story backlog-communes-homonymes-departement ──────────────────────────────────────────
  const absente = () => Object.assign(new Error('relation "web.zones_referentiel" does not exist'), { code: '42P01' })

  it('AC3/AC4 : deux communes homonymes reçoivent deux libellés distincts, par leur département', async () => {
    mockQuery.mockResolvedValue({
      rows: [
        { code: '59001', nom: 'Abancourt', nb_obs: 3, nb_esp: 2, dep_nom: 'Nord', nom_ambigu: true, dep_ambigu: false },
        { code: '60001', nom: 'Abancourt', nb_obs: 9, nb_esp: 5, dep_nom: 'Oise', nom_ambigu: true, dep_ambigu: false },
        { code: '80021', nom: 'Amiens', nb_obs: 7, nb_esp: 4, dep_nom: null, nom_ambigu: null, dep_ambigu: null },
      ],
    })
    const res = await getStats(req('/stats?type=com'))
    expect(res.status).toBe(200)
    // Forme de la réponse inchangée : les faits ne sortent pas de la route.
    expect(await res.json()).toEqual([
      { code: '59001', nom: 'Abancourt (Nord)', nb_obs: 3, nb_esp: 2 },
      { code: '60001', nom: 'Abancourt (Oise)', nb_obs: 9, nb_esp: 5 },
      { code: '80021', nom: 'Amiens', nb_obs: 7, nb_esp: 4 },
    ])
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toMatch(/LEFT JOIN web\.zones_referentiel zr ON zr\.area_type = \$2 AND zr\.code = s\.code AND zr\.nom_ambigu/)
    expect(params).toEqual(['com', 'COM'])
  })

  it('AC6 : tri par nom, puis par code', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getStats(req('/stats?type=com'))
    expect(mockQuery.mock.calls[0][0]).toMatch(/ORDER BY s\.nom, s\.code$/)
  })

  it('AC5 : zones_referentiel absente ⇒ le nom nu, sans 500, par une requête sans jointure', async () => {
    mockQuery
      .mockRejectedValueOnce(absente())
      .mockResolvedValueOnce({ rows: [{ code: '59001', nom: 'Abancourt', nb_obs: 3, nb_esp: 2 }] })
    const res = await getStats(req('/stats?type=com'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ code: '59001', nom: 'Abancourt', nb_obs: 3, nb_esp: 2 }])
    const [sql, params] = mockQuery.mock.calls[1]
    expect(sql).not.toMatch(/zones_referentiel/)
    expect(params).toEqual(['com'])
  })

  it('AC5 : territoire_stats_summary absente garde son 500 (prérequis de déploiement, INV-005)', async () => {
    mockQuery.mockRejectedValue(absente())
    const res = await getStats(req('/stats?type=com'))
    expect(res.status).toBe(500)
  })
})

// ─── /api/territoires/taxonomie ─────────────────────────────────────────────

describe('GET /api/territoires/taxonomie', () => {
  it('rend 400 sans code, ou avec un code vide, sans lire la VM (backlog-revue-demo, AC6)', async () => {
    expect((await getTaxonomie(req('/taxonomie?type=com'))).status).toBe(400)
    expect((await getTaxonomie(req('/taxonomie?type=com&code='))).status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 pour un type invalide', async () => {
    const res = await getTaxonomie(req('/taxonomie?type=invalid&code=X'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
    // backlog-cleanup-routes-hybrides AC1 : format canonique sans clé `data` sur erreur 400
    expect(body).not.toHaveProperty('data')
  })

  it('retourne 200 avec les données taxonomiques mappées', async () => {
    mockQuery.mockResolvedValue({ rows: [taxRow] })
    const res = await getTaxonomie(req('/taxonomie?type=epci&code=200066587'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data[0]['CD REF (taxonomie)']).toBe('12345')
    expect(data[0]['Nom Valide']).toBe('Turdus merula')
    expect(data[0]['Nom Vern']).toBe('Merle noir')
    expect(data[0]['Group1 Inpn']).toBe('Oiseaux')
  })

  it('passe [code, typeVal] pour rnn', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getTaxonomie(req('/taxonomie?type=rnn&code=CODE_RNN'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['CODE_RNN', 'RNN'])
  })

  it('retourne 500 si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await getTaxonomie(req('/taxonomie?type=epci&code=X'))
    expect(res.status).toBe(500)
  })
})

// ─── /api/territoires/statuts ───────────────────────────────────────────────

describe('GET /api/territoires/statuts', () => {
  it('rend 400 sans code, ou avec un code vide, sans lire la VM (backlog-revue-demo, AC6)', async () => {
    expect((await getStatuts(req('/statuts?type=com'))).status).toBe(400)
    expect((await getStatuts(req('/statuts?type=com&code='))).status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 pour un type invalide', async () => {
    const res = await getStatuts(req('/statuts?type=invalid&code=X'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
    // backlog-cleanup-routes-hybrides AC1 : format canonique sans clé `data` sur erreur 400
    expect(body).not.toHaveProperty('data')
  })

  it('retourne 200 avec listesRouges et statuts séparés', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [lrRow] })
      .mockResolvedValueOnce({ rows: [statutRow] })
    const res = await getStatuts(req('/statuts?type=znieff&code=FR220080001'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveProperty('listesRouges')
    expect(body).toHaveProperty('statuts')
    expect(body.listesRouges[0]['CD NOM (lists!rouges)']).toBe('12345')
    expect(body.listesRouges[0]['Code Statut']).toBe('LC')
    expect(body.statuts[0]['CD NOM (statuts)']).toBe('12345')
    expect(body.statuts[0]['CD TYPE STATUT (statuts)']).toBe('PN')
    // story 20-5 : le regroupement réglementaire est projeté vers le champ Statut
    expect(body.statuts[0]['REGROUPEMENT TYPE (statuts)']).toBe('Protection')
  })

  /**
   * Story `backlog-lr-territoire-verdict-partage` (AC1) — la sélection se fait côté client par
   * `classifyStatuts`, qui lit `cd_type_statut` / `regroupement_type` (`isLR`, `porteeLr`) et
   * `cd_doc` (`cleDepartage`). Sans ces trois colonnes, TOUTES les lignes sont rejetées : plus
   * aucun badge Liste rouge sur aucune page territoire, sans erreur.
   */
  it('transporte les colonnes que lit la sélection partagée (AC1)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [lrRow] })
      .mockResolvedValueOnce({ rows: [] })
    const res = await getStatuts(req('/statuts?type=com&code=80001'))
    const body = await res.json()
    expect(body.listesRouges[0]['CD TYPE STATUT (lists!rouges)']).toBe('LRE')
    expect(body.listesRouges[0]['REGROUPEMENT TYPE (lists!rouges)']).toBe('Liste rouge')
    expect(body.listesRouges[0]['CD DOC (lists!rouges)']).toBe('144')
    expect(body.listesRouges[0]['Lb Adm Tr']).toBe('EUROPE')

    const sqlLr = String(mockQuery.mock.calls[0][0])
    const projection = sqlLr.slice(sqlLr.lastIndexOf('SELECT DISTINCT'), sqlLr.indexOf('FROM taxonomie.v_bdc_status'))
    expect(projection).toContain('v.cd_type_statut')
    expect(projection).toContain('v.regroupement_type')
    expect(projection).toContain('v.cd_doc')
    // ⛔ INV-007 : la route remonte des lignes candidates, elle n'en choisit aucune.
    expect(sqlLr).not.toMatch(/ORDER\s+BY/i)
    expect(sqlLr).not.toMatch(/DISTINCT\s+ON/i)
  })

  it('base sans `cd_doc` (v_bdc_status ancienne) : repli sans la colonne, jamais un 500', async () => {
    mockQuery
      .mockRejectedValueOnce(Object.assign(new Error('column v.cd_doc does not exist'), { code: '42703' }))
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ ...lrRow, cd_doc: undefined }] })
    const res = await getStatuts(req('/statuts?type=com&code=80001'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.listesRouges[0]['CD TYPE STATUT (lists!rouges)']).toBe('LRE')
    expect(body.listesRouges[0]['CD DOC (lists!rouges)']).toBeNull()
    const sqlRepli = String(mockQuery.mock.calls[2][0])
    expect(sqlRepli).not.toContain('cd_doc')
    expect(sqlRepli).toContain('v.cd_type_statut')
  })

  it('une autre erreur SQL de la requête LR n’est pas masquée par le repli', async () => {
    mockQuery
      .mockRejectedValueOnce(Object.assign(new Error('syntax error'), { code: '42601' }))
      .mockResolvedValueOnce({ rows: [] })
    const res = await getStatuts(req('/statuts?type=com&code=80001'))
    expect(res.status).toBe(500)
  })

  it('retourne des tableaux vides si aucune donnée', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
    const res = await getStatuts(req('/statuts?type=epci&code=200066587'))
    const body = await res.json()
    expect(body.listesRouges).toHaveLength(0)
    expect(body.statuts).toHaveLength(0)
  })

  it('passe [code, typeVal] pour pnr aux deux requêtes', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
    await getStatuts(req('/statuts?type=pnr&code=CODE_PNR'))
    expect(mockQuery).toHaveBeenNthCalledWith(1, expect.any(String), ['CODE_PNR', 'PNR'])
    expect(mockQuery).toHaveBeenNthCalledWith(2, expect.any(String), ['CODE_PNR', 'PNR'])
  })

  it('retourne 500 si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await getStatuts(req('/statuts?type=znieff&code=X'))
    expect(res.status).toBe(500)
  })
})

// ─── /api/territoires/points ────────────────────────────────────────────────

describe('GET /api/territoires/points', () => {
  it('retourne 400 si le paramètre code est absent', async () => {
    const res = await getPoints(req('/points?type=znieff'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('code')
  })

  it('retourne 400 pour un type invalide', async () => {
    const res = await getPoints(req('/points?type=invalid&code=X'))
    expect(res.status).toBe(400)
  })

  it('retourne 200 avec une FeatureCollection de points', async () => {
    mockQuery.mockResolvedValue({ rows: [pointRow] })
    const res = await getPoints(req('/points?type=znieff&code=FR220080001'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.type).toBe('FeatureCollection')
    expect(body.features).toHaveLength(1)
    const feat = body.features[0]
    expect(feat.geometry.type).toBe('Point')
    expect(feat.geometry.coordinates).toEqual([2.3522, 48.8566])
    // Clés compressées (vague 2 T4) : r=cd_ref, n=nom_vulgaire ; groupe reste long
    expect(feat.properties.r).toBe('12345')
    expect(feat.properties.groupe).toBe('Oiseaux')
    expect(feat.properties.n).toBe('Merle noir')
    // d = date au jour, lue par le panneau de clic (spec-panneau-point-carte-harmonise)
    expect(feat.properties.d).toBe('2023-06-14')
  })

  it('passe [areaTypeCode, code, limit+1] à pool.query', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getPoints(req('/points?type=epci&code=200066587'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['EPCI', '200066587', 25001])
  })

  it('retourne 500 si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await getPoints(req('/points?type=znieff&code=X'))
    expect(res.status).toBe(500)
  })
})

// ─── /api/territoires/pheno-annuel (Story 3.2 — HeatmapMoisGroupe) ──────────

describe('GET /api/territoires/pheno-annuel', () => {
  const phenoAnnuelRow = { an_obs: 2023, mois_obs: 6, nb_obs: 42 }

  it('retourne 400 pour un type invalide', async () => {
    const res = await getPhenoAnnuel(req('/pheno-annuel?type=invalid&code=X'))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBeTruthy()
    // backlog-cleanup-routes-hybrides AC1 : format canonique sans clé `data` sur erreur 400
    expect(body).not.toHaveProperty('data')
  })

  it('retourne 200 avec les données correctement structurées', async () => {
    mockQuery.mockResolvedValue({ rows: [phenoAnnuelRow] })
    const res = await getPhenoAnnuel(req('/pheno-annuel?type=znieff&code=FR220080001'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toHaveLength(1)
    expect(data[0].an_obs).toBe(2023)
    expect(data[0].mois_obs).toBe(6)
    expect(data[0].nb_obs).toBe(42)
  })

  it('rend 400 sans code, sans lire la VM (backlog-revue-demo, AC6)', async () => {
    const res = await getPhenoAnnuel(req('/pheno-annuel?type=znieff'))
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('passe [code] à pool.query si code est présent (VM sans discriminant)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getPhenoAnnuel(req('/pheno-annuel?type=epci&code=200066587'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['200066587'])
  })

  it('passe [code, typeVal] pour pnr (discriminant type_zone)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getPhenoAnnuel(req('/pheno-annuel?type=pnr&code=FR123'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['FR123', 'PNR'])
  })

  it('passe [code, typeVal] pour rnn (discriminant type_zone)', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getPhenoAnnuel(req('/pheno-annuel?type=rnn&code=FR456'))
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['FR456', 'RNN'])
  })

  it('retourne 500 si pool.query lève une erreur', async () => {
    mockQuery.mockRejectedValue(new Error('DB down'))
    const res = await getPhenoAnnuel(req('/pheno-annuel?type=znieff&code=X'))
    expect(res.status).toBe(500)
  })

  it('fonctionne pour le type "com" (commune)', async () => {
    mockQuery.mockResolvedValue({ rows: [phenoAnnuelRow] })
    const res = await getPhenoAnnuel(req('/pheno-annuel?type=com&code=80001'))
    expect(res.status).toBe(200)
    expect(mockQuery).toHaveBeenCalledWith(expect.any(String), ['80001'])
  })
})

describe('backlog-revue-demo / AC6 — clé CDN des cinq routes territoire', () => {
  it('`limit`, jamais lu par ces routes, ne figure plus dans leur netlify-vary', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    const res = await getSynthese(req('/synthese?type=com&code=80021&limit=123456789'))
    expect(res.status).toBe(200)
    expect(res.headers.get('netlify-vary')).not.toMatch(/\blimit\b/)
    expect(res.headers.get('netlify-vary')).toMatch(/\|code\|/)
  })

  it('le prédicat de zone ne tolère plus un code NULL', async () => {
    mockQuery.mockResolvedValue({ rows: [] })
    await getSynthese(req('/synthese?type=com&code=80021'))
    for (const [sql] of mockQuery.mock.calls) expect(String(sql)).not.toMatch(/IS NULL OR insee/)
  })
})
