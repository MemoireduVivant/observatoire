// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'accesseur des lecteurs fins (story `backlog-sensibilite-5a`, T2) : SQL attendu, paramètres
 * positionnels, double jointure TaxRef, périmètre de règnes, couche absente nommée.
 * La preuve sur une vraie base est le harnais `scripts/sensibilite/harnais_routes.ts`.
 */
import { describe, expect, it } from 'vitest'
import {
  CoucheIndisponibleError,
  estCoucheIndisponible,
  interrogerCouche,
  sqlExisteDiffusee,
  sqlGardeDonneesLimitees,
  sqlNonPonctuellesTaxon,
  sqlNonPonctuellesZone,
  sqlObservationsTaxon,
  sqlPointsTaxon,
  sqlPointsZone,
  type ColonneRangSupra,
  type PredicatTaxon,
  type RequeteSql,
} from '../lectureObservations'

const LIBRE = { regnes: [] as string[] }
const ANIMALIA = { regnes: ['Animalia'] }
const SANS_FILTRE = { mois: [], anneeMin: null, anneeMax: null, annees: [] }
const ESPECE: PredicatTaxon = { kind: 'espece', groupe: [60295] }
const GROUPE: PredicatTaxon = { kind: 'espece', groupe: [60295, 60296] }
const FAMILLE: PredicatTaxon = { kind: 'supra', colonne: 'famille', valeur: 'Rhinolophidae' }

const toutes = (): [string, RequeteSql][] => [
  ['sqlPointsTaxon', sqlPointsTaxon({ predicat: ESPECE, filtresTemps: SANS_FILTRE, perimetre: ANIMALIA, limite: 25001 })],
  ['sqlNonPonctuellesTaxon', sqlNonPonctuellesTaxon({ predicat: ESPECE, filtresTemps: SANS_FILTRE, perimetre: ANIMALIA })],
  ['sqlPointsZone', sqlPointsZone({ zone: { typeCode: 'COM', areaCode: '80021' }, perimetre: ANIMALIA, limite: 25001 })],
  ['sqlNonPonctuellesZone', sqlNonPonctuellesZone({ zone: { typeCode: 'COM', areaCode: '80021' }, perimetre: ANIMALIA })],
  ['sqlObservationsTaxon', sqlObservationsTaxon({ predicat: ESPECE, perimetre: ANIMALIA, limite: 5 })],
  ['sqlGardeDonneesLimitees', sqlGardeDonneesLimitees({ predicat: ESPECE, perimetre: ANIMALIA, seuil: 5 })],
  ['sqlExisteDiffusee', sqlExisteDiffusee(ESPECE, ANIMALIA)],
]

/** Plus grand `$N` du texte : il doit égaler le nombre de paramètres. */
const plusGrandParam = (sql: string) => Math.max(0, ...[...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])))

describe('lectureObservations — ce que toutes les lectures partagent', () => {
  it.each(toutes())('%s lit la couche, jamais la source', (_nom, q) => {
    expect(q.sql).toMatch(/diffusion\.obs_diffusion o\b/)
    expect(q.sql).not.toMatch(/gn_synthese|sensi\./)
  })

  it.each(toutes())('%s : double jointure TaxRef sur o.cd_nom, levier d’index sur o.cd_ref (B3)', (_nom, q) => {
    expect(q.sql).toContain('JOIN taxonomie.taxref t    ON t.cd_nom    = o.cd_nom')
    expect(q.sql).toContain('JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref AND tref.cd_nom = o.cd_ref')
  })

  it.each(toutes())('%s : périmètre de règnes sur tref, en dernier paramètre', (_nom, q) => {
    expect(q.sql).toMatch(/AND tref\.regne = ANY\(\$\d+::text\[\]\)/)
    expect(q.params.at(-1)).toEqual(['Animalia'])
    expect(plusGrandParam(q.sql)).toBe(q.params.length)
  })

  it('périmètre libre : aucune clause de règne, aucun paramètre de plus', () => {
    const q = sqlPointsTaxon({ predicat: ESPECE, filtresTemps: SANS_FILTRE, perimetre: LIBRE, limite: 25001 })
    expect(q.sql).not.toContain('regne')
    expect(q.params).toEqual([60295, 25001])
  })
})

