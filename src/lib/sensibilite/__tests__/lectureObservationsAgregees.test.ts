// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les lecteurs agrégés de l'accesseur (story `backlog-sensibilite-5b`, T2) : calendrier d'une zone,
 * comptes de mailles par grille, non représentées, journalier de repli. SQL attendu, paramètres
 * positionnels, grille hors liste refusée, aucune valeur HTTP interpolée, double jointure.
 * La preuve sur une vraie base est le harnais `scripts/sensibilite/harnais_routes.ts` (AC1, AC3).
 */
import { describe, expect, it } from 'vitest'
import { CODES_GRILLE_MAILLE, type CodeGrilleMaille } from '@/lib/grilleMailles'
import {
  CoucheIndisponibleError,
  interrogerCouche,
  messageNommeLaCouche,
  sqlCalendrierZone,
  sqlComptesMaillesZone,
  sqlJournalierCouche,
  sqlNonRepresenteesMailles,
  type RequeteSql,
} from '../lectureObservations'

const LIBRE = { regnes: [] as string[] }
const ANIMALIA = { regnes: ['Animalia'] }
const ZONE = { typeCode: 'COM', areaCode: "80021'; DROP TABLE x; --" }
const SANS_FILTRE = { mois: [], anneeMin: null, anneeMax: null, annees: [] }

const plusGrandParam = (sql: string) => Math.max(0, ...[...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])))

const toutes = (): [string, RequeteSql][] => [
  ['calendrier obs', sqlCalendrierZone({ zone: ZONE, metrique: 'obs', perimetre: ANIMALIA })],
  ['calendrier especes', sqlCalendrierZone({ zone: ZONE, metrique: 'especes', perimetre: ANIMALIA })],
  ['comptes de mailles', sqlComptesMaillesZone({ zone: ZONE, grille: 'M10', perimetre: ANIMALIA, cdRefs: [1, 2] })],
  ['non représentées', sqlNonRepresenteesMailles({ zone: ZONE, grille: 'M10', perimetre: ANIMALIA, cdRefs: [1, 2] })],
]

