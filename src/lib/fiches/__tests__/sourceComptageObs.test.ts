// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-comptage-obs-distinctes-3-fiches-filtrees` — T1 / T2.
 *
 * ⛔ LA FIXTURE QUI PORTE TOUTE LA STORY : UNE observation dont la géométrie touche DEUX communes.
 * La matière de zone lui donne deux lignes `com` (et une ligne EPCI) ; la matière distincte, une
 * seule. Tant que ces deux matières donnent le même chiffre, un test ne peut pas voir le défaut —
 * c'est pour cela que les fixtures d'avant (une zone par observation) laissaient passer le gonflement.
 */
import { describe, it, expect } from 'vitest'
import {
  sourceComptageObs,
  ficheBaseUniverse,
  deriveKpiFromRows,
  deriveTaxonKpiFromRows,
  deriveFiltreSansObservation,
  especesFromRows,
  filteredCdRefs,
  lignesDistinctesEspece,
  ZONE_ABSENTE,
} from '../selectors'
import { redriveSurface } from '../redriveEngine'
import { annuelFromRows, phenoFromRows } from '../crossFilterDerive'
import { EMPTY_FICHE_FILTERS } from '../filterEngine'
import type { FicheFilterState } from '../types'
import type { TerritoireBreakdownRow } from '../territoiresQuery'
import type { ObservationFiltrableRow } from '../observationsFiltrablesQuery'

const zoneRow = (type: string, code: string, an: number, mois: number, nb: number): TerritoireBreakdownRow => ({
  type_territoire: type, code_zone: code, nom_zone: code, an_obs: an, mois_obs: mois, nb_obs: nb,
})
const distinctRow = (an: number, mois: number, nb: number): TerritoireBreakdownRow => ({
  type_territoire: ZONE_ABSENTE, code_zone: ZONE_ABSENTE, nom_zone: ZONE_ABSENTE, an_obs: an, mois_obs: mois, nb_obs: nb,
})

/** 1 observation (2020, mai) à cheval sur les communes A et B, + 1 observation (2015, juin) sur A seule. */
const ZONE: TerritoireBreakdownRow[] = [
  zoneRow('com', 'A', 2020, 5, 1),
  zoneRow('com', 'B', 2020, 5, 1),
  zoneRow('epci', 'E', 2020, 5, 1),
  zoneRow('com', 'A', 2015, 6, 1),
  zoneRow('epci', 'E', 2015, 6, 1),
]
const DISTINCT: TerritoireBreakdownRow[] = [distinctRow(2020, 5, 1), distinctRow(2015, 6, 1)]

const f = (patch: Partial<FicheFilterState>): FicheFilterState => ({ ...EMPTY_FICHE_FILTERS, ...patch })
const DEPUIS_2016 = f({ annee: { min: 2016, max: null } })
const LIEU_B = f({ geographic: 'B' })

describe('T2 — sourceComptageObs : la décision ne dépend que du lieu', () => {
  it('aucun lieu ⇒ distinct ; un lieu ⇒ zone_unique', () => {
    expect(sourceComptageObs(EMPTY_FICHE_FILTERS)).toBe('distinct')
    expect(sourceComptageObs(f({ geographic: [] }))).toBe('distinct')
    expect(sourceComptageObs(LIEU_B)).toBe('zone_unique')
    expect(sourceComptageObs(f({ geographic: ['B'] }))).toBe('zone_unique')
  })

  it('les autres axes ne changent pas la source (mois, année, groupe, LR)', () => {
    expect(sourceComptageObs(f({ temporal: 5, annee: { min: 2000, max: null }, groupe: 'Oiseaux', listeRouge: 'VU' }))).toBe('distinct')
  })

  it('ficheBaseUniverse sans lieu rend la matière distincte ; avec lieu, les lignes de zone', () => {
    expect(ficheBaseUniverse(ZONE, EMPTY_FICHE_FILTERS, undefined, DISTINCT)).toBe(DISTINCT)
    expect(ficheBaseUniverse(ZONE, LIEU_B, undefined, DISTINCT)).toBe(ZONE)
  })

  it('matière distincte absente (null) ⇒ repli sur les communes, comportement d’avant la story', () => {
    expect(ficheBaseUniverse(ZONE, EMPTY_FICHE_FILTERS, undefined, null)).toEqual(ZONE.filter((r) => r.type_territoire === 'com'))
  })

  it('l’exclusion de l’année en cours s’applique aussi à la matière distincte', () => {
    const state = f({ excludeIncompleteYear: true })
    expect(ficheBaseUniverse(ZONE, state, 2020, DISTINCT)).toEqual([distinctRow(2015, 6, 1)])
  })
})