describe('lectureObservations — points et compteur par taxon', () => {
  it('points : grain precis et point seuls, ordre et limite d’avant', () => {
    const q = sqlPointsTaxon({ predicat: ESPECE, filtresTemps: SANS_FILTRE, perimetre: LIBRE, limite: 25001 })
    expect(q.sql).toContain("AND o.sensi_grain = 'precis' AND o.geom_point IS NOT NULL")
    expect(q.sql).toContain('AND o.date_min IS NOT NULL')
    expect(q.sql).toContain('WHERE tref.cd_ref = $1')
    expect(q.sql).toMatch(/ORDER BY o\.date_min DESC\s+LIMIT \$2/)
    expect(q.sql).toContain("TO_CHAR(o.date_min, 'YYYY-MM-DD')      AS jour")
  })

  it('compteur : la négation exacte du point, mêmes filtres, sans limite', () => {
    const q = sqlNonPonctuellesTaxon({ predicat: ESPECE, filtresTemps: SANS_FILTRE, perimetre: LIBRE })
    expect(q.sql).toContain("AND NOT (o.sensi_grain = 'precis' AND o.geom_point IS NOT NULL)")
    expect(q.sql).not.toMatch(/LIMIT/)
    expect(q.params).toEqual([60295])
  })

  it('filtres de temps en paramètres, dans l’ordre mois, année min, année max, années', () => {
    const f = { mois: [3, 4], anneeMin: 2010, anneeMax: 2020, annees: [2015] }
    const p = sqlPointsTaxon({ predicat: ESPECE, filtresTemps: f, perimetre: ANIMALIA, limite: 25001 })
    expect(p.sql).toContain('AND EXTRACT(MONTH FROM o.date_min) = ANY($3::int[])')
    expect(p.sql).toContain('AND EXTRACT(YEAR FROM o.date_min) >= $4')
    expect(p.sql).toContain('AND EXTRACT(YEAR FROM o.date_min) <= $5')
    expect(p.sql).toContain('AND EXTRACT(YEAR FROM o.date_min) = ANY($6::int[])')
    expect(p.sql).toContain('AND tref.regne = ANY($7::text[])')
    expect(p.params).toEqual([60295, 25001, [3, 4], 2010, 2020, [2015], ['Animalia']])
    const c = sqlNonPonctuellesTaxon({ predicat: ESPECE, filtresTemps: f, perimetre: ANIMALIA })
    expect(c.sql).toContain('AND EXTRACT(MONTH FROM o.date_min) = ANY($2::int[])')
    expect(c.params).toEqual([60295, [3, 4], 2010, 2020, [2015], ['Animalia']])
  })

  it('groupe espèce et sous-espèces (sse=1) : tableau en $1', () => {
    const q = sqlPointsTaxon({ predicat: GROUPE, filtresTemps: SANS_FILTRE, perimetre: LIBRE, limite: 25001 })
    expect(q.sql).toContain('WHERE tref.cd_ref = ANY($1::int[])')
    expect(q.params[0]).toEqual([60295, 60296])
  })

  it('taxon supra : colonne de rang interpolée, valeur en $1', () => {
    const q = sqlPointsTaxon({ predicat: FAMILLE, filtresTemps: SANS_FILTRE, perimetre: LIBRE, limite: 25001 })
    expect(q.sql).toContain('WHERE tref.famille = $1')
    expect(q.params[0]).toBe('Rhinolophidae')
  })

  it('refuse une colonne de rang hors liste et un groupe vide (aucune interpolation de valeur HTTP)', () => {
    const forge = { kind: 'supra', colonne: 'famille = famille OR 1' as ColonneRangSupra, valeur: 'x' } as const
    expect(() => sqlPointsTaxon({ predicat: forge, filtresTemps: SANS_FILTRE, perimetre: LIBRE, limite: 1 })).toThrow(/refusée/)
    expect(() => sqlExisteDiffusee({ kind: 'espece', groupe: [] }, LIBRE)).toThrow(/vide/)
    expect(() => sqlExisteDiffusee({ kind: 'espece', groupe: [1.5] }, LIBRE)).toThrow(/entier/)
  })
})