describe('lecteurs agrégés : ce qu’ils partagent', () => {
  it.each(toutes())('%s lit obs_zone_publique, jamais la source ni sensi', (_n, q) => {
    expect(q.sql).toContain('diffusion.obs_zone_publique')
    expect(q.sql).not.toMatch(/gn_synthese|cor_area_synthese|sensi\.|ref_nomenclatures/)
  })

  it.each(toutes())('%s : zone résolue par ref_geo puis zone_id_area (index), jamais zone_area_code', (_n, q) => {
    expect(q.sql).toMatch(/\.zone_id_area = ANY\(ARRAY\(\s+SELECT a\.id_area FROM ref_geo\.l_areas a/)
    expect(q.sql).toContain('WHERE bat.type_code = $1 AND a.area_code = $2')
    expect(q.sql).not.toMatch(/zone_area_code\s*=/)
  })

  it.each(toutes())('%s : aucune valeur HTTP interpolée, tout en $N', (_n, q) => {
    expect(q.sql).not.toContain('DROP TABLE')
    expect(q.params.slice(0, 2)).toEqual(['COM', ZONE.areaCode])
    expect(plusGrandParam(q.sql)).toBe(q.params.length)
  })

  it.each(toutes())('%s : périmètre de règnes en dernier paramètre', (_n, q) => {
    expect(q.sql).toMatch(/regne = ANY\(\$\d+::text\[\]\)/)
    expect(q.params.at(-1)).toEqual(['Animalia'])
  })
})

describe('calendrier d’une zone (C3)', () => {
  it('métrique obs : les règles des VMs zonales, sans jointure TaxRef au périmètre libre', () => {
    const q = sqlCalendrierZone({ zone: ZONE, metrique: 'obs', perimetre: LIBRE })
    expect(q.sql).toContain('COUNT(DISTINCT z.id_synthese) AS value')
    expect(q.sql).toContain("AND z.sensi_grain <> 'departement'")
    expect(q.sql).toContain('AND z.date_min IS NOT NULL')
    expect(q.sql).toContain("AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)")
    expect(q.sql).toContain("(z.statut_observation IS NULL OR z.statut_observation <> 'No')")
    expect(q.sql).toContain("(z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))")
    expect(q.sql).toMatch(/GROUP BY z\.date_min::date\s+ORDER BY z\.date_min::date/)
    expect(q.sql).not.toMatch(/taxref/)
    expect(q.params).toEqual(['COM', ZONE.areaCode])
  })

  it('métrique especes : cd_ref_sp sans COALESCE (INV-004), carte jointe sur le taxon de référence', () => {
    const q = sqlCalendrierZone({ zone: ZONE, metrique: 'especes', perimetre: LIBRE })
    expect(q.sql).toContain('COUNT(DISTINCT m.cd_ref_sp) AS value')
    expect(q.sql).toContain('JOIN taxonomie.taxref t ON t.cd_nom = z.cd_nom')
    expect(q.sql).toMatch(/LEFT JOIN \w+\.taxref_species_map m ON m\.cd_ref = t\.cd_ref/)
    expect(q.sql).not.toMatch(/COALESCE\(m\.cd_ref_sp/)
  })

  it('périmètre restreint : jointures du périmètre sur z (1:1), clause en $3', () => {
    const q = sqlCalendrierZone({ zone: ZONE, metrique: 'obs', perimetre: ANIMALIA })
    expect(q.sql).toContain('JOIN taxonomie.taxref pr_t ON pr_t.cd_nom = z.cd_nom')
    expect(q.sql).toContain('AND pr_tref.regne = ANY($3::text[])')
  })

  it('métrique inconnue refusée', () => {
    expect(() => sqlCalendrierZone({ zone: ZONE, metrique: 'x' as 'obs', perimetre: LIBRE })).toThrow(/métrique/)
  })
})

describe('comptes de mailles par grille (C1)', () => {
  it.each(CODES_GRILLE_MAILLE.map((g) => [g]))('grille %s en troisième paramètre positionnel, jamais interpolée', (g) => {
    const q = sqlComptesMaillesZone({ zone: ZONE, grille: g, perimetre: LIBRE })
    expect(q.params).toEqual(['COM', ZONE.areaCode, g])
    expect(q.sql).toContain('g.zone_type_code = $3')
    expect(q.sql).not.toContain(`'${g}'`)
  })

  it('grille hors CODES_GRILLE_MAILLE refusée (comptes et non représentées)', () => {
    const g = "M10' OR 1=1 --" as CodeGrilleMaille
    expect(() => sqlComptesMaillesZone({ zone: ZONE, grille: g, perimetre: LIBRE })).toThrow(/grille/)
    expect(() => sqlNonRepresenteesMailles({ zone: ZONE, grille: 'M3' as CodeGrilleMaille, perimetre: LIBRE })).toThrow(/grille/)
  })

  it('auto-jointure de la couche, compte distinct par cellule, aucune table d’observations', () => {
    const q = sqlComptesMaillesZone({ zone: ZONE, grille: 'M10', perimetre: LIBRE })
    // La grille se cherche observation par observation (`LATERAL … OFFSET 0`, jamais aplati en
    // jointure) : un hash de toute la grille coûterait sur une petite zone d'une grosse base.
    expect(q.sql).toMatch(
      /FROM diffusion\.obs_zone_publique zt\s+CROSS JOIN LATERAL \(\s+SELECT g\.zone_area_code FROM diffusion\.obs_zone_publique g\s+WHERE g\.id_synthese = zt\.id_synthese AND g\.zone_type_code = \$3\s+OFFSET 0\) zm/,
    )
    expect(q.sql).toContain('count(DISTINCT zt.id_synthese)::bigint AS nb_obs')
    expect(q.sql).not.toMatch(/obs_diffusion|taxref/)
  })

  it('sans filtre ni périmètre : aucune jointure TaxRef ; avec cd_refs : double jointure sur zt.cd_nom, filtre sur tref', () => {
    const q = sqlComptesMaillesZone({ zone: ZONE, grille: 'M10', perimetre: LIBRE, cdRefs: [] })
    expect(q.sql).toContain('JOIN taxonomie.taxref t    ON t.cd_nom    = zt.cd_nom')
    expect(q.sql).toContain('JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref')
    expect(q.sql).toContain('AND tref.cd_nom = ANY($4::int[])')
    expect(q.params).toEqual(['COM', ZONE.areaCode, 'M10', []])
  })

  it('filtres temporels : bornes propres et exclusives, set d’années, mois, paires AAAAMM', () => {
    const q = sqlComptesMaillesZone({
      zone: ZONE,
      grille: 'M10',
      perimetre: ANIMALIA,
      filtres: { mois: [5], anneeMin: 2015, anneeMax: 2024, annees: [2016, 2020] },
      dates: ['2020-05', 'n-importe-quoi'],
    })
    expect(q.sql).toContain('AND zt.date_min >= make_date($4, 1, 1)')
    expect(q.sql).toContain('AND zt.date_min <  make_date($5 + 1, 1, 1)')
    expect(q.sql).toContain('AND EXTRACT(YEAR FROM zt.date_min)::int = ANY($6::int[])')
    expect(q.sql).toContain('AND EXTRACT(MONTH FROM zt.date_min)::int = ANY($7::int[])')
    expect(q.sql).toContain('= ANY($8::int[])')
    expect(q.sql).toContain('AND tref.regne = ANY($9::text[])')
    expect(q.params).toEqual(['COM', ZONE.areaCode, 'M10', 2015, 2024, [2016, 2020], [5], [202005], ['Animalia']])
  })

  it('une date mal formée ne pose ni clause ni jointure', () => {
    const q = sqlComptesMaillesZone({ zone: ZONE, grille: 'M10', perimetre: LIBRE, dates: ['2020-5'] })
    expect(q.params).toEqual(['COM', ZONE.areaCode, 'M10'])
  })

  it('un cd_ref non entier est refusé', () => {
    expect(() => sqlComptesMaillesZone({ zone: ZONE, grille: 'M10', perimetre: LIBRE, cdRefs: [1.5] })).toThrow(/entier/)
  })
})

describe('non représentées (C2)', () => {
  it('grain non precis, aucune ligne dans la grille, mêmes filtres que les comptes', () => {
    const comptes = sqlComptesMaillesZone({ zone: ZONE, grille: 'M1', perimetre: ANIMALIA, filtres: { ...SANS_FILTRE, mois: [3] } })
    const q = sqlNonRepresenteesMailles({ zone: ZONE, grille: 'M1', perimetre: ANIMALIA, filtres: { ...SANS_FILTRE, mois: [3] } })
    expect(q.sql).toContain("AND zt.sensi_grain <> 'precis'")
    expect(q.sql).toMatch(/AND NOT EXISTS \(\s+SELECT 1 FROM diffusion\.obs_zone_publique zm\s+WHERE zm\.id_synthese = zt\.id_synthese AND zm\.zone_type_code = \$3\s+OFFSET 0\)/)
    expect(q.sql).toContain('count(DISTINCT zt.id_synthese)::int AS n')
    expect(q.params).toEqual(comptes.params)
  })
})

describe('journalier de repli (C5)', () => {
  it('lit obs_diffusion, double jointure, règles de la VM calendrier_densite', () => {
    const q = sqlJournalierCouche({ predicat: { kind: 'supra', colonne: 'famille', valeur: 'Rhinolophidae' }, perimetre: ANIMALIA })
    expect(q.sql).toMatch(/FROM diffusion\.obs_diffusion o\b/)
    expect(q.sql).toContain('JOIN taxonomie.taxref t    ON t.cd_nom    = o.cd_nom')
    expect(q.sql).toContain('JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref AND tref.cd_nom = o.cd_ref')
    expect(q.sql).toContain('WHERE tref.famille = $1')
    expect(q.sql).toContain('COUNT(*)::bigint                  AS nb_obs')
    expect(q.sql).toContain('AND o.date_min IS NOT NULL AND tref.regne = ANY($2::text[])')
    expect(q.sql).not.toMatch(/date_trunc|statut_|gn_synthese/)
    expect(q.params).toEqual(['Rhinolophidae', ['Animalia']])
  })

  it('espèce et groupe sse=1', () => {
    expect(sqlJournalierCouche({ predicat: { kind: 'espece', groupe: [60295] }, perimetre: LIBRE }).params).toEqual([60295])
    const g = sqlJournalierCouche({ predicat: { kind: 'espece', groupe: [60295, 60296] }, perimetre: LIBRE })
    expect(g.sql).toContain('tref.cd_ref = ANY($1::int[])')
  })
})

describe('couche absente dans une requête mixte (C4)', () => {
  const erreur = (code: string, message: string) => Object.assign(new Error(message), { code })

  it.each([
    ['42P01', 'relation "diffusion.obs_zone_publique" does not exist'],
    ['42501', 'permission denied for schema diffusion'],
    ['42501', 'permission denied for view obs_zone_publique'],
    ['42501', 'permission denied for table obs_diffusion'],
  ])('%s « %s » est la couche', async (code, message) => {
    expect(messageNommeLaCouche(message)).toBe(true)
    const e = await interrogerCouche(() => Promise.reject(erreur(code, message)), { requeteMixte: true }).catch((x) => x)
    expect(e).toBeInstanceOf(CoucheIndisponibleError)
  })

  it.each([
    ['42P01', 'relation "web.geom_simplified" does not exist'],
    ['42P01', 'relation "web.taxref_species_map" does not exist'],
    ['42501', 'permission denied for table taxref_species_map'],
    ['42P01', 'relation "observatoire_diffusion_x" does not exist'],
  ])('%s « %s » n’est pas la couche : erreur d’origine', async (code, message) => {
    expect(messageNommeLaCouche(message)).toBe(false)
    const brute = erreur(code, message)
    await expect(interrogerCouche(() => Promise.reject(brute), { requeteMixte: true })).rejects.toBe(brute)
  })

  it('sans requeteMixte, la règle de la 5a reste : tout 42P01 est la couche', async () => {
    const e = await interrogerCouche(() => Promise.reject(erreur('42P01', 'relation "web.x" does not exist'))).catch((x) => x)
    expect(e).toBeInstanceOf(CoucheIndisponibleError)
  })
})