describe('T1 — une observation sur deux communes compte UNE fois', () => {
  it('KPI espèce filtré sans lieu : nb_obs = 1 (et non 2), nb_communes = 2', () => {
    const kpi = deriveKpiFromRows(ZONE, DEPUIS_2016, undefined, DISTINCT)
    expect(kpi.nb_obs).toBe(1)
    expect(kpi.nb_communes).toBe(2)
    expect(kpi).toEqual({ nb_obs: 1, nb_communes: 2, an_min: 2020, an_max: 2020 })
  })

  it('témoin : l’ancien calcul (sans matière distincte) comptait 2', () => {
    expect(deriveKpiFromRows(ZONE, DEPUIS_2016, undefined, null).nb_obs).toBe(2)
  })

  it('KPI avec lieu : somme sur UNE zone, inchangée', () => {
    expect(deriveKpiFromRows(ZONE, LIEU_B, undefined, DISTINCT)).toEqual({ nb_obs: 1, nb_communes: 1, an_min: 2020, an_max: 2020 })
    expect(deriveKpiFromRows(ZONE, f({ geographic: 'A' }), undefined, DISTINCT)).toEqual({ nb_obs: 2, nb_communes: 1, an_min: 2015, an_max: 2020 })
  })

  it('séries au point : annuel et phéno = 1 par point', () => {
    const annuel = redriveSurface(ZONE, EMPTY_FICHE_FILTERS, annuelFromRows, { distinct: DISTINCT, excludeYearSelection: true })
    expect(annuel).toEqual([{ an_obs: 2015, nb_obs: 1 }, { an_obs: 2020, nb_obs: 1 }])
    const pheno = redriveSurface(ZONE, f({ temporal: 5 }), phenoFromRows, { distinct: DISTINCT, excludeAxis: 'mois' })
    expect(pheno).toEqual([{ mois_obs: 5, nb_obs: 1 }, { mois_obs: 6, nb_obs: 1 }])
  })

  it('filtre neutre (couvre toute la plage) ⇒ exactement le chemin froid', () => {
    const froid = { nb_obs: 2, nb_communes: 2, an_min: 2015, an_max: 2020 }
    expect(deriveKpiFromRows(ZONE, f({ annee: { min: 1900, max: null } }), undefined, DISTINCT)).toEqual(froid)
  })

  it('monotonie : élargir la borne ne fait jamais baisser le KPI', () => {
    const v2020 = deriveKpiFromRows(ZONE, f({ annee: { min: 2020, max: null } }), undefined, DISTINCT).nb_obs
    const v2010 = deriveKpiFromRows(ZONE, f({ annee: { min: 2010, max: null } }), undefined, DISTINCT).nb_obs
    const vTout = deriveKpiFromRows(ZONE, EMPTY_FICHE_FILTERS, undefined, DISTINCT).nb_obs
    expect(v2020).toBeLessThanOrEqual(v2010)
    expect(v2010).toBeLessThanOrEqual(vTout)
  })

  it('filtre sans observation : lit la source choisie par le lieu', () => {
    // Sans lieu, la matière distincte : la source ne porte aucune ligne en 2015, la zone si.
    expect(deriveFiltreSansObservation(ZONE, f({ selectedAnnees: [2015] }), [distinctRow(2020, 5, 1)])).toBe(true)
    expect(deriveFiltreSansObservation(ZONE, f({ temporal: [5, 6] }), DISTINCT)).toBe(false)
    // Lieu B : ses seules lignes sont de 2020.
    expect(deriveFiltreSansObservation(ZONE, f({ geographic: 'B', selectedAnnees: [2015] }), DISTINCT)).toBe(true)
    expect(deriveFiltreSansObservation(ZONE, f({ geographic: 'B', selectedAnnees: [2020] }), DISTINCT)).toBe(false)
  })
})

describe('T1 — fiche taxon : même règle sur le grain-ligne', () => {
  const obs = (type: string, code: string, cd: string, an: number, nb: number): ObservationFiltrableRow => ({
    type_territoire: type, code_zone: code, nom_zone: code, an_obs: an, mois_obs: 5, cd_ref: cd, cd_ref_sp: cd,
    nom_valide: `sp ${cd}`, nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux', ordre: null, famille: 'F',
    classe: 'Aves', phylum: null, regne: 'Animalia', nb_obs: nb,
  })
  const Z = [obs('com', 'A', '1', 2020, 1), obs('com', 'B', '1', 2020, 1), obs('com', 'A', '2', 2020, 3)]
  const D = [obs(ZONE_ABSENTE, ZONE_ABSENTE, '1', 2020, 1), obs(ZONE_ABSENTE, ZONE_ABSENTE, '2', 2020, 3)]

  it('KPI taxon : nb_obs sur la source, nb_zones sur les zones, nb_especes inchangé', () => {
    const kpi = deriveTaxonKpiFromRows(Z, f({ annee: { min: 2000, max: null } }), {}, undefined, D)
    expect(kpi).toEqual({ nb_obs: 4, nb_especes: 2, nb_zones: 2, an_min: 2020, an_max: 2020 })
    expect(deriveTaxonKpiFromRows(Z, f({ annee: { min: 2000, max: null } }), {}, undefined, null).nb_obs).toBe(5)
  })

  it('tableau fiche.especes : nb_obs par espèce depuis la source', () => {
    const liste = especesFromRows(Z, {}, f({ annee: { min: 2000, max: null } }), {}, undefined, D)
    expect(liste.map((e) => [e.cd_ref, e.nb_obs])).toEqual([['2', 3], ['1', 1]])
  })

  it('ensembles de cd_ref (carte) : identiques quelle que soit la matière', () => {
    expect(filteredCdRefs(Z, EMPTY_FICHE_FILTERS).sort()).toEqual([1, 2])
  })
})

describe('lignesDistinctesEspece — la matière distincte de la fiche espèce vient de stats.anMois', () => {
  it('projette anMois en lignes sans zone', () => {
    expect(lignesDistinctesEspece({ kpi: { nb_obs: 3 }, anMois: [{ an_obs: 2020, mois_obs: 5, nb_obs: 3 }] }))
      .toEqual([distinctRow(2020, 5, 3)])
  })

  it('champ absent ⇒ null (repli), jamais un tableau vide qui afficherait 0', () => {
    expect(lignesDistinctesEspece({ kpi: { nb_obs: 3 } })).toBeNull()
    expect(lignesDistinctesEspece({ kpi: { nb_obs: 3 }, anMois: [] })).toBeNull()
  })

  it('espèce sans observation et anMois vide ⇒ tableau vide légitime', () => {
    expect(lignesDistinctesEspece({ kpi: { nb_obs: 0 }, anMois: [] })).toEqual([])
  })
})