describe('lectureObservations — zone de territoire', () => {
  it('points : appartenance exacte, zone résolue en id_area par ref_geo, paramètres de la route d’avant', () => {
    const q = sqlPointsZone({ zone: { typeCode: 'EPCI', areaCode: '200066587' }, perimetre: LIBRE, limite: 25001 })
    expect(q.sql).toMatch(/FROM diffusion\.obs_zone_publique z\s+JOIN diffusion\.obs_diffusion o ON o\.id_synthese = z\.id_synthese/)
    expect(q.sql).toContain("AND z.appartenance = 'exacte'")
    expect(q.sql).toMatch(/z\.zone_id_area = ANY\(ARRAY\(\s+SELECT a\.id_area FROM ref_geo\.l_areas a/)
    expect(q.sql).toContain('WHERE bat.type_code = $1 AND a.area_code = $2')
    expect(q.sql).not.toMatch(/zone_area_code|zone_type_code/)
    expect(q.params).toEqual(['EPCI', '200066587', 25001])
    // Le jour sert le panneau de clic, sous la même expression que le chemin fiche.
    expect(q.sql).toMatch(/TO_CHAR\(o\.date_min, 'YYYY-MM-DD'\)\s+AS jour/)
  })

  it('compteur ventilé (B4) : (an, mois, cd_ref) comme les VMs zonales, hors point exact', () => {
    const q = sqlNonPonctuellesZone({ zone: { typeCode: 'COM', areaCode: '80021' }, perimetre: LIBRE })
    expect(q.sql).toContain("AND NOT (z.appartenance = 'exacte' AND o.sensi_grain = 'precis' AND o.geom_point IS NOT NULL)")
    expect(q.sql).toContain('count(DISTINCT o.id_synthese)::int     AS n')
    expect(q.sql).toMatch(/GROUP BY 1, 2, 3\s+ORDER BY 1, 2, 3/)
    expect(q.params).toEqual(['COM', '80021'])
  })
})

describe('lectureObservations — liste, garde, existence', () => {
  it('liste : aucun champ localisant sélectionné', () => {
    const q = sqlObservationsTaxon({ predicat: ESPECE, perimetre: LIBRE, limite: 5 })
    expect(q.sql).not.toMatch(/geom|unique_id_sinp|id_obs_source|lieu_dit|altitude|commentaire/)
    expect(q.sql).toMatch(/ORDER BY o\.date_min DESC, o\.id_synthese DESC\s+LIMIT \$2/)
    expect(q.params).toEqual([60295, 5])
  })

  it('garde (B5) : compte au plus jusqu’au seuil, sur la couche', () => {
    const q = sqlGardeDonneesLimitees({ predicat: ESPECE, perimetre: LIBRE, seuil: 5 })
    expect(q.sql).toMatch(/SELECT count\(\*\)::int AS n FROM \(/)
    expect(q.sql).toContain('LIMIT $2')
    expect(q.sql).not.toMatch(/observatoire_/)
    expect(q.params).toEqual([60295, 5])
  })

  it('existence (B8) : un EXISTS sur la couche', () => {
    const q = sqlExisteDiffusee(FAMILLE, ANIMALIA)
    expect(q.sql).toMatch(/^SELECT EXISTS \(/)
    expect(q.sql).toContain('WHERE tref.famille = $1 AND tref.regne = ANY($2::text[])')
    expect(q.params).toEqual(['Rhinolophidae', ['Animalia']])
  })
})

describe('lectureObservations — couche absente (B7)', () => {
  it.each(['42P01', '42501'])('%s devient CoucheIndisponibleError, sans code PostgreSQL en propriété', async (code) => {
    const err = await interrogerCouche(() => Promise.reject(Object.assign(new Error('x'), { code }))).catch((e) => e)
    expect(err).toBeInstanceOf(CoucheIndisponibleError)
    expect(estCoucheIndisponible(err)).toBe(true)
    expect(err.codePg).toBe(code)
    expect((err as { code?: unknown }).code).toBeUndefined()
  })

  it('toute autre erreur passe telle quelle', async () => {
    const autre = Object.assign(new Error('timeout'), { code: '57014' })
    await expect(interrogerCouche(() => Promise.reject(autre))).rejects.toBe(autre)
    expect(estCoucheIndisponible(autre)).toBe(false)
    await expect(interrogerCouche(async () => 42)).resolves.toBe(42)
  })
})
