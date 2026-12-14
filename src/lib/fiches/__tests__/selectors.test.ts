// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  filterRows,
  filterRowsExcludingAxis,
  filterRowsExcludingYearSelection,
  ficheBaseUniverse,
  deriveKpiFromRows,
  anneeHighlightValue,
  availableYears,
  availableMonths,
  availableTerritoires,
  deriveFiltreSansObservation,
  lignesDistinctesEspece,
  excludeIncompleteYearRows,
  showPartialYearPill,
  YEAR_AXIS_REPS,
  cubeListeRougeDomain,
  cubeStatutReglDomain,
  cubeStatutReglHasVariety,
  cubeSubgroupDomain,
} from '../selectors'
import type { TaxonStatutCubeEspece, TaxonStructureEspece } from '@/types/fiche-taxon'
import { EMPTY_FICHE_FILTERS, reduceFicheFilterEvent } from '../filterEngine'
import { phenoFromRows } from '../crossFilterDerive'
import {
  ficheStatutsCubeToRedListProps,
  ficheStatutsCubeToTreemapProps,
  ficheStatutsCubeToWaffleProps,
} from '../ficheChartAdapters'
import {
  composeTaxonStatutsCube,
  composeTaxonStructureCube,
  type TaxonStatutCubeObsRow,
  type TaxonStatutRow,
  type TaxonStructureRow,
} from '@/lib/taxonStatsQueries'
import type { TerritoireBreakdownRow } from '../territoiresQuery'
import type { FicheFilterState } from '../types'
import { DONNEES_LIMITEES_THRESHOLD } from '@/lib/ficheThresholds'

/**
 * Fabrique de matière agrégée (15-5) — une ligne par
 * `(type_territoire × code_zone × an_obs × mois_obs)`.
 */
function row(p: Partial<TerritoireBreakdownRow> & { nb_obs: number }): TerritoireBreakdownRow {
  return {
    type_territoire: p.type_territoire ?? 'com',
    code_zone: p.code_zone ?? '80001',
    nom_zone: p.nom_zone ?? 'Abbeville',
    an_obs: p.an_obs ?? 2020,
    mois_obs: p.mois_obs ?? 6,
    nb_obs: p.nb_obs,
  }
}

// --- AC1bis — Test invariant RED (écrit en premier) ---

describe('AC1bis — invariant somme/KPI à l\'état non filtré', () => {
  it('sum(filterRows(rows, EMPTY)) === kpi.nb_obs : zéro fuite de lignes (contrat moteur)', () => {
    const rows = [
      row({ code_zone: '80001', an_obs: 2019, mois_obs: 3, nb_obs: 12 }),
      row({ code_zone: '80001', an_obs: 2020, mois_obs: 6, nb_obs: 7 }),
      row({ code_zone: '80021', an_obs: 2020, mois_obs: 6, nb_obs: 5, type_territoire: 'epci', nom_zone: 'CC Ponthieu' }),
    ]
    // kpi.nb_obs vient du hook fetch ; côté moteur, c'est la somme de TOUTE la matière.
    const kpiNbObs = rows.reduce((acc, r) => acc + r.nb_obs, 0) // 24

    const sumNonFiltre = filterRows(rows, EMPTY_FICHE_FILTERS).reduce((acc, r) => acc + r.nb_obs, 0)
    expect(sumNonFiltre).toBe(kpiNbObs)
  })
})

// --- AC2 — filterRows : AND inter-axes / OR intra-axe ---

describe('AC2 — filterRows (AND inter-axes / OR intra-axe)', () => {
  const rows = [
    row({ code_zone: 'A', an_obs: 2019, mois_obs: 3, nb_obs: 10 }),
    row({ code_zone: 'A', an_obs: 2020, mois_obs: 6, nb_obs: 20 }),
    row({ code_zone: 'B', an_obs: 2020, mois_obs: 6, nb_obs: 30 }),
    row({ code_zone: 'B', an_obs: 2021, mois_obs: 9, nb_obs: 40 }),
  ]

  it('état vide → toutes les lignes', () => {
    expect(filterRows(rows, EMPTY_FICHE_FILTERS)).toHaveLength(4)
  })

  it('filtre temporel scalaire (mois 6) → lignes du mois 6 uniquement', () => {
    const out = filterRows(rows, { temporal: 6, geographic: null })
    expect(out.map((r) => r.nb_obs).sort((a, b) => a - b)).toEqual([20, 30])
  })

  it('OR intra-axe temporel (mois 3 OU 9)', () => {
    const out = filterRows(rows, { temporal: [3, 9], geographic: null })
    expect(out.map((r) => r.nb_obs).sort((a, b) => a - b)).toEqual([10, 40])
  })

  it('filtre géographique (code_zone B)', () => {
    const out = filterRows(rows, { temporal: null, geographic: 'B' })
    expect(out.map((r) => r.nb_obs).sort((a, b) => a - b)).toEqual([30, 40])
  })

  it('AND inter-axes (mois 6 ET territoire B)', () => {
    const out = filterRows(rows, { temporal: 6, geographic: 'B' })
    expect(out).toHaveLength(1)
    expect(out[0].nb_obs).toBe(30)
  })

  it('ne mute pas rows (pureté)', () => {
    const snapshot = JSON.parse(JSON.stringify(rows))
    filterRows(rows, { temporal: 6, geographic: 'B' })
    expect(rows).toEqual(snapshot)
  })
})

// --- prep-postEpic15-6 — filterRows : axe année (plage continue, bornes ouvertes par null) ---

describe('AC3 — filterRows axe année (plage an_obs)', () => {
  const rows = [
    row({ code_zone: 'A', an_obs: 2010, mois_obs: 3, nb_obs: 10 }),
    row({ code_zone: 'A', an_obs: 2015, mois_obs: 6, nb_obs: 20 }),
    row({ code_zone: 'B', an_obs: 2020, mois_obs: 6, nb_obs: 30 }),
    row({ code_zone: 'B', an_obs: 2025, mois_obs: 9, nb_obs: 40 }),
  ]

  it('annee null → aucune contrainte (toutes les lignes)', () => {
    expect(filterRows(rows, { temporal: null, geographic: null, annee: null })).toHaveLength(4)
  })

  it('borne min seule (depuis 2015, max ouvert) → an_obs ≥ 2015', () => {
    const out = filterRows(rows, { temporal: null, geographic: null, annee: { min: 2015, max: null } })
    expect(out.map((r) => r.an_obs).sort((a, b) => a - b)).toEqual([2015, 2020, 2025])
  })

  it('borne max seule (jusque 2015, min ouvert) → an_obs ≤ 2015', () => {
    const out = filterRows(rows, { temporal: null, geographic: null, annee: { min: null, max: 2015 } })
    expect(out.map((r) => r.an_obs).sort((a, b) => a - b)).toEqual([2010, 2015])
  })

  it('plage fermée [2015, 2020] → bornes incluses', () => {
    const out = filterRows(rows, { temporal: null, geographic: null, annee: { min: 2015, max: 2020 } })
    expect(out.map((r) => r.an_obs).sort((a, b) => a - b)).toEqual([2015, 2020])
  })

  it('plage ne couvrant aucune ligne → liste vide', () => {
    const out = filterRows(rows, { temporal: null, geographic: null, annee: { min: 2030, max: 2040 } })
    expect(out).toHaveLength(0)
  })

  it('AND inter-axes : année + mois (depuis 2018 ET mois 6)', () => {
    const out = filterRows(rows, { temporal: 6, geographic: null, annee: { min: 2018, max: null } })
    expect(out).toHaveLength(1)
    expect(out[0].nb_obs).toBe(30) // B/2020/mois 6
  })

  it('AND inter-axes : année + territoire (jusque 2020 ET zone B)', () => {
    const out = filterRows(rows, { temporal: null, geographic: 'B', annee: { min: null, max: 2020 } })
    expect(out).toHaveLength(1)
    expect(out[0].nb_obs).toBe(30) // B/2020
  })
})

// --- prep-postepic16-6 AC3 — filterRowsExcludingAxis (exclusion d'axe propre) ---

describe('prep-postepic16-6 AC3 — filterRowsExcludingAxis', () => {
  const rows = [
    row({ code_zone: 'A', an_obs: 2010, mois_obs: 3, nb_obs: 10 }),
    row({ code_zone: 'A', an_obs: 2015, mois_obs: 6, nb_obs: 20 }),
    row({ code_zone: 'B', an_obs: 2020, mois_obs: 6, nb_obs: 30 }),
    row({ code_zone: 'B', an_obs: 2025, mois_obs: 9, nb_obs: 40 }),
  ]

  it("exclut SEULEMENT le prédicat année (garde toutes les années, applique lieu+mois)", () => {
    // annee posée à 2020 + mois 6 + zone B : sans exclusion → 1 ligne (B/2020/6).
    // Avec exclusion de l'axe année → toutes les années de B au mois 6 (ici B/2020/6).
    const state = { temporal: 6 as number, geographic: 'B', annee: { min: 2020, max: 2020 } }
    // Le prédicat année est neutralisé : seules lieu (B) + mois (6) s'appliquent.
    const out = filterRowsExcludingAxis(rows, state, 'annee')
    expect(out.map((r) => r.nb_obs)).toEqual([30]) // B au mois 6 = uniquement 2020
  })

  it("exclusion 'annee' n'effondre pas le graphe quand la zone a plusieurs années", () => {
    const state = { temporal: null, geographic: 'B', annee: { min: 2020, max: 2020 } }
    const out = filterRowsExcludingAxis(rows, state, 'annee')
    // Sans exclusion : seule 2020. Avec exclusion : toutes les années de B (2020 + 2025).
    expect(out.map((r) => r.an_obs).sort((a, b) => a - b)).toEqual([2020, 2025])
  })

  it("exclusion 'mois' applique lieu+année mais garde tous les mois", () => {
    const state = { temporal: 6 as number, geographic: 'A', annee: { min: 2010, max: 2015 } }
    const out = filterRowsExcludingAxis(rows, state, 'mois')
    // lieu A + années [2010,2015], mois neutralisé → A/2010/3 + A/2015/6.
    expect(out.map((r) => r.mois_obs).sort((a, b) => a - b)).toEqual([3, 6])
  })

  it("exclusion 'lieu' applique mois+année mais garde tous les lieux", () => {
    const state = { temporal: 6 as number, geographic: 'A', annee: null }
    const out = filterRowsExcludingAxis(rows, state, 'lieu')
    // mois 6, lieu neutralisé → A/2015/6 + B/2020/6 (toutes zones).
    expect(out.map((r) => r.code_zone).sort()).toEqual(['A', 'B'])
  })
})

// --- prep-postepic16-10 AC4 — filterRows applique BORNE + SET ---

describe('prep-postepic16-10 AC4 — filterRows (borne annee + set selectedAnnees)', () => {
  const rows = [
    row({ an_obs: 2010, nb_obs: 10 }),
    row({ an_obs: 2015, nb_obs: 20 }),
    row({ an_obs: 2020, nb_obs: 30 }),
    row({ an_obs: 2021, nb_obs: 40 }),
  ]

  it('invariant non-régression : selectedAnnees [] ⇒ identique à avant (borne seule)', () => {
    const borneSeule = { temporal: null, geographic: null, annee: { min: 2015, max: null } }
    const avant = filterRows(rows, borneSeule).map((r) => r.an_obs).sort((a, b) => a - b)
    const avecSetVide = filterRows(rows, { ...borneSeule, selectedAnnees: [] })
      .map((r) => r.an_obs).sort((a, b) => a - b)
    expect(avant).toEqual([2015, 2020, 2021])
    expect(avecSetVide).toEqual(avant)
  })

  it('set seul (OR intra-axe, non-contigu) → seules les années cliquées', () => {
    const out = filterRows(rows, { temporal: null, geographic: null, selectedAnnees: [2010, 2021] })
    expect(out.map((r) => r.an_obs).sort((a, b) => a - b)).toEqual([2010, 2021])
  })

  it('borne ET set (AND inter-axes) : borne ≥ 2015 puis set {2010, 2020} → 2020 seul', () => {
    const out = filterRows(rows, {
      temporal: null, geographic: null, annee: { min: 2015, max: null }, selectedAnnees: [2010, 2020],
    })
    // 2010 exclu par la borne (≥2015), 2020 retenu par borne+set.
    expect(out.map((r) => r.an_obs)).toEqual([2020])
  })
})

// --- prep-postepic16-10 AC5 — filterRowsExcludingYearSelection (garde la borne, exclut le set) ---

describe('prep-postepic16-10 AC5 — filterRowsExcludingYearSelection (test (b), corrige écart 1a)', () => {
  const rows = [
    row({ an_obs: 1990, nb_obs: 5 }),
    row({ an_obs: 2005, nb_obs: 10 }),
    row({ an_obs: 2012, nb_obs: 20 }),
    row({ an_obs: 2020, nb_obs: 30 }),
  ]

  // PARAMÉTRIQUE sur les 2 charts d'axe année (espèce re-dérivé) — la base de re-dérivation
  // doit GARDER la borne (« Depuis 2010 ») et EXCLURE le set (sinon 1 seul point) : la data
  // ne repart PAS de 1990. (Avant le fix : filterRowsExcludingAxis(…, 'annee') jetait la borne.)
  it.each(['observationsAnnuelles', 'accumulationObs'])(
    '%s : borne 2010 + set [2012] ⇒ garde années ≥ 2010, exclut le set (pas de 1990/2005)',
    () => {
      const state = { temporal: null, geographic: null, annee: { min: 2010, max: null }, selectedAnnees: [2012] }
      const out = filterRowsExcludingYearSelection(rows, state)
      // Borne ≥ 2010 conservée (2012, 2020) ; set [2012] NEUTRALISÉ (2020 reste présent).
      expect(out.map((r) => r.an_obs).sort((a, b) => a - b)).toEqual([2012, 2020])
    },
  )

  it('borne ouverte des 2 côtés (pas de borne) + set ⇒ toutes les années (set neutralisé)', () => {
    const state = { temporal: null, geographic: null, annee: null, selectedAnnees: [2012] }
    const out = filterRowsExcludingYearSelection(rows, state)
    expect(out.map((r) => r.an_obs).sort((a, b) => a - b)).toEqual([1990, 2005, 2012, 2020])
  })
})

// --- prep-postepic16-6 — ficheBaseUniverse (univers canonique communes) ---

describe('prep-postepic16-6 — ficheBaseUniverse', () => {
  const rows = [
    row({ type_territoire: 'com', code_zone: '80001', nb_obs: 10 }),
    row({ type_territoire: 'epci', code_zone: 'E1', nb_obs: 10 }),
    row({ type_territoire: 'znieff', code_zone: 'Z1', nb_obs: 10 }),
  ]

  it('aucun lieu posé → restreint aux communes (anti double-compte cross-type)', () => {
    const out = ficheBaseUniverse(rows, EMPTY_FICHE_FILTERS)
    expect(out.map((r) => r.type_territoire)).toEqual(['com'])
  })

  it('lieu posé → matière intacte (filterRows épinglera la zone)', () => {
    const out = ficheBaseUniverse(rows, { temporal: null, geographic: 'E1' })
    expect(out).toHaveLength(3)
  })

  it('lieu = tableau vide → traité comme aucun lieu (communes)', () => {
    const out = ficheBaseUniverse(rows, { temporal: null, geographic: [] })
    expect(out.map((r) => r.type_territoire)).toEqual(['com'])
  })
})

// --- prep-postepic16-6 AC1/AC4 — deriveKpiFromRows + invariant anti-drift ---

describe('prep-postepic16-6 AC1/AC4 — deriveKpiFromRows', () => {
  // Matière multi-types. ⚠️ Story comptage 3 (AC22) — RÉÉCRITE, pas affaiblie : elle porte UNE
  // observation à cheval sur deux communes (février 2020, dans 80001 ET 80002). La somme des
  // communes compte 23 rattachements là où il y a 22 observations : c'est ce qui rend l'invariant
  // « filtre vide ⇒ === stats.kpi » VRAI seulement si le KPI lit la matière distincte.
  const rows = [
    row({ type_territoire: 'com', code_zone: '80001', an_obs: 2019, mois_obs: 2, nb_obs: 12 }),
    row({ type_territoire: 'com', code_zone: '80002', an_obs: 2021, mois_obs: 6, nb_obs: 7 }),
    row({ type_territoire: 'com', code_zone: '80001', an_obs: 2020, mois_obs: 2, nb_obs: 3 }),
    row({ type_territoire: 'com', code_zone: '80002', an_obs: 2020, mois_obs: 2, nb_obs: 1 }), // même obs qu'une des 3
    // Lignes NON-communes (mêmes obs ventilées) — NE DOIVENT PAS gonfler le KPI à filtre vide.
    row({ type_territoire: 'epci', code_zone: 'E1', an_obs: 2019, mois_obs: 2, nb_obs: 22 }),
    row({ type_territoire: 'znieff', code_zone: 'Z1', an_obs: 2020, mois_obs: 2, nb_obs: 15 }),
  ]
  // Matière DISTINCTE (`stats.anMois` froid) : une ligne par (an, mois), observations distinctes.
  const distinct = lignesDistinctesEspece({
    kpi: { nb_obs: 22 },
    anMois: [
      { an_obs: 2019, mois_obs: 2, nb_obs: 12 },
      { an_obs: 2020, mois_obs: 2, nb_obs: 3 },
      { an_obs: 2021, mois_obs: 6, nb_obs: 7 },
    ],
  })
  // stats.kpi du chemin FROID : nb_obs = 22 observations distinctes, communes {80001,80002}=2, an 2019..2021.
  const statsKpi = { nb_obs: 22, nb_communes: 2, an_min: 2019, an_max: 2021 }

  it('INVARIANT anti-drift : filtre vide ⇒ champ à champ === stats.kpi (chemin froid)', () => {
    expect(deriveKpiFromRows(rows, EMPTY_FICHE_FILTERS, undefined, distinct)).toEqual(statsKpi)
  })

  it('témoin : sans matière distincte (repli), la somme des communes gonfle (23 ≠ 22)', () => {
    expect(deriveKpiFromRows(rows, EMPTY_FICHE_FILTERS, undefined, null).nb_obs).toBe(23)
  })

  it('clic Février (mois 2) ⇒ nb_obs = observations distinctes de février', () => {
    const kpi = deriveKpiFromRows(rows, { temporal: 2, geographic: null }, undefined, distinct)
    expect(kpi.nb_obs).toBe(15) // 12 (2019) + 3 (2020), pas 16 (la même obs vue dans 2 communes)
    expect(kpi.nb_communes).toBe(2) // 80001 et 80002 ont des rattachements en février
    expect(kpi.an_min).toBe(2019)
    expect(kpi.an_max).toBe(2020)
  })

  it('clic lieu 80002 ⇒ somme sur UNE zone (exacte), matière distincte ignorée', () => {
    expect(deriveKpiFromRows(rows, { temporal: null, geographic: '80002' }, undefined, distinct))
      .toEqual({ nb_obs: 8, nb_communes: 1, an_min: 2020, an_max: 2021 })
  })

  it('matière filtrée vide ⇒ KPI zéro/null (jamais NaN)', () => {
    const kpi = deriveKpiFromRows(rows, { temporal: 12, geographic: null }, undefined, distinct)
    expect(kpi).toEqual({ nb_obs: 0, nb_communes: 0, an_min: null, an_max: null })
  })
})

// --- prep-postepic16-10 AC6 — anneeHighlightValue (surlignage piloté par le SET cliqué) ---

describe('prep-postepic16-10 AC6 — anneeHighlightValue (set, plus la borne)', () => {
  const years = [2018, 2019, 2020, 2021]

  it('set VIDE → null (écart 1b : la borne seule ne peint AUCUN anneau)', () => {
    expect(anneeHighlightValue([], years)).toBeNull()
    expect(anneeHighlightValue(null, years)).toBeNull()
    expect(anneeHighlightValue(undefined, years)).toBeNull()
  })

  it('années cliquées présentes → surlignées (multi non-contigu)', () => {
    expect(anneeHighlightValue([2018, 2021], years)).toEqual([2018, 2021])
  })

  it('intersection avec les années présentes (clic hors rendu ignoré)', () => {
    expect(anneeHighlightValue([2020, 2030], years)).toEqual([2020])
  })

  it('aucune année cliquée présente → null', () => {
    expect(anneeHighlightValue([2030, 2040], years)).toBeNull()
  })
})

// --- AC2 — available* dédup + tri ---

describe('AC2 — availableYears / availableMonths / availableTerritoires (dédup + tri)', () => {
  const rows = [
    row({ code_zone: 'Z2', nom_zone: 'Beauvais', an_obs: 2021, mois_obs: 9, nb_obs: 1 }),
    row({ code_zone: 'Z1', nom_zone: 'Amiens', an_obs: 2019, mois_obs: 3, nb_obs: 1 }),
    row({ code_zone: 'Z1', nom_zone: 'Amiens', an_obs: 2021, mois_obs: 3, nb_obs: 1 }),
    row({ code_zone: 'Z2', nom_zone: 'Beauvais', an_obs: 2019, mois_obs: 9, nb_obs: 1 }),
  ]

  it('availableYears : dédupliquées et triées croissant', () => {
    expect(availableYears(rows)).toEqual([2019, 2021])
  })

  it('availableMonths : dédupliqués et triés croissant', () => {
    expect(availableMonths(rows)).toEqual([3, 9])
  })

  it('availableTerritoires : une entrée par code_zone, triée par nom_zone', () => {
    const t = availableTerritoires(rows)
    expect(t.map((x) => x.code_zone)).toEqual(['Z1', 'Z2'])
    expect(t.map((x) => x.nom_zone)).toEqual(['Amiens', 'Beauvais'])
  })
})

// --- deriveFiltreSansObservation (story backlog-fiche-filtre-sous-seuil) ---

describe('deriveFiltreSansObservation : 0, jamais « sous le seuil »', () => {
  const rows = [
    row({ code_zone: 'GROS', nom_zone: 'Gros', nb_obs: 100 }),
    row({ code_zone: 'RARE', nom_zone: 'Rare', nb_obs: 1 }),
  ]

  it('un territoire à 1 observation (sous le seuil 5) n’est pas vide', () => {
    expect(deriveFiltreSansObservation(rows, { temporal: null, geographic: 'RARE' }, null)).toBe(false)
  })

  it('un filtre qui ne garde aucune ligne est vide', () => {
    expect(deriveFiltreSansObservation(rows, { temporal: [12], geographic: 'RARE' }, null)).toBe(true)
  })

  it('utilise le seuil source unique ficheThresholds (= 5)', () => {
    expect(DONNEES_LIMITEES_THRESHOLD).toBe(5)
  })
})

// --- AC4 — moteur fiche + sélecteurs cohérents ---

describe('AC4 — cohérence reduceFicheFilterEvent ↔ filterRows', () => {
  const rows = [
    row({ code_zone: 'A', mois_obs: 3, nb_obs: 10 }),
    row({ code_zone: 'A', mois_obs: 6, nb_obs: 20 }),
    row({ code_zone: 'B', mois_obs: 6, nb_obs: 30 }),
  ]

  it('un clic temporal puis filterRows restreint au mois', () => {
    const state = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, { axis: 'temporal', value: 6, source: 'test' })
    const out = filterRows(rows, state)
    expect(out.map((r) => r.nb_obs).sort((a, b) => a - b)).toEqual([20, 30])
  })
})

// --- AC-9.4 (story 17-1) — le sélecteur IGNORE `mode` : sortie mode-agnostique ---

describe('AC-9.4 — filterRowsExcludingAxis est mode-agnostique (story 17-1)', () => {
  // Fixture PARTAGÉE : la sortie ne doit dépendre QUE de l'état de filtre, jamais de
  // la déclaration `mode` de l'axe. Le sélecteur n'a aucun paramètre `mode` — il filtre
  // tout `string[]` via `isValueInFilter`, qu'il vienne d'un toggle multi (2 clics) ou
  // d'un futur set exclusif `single` (forme `['valeurX']` produite par `reduceSingle`).
  const rows = [
    row({ code_zone: 'A', an_obs: 2019, mois_obs: 3, nb_obs: 10 }),
    row({ code_zone: 'A', an_obs: 2020, mois_obs: 6, nb_obs: 20 }),
    row({ code_zone: 'B', an_obs: 2020, mois_obs: 6, nb_obs: 30 }),
    row({ code_zone: 'B', an_obs: 2021, mois_obs: 9, nb_obs: 40 }),
  ]

  it('valeur géographique en forme array (1 élément, forme single) filtrée comme tout string[]', () => {
    // `['A']` = la forme qu'un axe `mode:'single'` produirait (cf. reduceSingle).
    // On EXCLUT l'axe `mois` → seul le prédicat géographique s'applique.
    const singleShaped = filterRowsExcludingAxis(rows, { temporal: 6, geographic: ['A'] }, 'mois')
    // Référence : un scalaire 'A' (multi à 1 valeur) doit donner la MÊME sortie.
    const scalarShaped = filterRowsExcludingAxis(rows, { temporal: 6, geographic: 'A' }, 'mois')
    expect(singleShaped.map((r) => r.nb_obs).sort((a, b) => a - b)).toEqual([10, 20])
    expect(singleShaped).toEqual(scalarShaped)
  })

  it("la sortie est identique que l'axe géographique soit « multi » ou « single » (même état)", () => {
    // Deux états IDENTIQUES (`geographic: ['B']`) : peu importe le `mode` déclaré de
    // l'axe, le sélecteur produit le même résultat (il ne lit pas `mode`).
    const out = filterRowsExcludingAxis(rows, { temporal: null, geographic: ['B'] }, 'mois')
    expect(out.map((r) => r.nb_obs).sort((a, b) => a - b)).toEqual([30, 40])
  })
})

// ─── Story 17-5 — axes grain-ligne (taxo single + LR/regl multi) ──────────────

import {
  filterRows as filterRowsGrain,
  ficheTaxoAccessor,
  ficheGroupeAccessor,
  ficheTaxoSubgroupKey,
  makeStatutAccessors,
  deriveTaxonKpiFromRows,
  statutsFromRows,
  especesFromRows,
  buildFicheSpeciesRepr,
  foldEspecesByRepr,
  filteredCdRefs,
  compositionTaxoFromRows,
} from '../selectors'
import { availableAxes } from '@/lib/filterConfig'
import { compteEspeces } from '@/lib/especeComptable'
import type { ObservationFiltrableRow, StatutEspece } from '../observationsFiltrablesQuery'

function obs(p: Partial<ObservationFiltrableRow> & { nom_valide: string; nb_obs: number }): ObservationFiltrableRow {
  return {
    type_territoire: p.type_territoire ?? 'com',
    code_zone: p.code_zone ?? '80001',
    nom_zone: p.nom_zone ?? 'Abbeville',
    an_obs: p.an_obs ?? 2020,
    mois_obs: p.mois_obs ?? 6,
    cd_ref: p.cd_ref ?? '1',
    cd_ref_sp: p.cd_ref_sp, // [20-2b] undefined par défaut = repli gracieux sur cd_ref
    nom_valide: p.nom_valide,
    nom_vern: p.nom_vern ?? null,
    group1_inpn: null,
    group2_inpn: 'Oiseaux',
    ordre: p.ordre ?? 'Passeriformes',
    famille: p.famille ?? 'Laniidae',
    classe: 'Aves',
    phylum: 'Chordata',
    regne: 'Animalia',
    nb_obs: p.nb_obs,
  }
}

const GRAIN_ROWS: ObservationFiltrableRow[] = [
  obs({ cd_ref: '1', nom_valide: 'Lanius collurio', famille: 'Laniidae', mois_obs: 4, nb_obs: 10 }),
  obs({ cd_ref: '2', nom_valide: 'Lanius excubitor', famille: 'Laniidae', mois_obs: 5, nb_obs: 5 }),
  obs({ cd_ref: '3', nom_valide: 'Pica pica', famille: 'Corvidae', mois_obs: 6, nb_obs: 3 }),
]

describe('Story 17-5 — ficheTaxoSubgroupKey (granularité Q4)', () => {
  it('regne→phylum, phylum→classe, classe→ordre, ordre→famille, famille→nom_valide (espèce)', () => {
    expect(ficheTaxoSubgroupKey('regne')).toBe('phylum')
    expect(ficheTaxoSubgroupKey('phylum')).toBe('classe')
    expect(ficheTaxoSubgroupKey('classe')).toBe('ordre')
    expect(ficheTaxoSubgroupKey('ordre')).toBe('famille')
    expect(ficheTaxoSubgroupKey('famille')).toBe('nom_valide')
  })
})

describe('Story 17-5 — filterRows axe taxo (single) sur grain-ligne', () => {
  const taxoAccessor = ficheTaxoAccessor('ordre') // sous-groupe = famille

  it('taxo: [Laniidae] → ne garde que les lignes de la famille (single filtré comme un string[])', () => {
    const out = filterRowsGrain(GRAIN_ROWS, { temporal: null, geographic: null, taxo: ['Laniidae'] }, { taxoAccessor })
    expect(out.map((r) => r.cd_ref).sort()).toEqual(['1', '2'])
  })

  it('taxo null ⇒ aucune contrainte (toutes les lignes)', () => {
    const out = filterRowsGrain(GRAIN_ROWS, { temporal: null, geographic: null, taxo: null }, { taxoAccessor })
    expect(out).toHaveLength(3)
  })

  it('opts absent ⇒ prédicat taxo jamais exécuté (matière Phase 1 byte-identique)', () => {
    const out = filterRowsGrain(GRAIN_ROWS, { temporal: null, geographic: null, taxo: ['Laniidae'] })
    expect(out).toHaveLength(3) // sans taxoAccessor, le prédicat ne s'applique pas
  })
})

describe('Story 17-5 — filterRows LR / réglementaire (multi) via lookup statut', () => {
  const statuts: Record<string, StatutEspece> = {
    '1': { lrCode: 'VU', protege: true, znieff: false },
    '2': { lrCode: 'LC', protege: false, znieff: true },
    '3': { lrCode: 'EN', protege: true, znieff: true },
  }
  const acc = makeStatutAccessors(statuts)

  it('listeRouge: VU → seules les espèces VU', () => {
    const out = filterRowsGrain(GRAIN_ROWS, { temporal: null, geographic: null, listeRouge: 'VU' }, { listeRougeAccessor: acc.listeRouge })
    expect(out.map((r) => r.cd_ref)).toEqual(['1'])
  })

  it('listeRouge multi [VU,EN] → OR intra-axe', () => {
    const out = filterRowsGrain(GRAIN_ROWS, { temporal: null, geographic: null, listeRouge: ['VU', 'EN'] }, { listeRougeAccessor: acc.listeRouge })
    expect(out.map((r) => r.cd_ref).sort()).toEqual(['1', '3'])
  })

  it('statutReglementaire: protege → espèces protégées (intersection de tags)', () => {
    const out = filterRowsGrain(GRAIN_ROWS, { temporal: null, geographic: null, statutReglementaire: 'protege' }, { statutReglementaireAccessor: acc.statutReglementaire })
    expect(out.map((r) => r.cd_ref).sort()).toEqual(['1', '3'])
  })

  it('statutReglementaire: znieff → espèces ZNIEFF déterminantes', () => {
    const out = filterRowsGrain(GRAIN_ROWS, { temporal: null, geographic: null, statutReglementaire: 'znieff' }, { statutReglementaireAccessor: acc.statutReglementaire })
    expect(out.map((r) => r.cd_ref).sort()).toEqual(['2', '3'])
  })
})

describe('Story 17-1 — filterRowsExcludingYearSelection générique + opts sur grain-ligne', () => {
  const taxoAccessor = ficheTaxoAccessor('ordre') // sous-groupe = famille
  const rows: ObservationFiltrableRow[] = [
    obs({ cd_ref: '1', nom_valide: 'Lanius collurio', famille: 'Laniidae', an_obs: 2005, nb_obs: 10 }),
    obs({ cd_ref: '2', nom_valide: 'Lanius excubitor', famille: 'Laniidae', an_obs: 2012, nb_obs: 5 }),
    obs({ cd_ref: '3', nom_valide: 'Pica pica', famille: 'Corvidae', an_obs: 2012, nb_obs: 3 }),
    obs({ cd_ref: '4', nom_valide: 'Lanius senator', famille: 'Laniidae', an_obs: 2020, nb_obs: 7 }),
  ]

  it('applique l\'axe taxo (opts) ET exclut le SET année tout en gardant la borne', () => {
    const state = {
      temporal: null,
      geographic: null,
      annee: { min: 2010, max: null },
      selectedAnnees: [2012],
      taxo: ['Laniidae'],
    }
    const out = filterRowsExcludingYearSelection(rows, state as FicheFilterState, { taxoAccessor })
    // borne ≥ 2010 conservée, set [2012] NEUTRALISÉ (2020 reste), axe taxo Laniidae appliqué
    // (Pica pica 2012 exclu par la famille, pas par l'année).
    expect(out.map((r) => r.cd_ref).sort()).toEqual(['2', '4'])
  })

  it('sans opts (espèce, TerritoireBreakdownRow) ⇒ byte-identique (axes grain jamais exécutés)', () => {
    const state = { temporal: null, geographic: null, annee: null, selectedAnnees: [2012] }
    const out = filterRowsExcludingYearSelection(
      [row({ an_obs: 2005 }), row({ an_obs: 2012 }), row({ an_obs: 2020 })],
      state,
    )
    expect(out.map((r) => r.an_obs).sort((a, b) => a - b)).toEqual([2005, 2012, 2020])
  })
})

describe('AC-9.4 (étendu 17-5) — non-divergence : sélecteur ignore availableAxes ET mode', () => {
  const taxoAccessor = ficheTaxoAccessor('ordre')

  it('filterRowsExcludingAxis(taxo) identique que taxo soit dans availableAxes ou non', () => {
    // availableAxes dépend de la matière (data-driven). Le SÉLECTEUR, lui, applique
    // l'état VERBATIM — il ne consulte jamais availableAxes ni le `mode`.
    const state = { temporal: null, geographic: null, taxo: ['Laniidae'] }
    // Matière où l'axe taxo est ≥2 valeurs (famille présente : Laniidae + Corvidae).
    const richAxes = availableAxes(GRAIN_ROWS, ['taxo'], { taxo: taxoAccessor })
    expect(richAxes).toEqual(['taxo']) // ≥2 sous-groupes
    // Matière où taxo serait mono-valué (1 seule famille) → availableAxes = []
    const monoRows = GRAIN_ROWS.filter((r) => r.famille === 'Laniidae')
    expect(availableAxes(monoRows, ['taxo'], { taxo: taxoAccessor })).toEqual([])
    // …MAIS filterRowsExcludingAxis se comporte pareil dans les deux cas : il exclut
    // l'axe taxo (le neutralise) → renvoie la matière complète, quel que soit availableAxes.
    const a = filterRowsExcludingAxis(GRAIN_ROWS, state, 'taxo', { taxoAccessor })
    const b = filterRowsExcludingAxis(monoRows, state, 'taxo', { taxoAccessor })
    expect(a).toHaveLength(GRAIN_ROWS.length)
    expect(b).toHaveLength(monoRows.length)
  })

  it('un singleton `[Laniidae]` (forme single) est filtré EXACTEMENT comme un string[] multi', () => {
    const taxoAcc = ficheTaxoAccessor('ordre')
    const single = filterRowsGrain(GRAIN_ROWS, { temporal: null, geographic: null, taxo: ['Laniidae'] }, { taxoAccessor: taxoAcc })
    // Même résultat qu'un filtre multi équivalent posé sur le même champ.
    const asMulti = GRAIN_ROWS.filter((r) => r.famille === 'Laniidae')
    expect(single.map((r) => r.cd_ref).sort()).toEqual(asMulti.map((r) => r.cd_ref).sort())
  })
})

// --- Régression bug 3439 — phéno filtrée ANNÉE seule ne doit PAS double-compter cross-VM ---

describe('INVARIANT cross-source — phéno re-dérivée sous filtre ANNÉE seul (bug 3439)', () => {
  // Une même observation (mai 2020) est présente dans 3 couches territoriales qui se
  // recouvrent (com ⊂ epci ⊂ znieff) → l'UNION cross-VM la compte 3×. + une obs pré-2000
  // (mai 1990) côté commune, qui doit être clippée par « Depuis 2000 ».
  const rows: TerritoireBreakdownRow[] = [
    row({ type_territoire: 'com',    code_zone: '80001', an_obs: 2020, mois_obs: 5, nb_obs: 100 }),
    row({ type_territoire: 'epci',   code_zone: 'EPCI1', an_obs: 2020, mois_obs: 5, nb_obs: 100 }),
    row({ type_territoire: 'znieff', code_zone: 'ZN1',   an_obs: 2020, mois_obs: 5, nb_obs: 100 }),
    row({ type_territoire: 'com',    code_zone: '80001', an_obs: 1990, mois_obs: 5, nb_obs: 40 }),
  ]
  // Filtre « Depuis 2000 » SANS lieu posé — exactement le scénario du bug (KPI juste, phéno gonflée).
  const filters: FicheFilterState = { ...EMPTY_FICHE_FILTERS, annee: { min: 2000, max: null } }

  it('Σ phéno === KPI total (univers commune), JAMAIS la somme gonflée de l\'UNION', () => {
    // Composition EXACTE du binding (FicheCrossFilterBindingBase) après correctif :
    const pheno = phenoFromRows(filterRowsExcludingAxis(ficheBaseUniverse(rows, filters), filters, 'mois'))
    const sumPheno = pheno.reduce((acc, p) => acc + p.nb_obs, 0)
    const kpi = deriveKpiFromRows(rows, filters)

    // Vérité commune, post-2000 : mai 2020 = 100 (l'obs 1990 clippée par la borne).
    expect(pheno).toEqual([{ mois_obs: 5, nb_obs: 100 }])
    // Invariant de premier ordre (Σ barres ≤ KPI) — la violation 15065 > 9904 ne peut plus survenir.
    expect(sumPheno).toBe(kpi.nb_obs)
    expect(sumPheno).toBeLessThanOrEqual(kpi.nb_obs)
  })

  it('le garde-fou est `ficheBaseUniverse` : sans lui, l\'UNION double-compterait (×3 ici)', () => {
    // Démonstration du bug d'origine — `rows` brut (sans ficheBaseUniverse) somme les 3 couches.
    const bugPheno = phenoFromRows(filterRowsExcludingAxis(rows, filters, 'mois'))
    expect(bugPheno).toEqual([{ mois_obs: 5, nb_obs: 300 }]) // 100×3 — gonflé, > KPI (régression scellée)
  })
})

// ─── Story 17-2 : deriveTaxonKpiFromRows (KPI taxon re-dérivé du grain-ligne) ──
describe('Story 17-2 — deriveTaxonKpiFromRows (distinct cd_ref / code_zone, opts, A4)', () => {
  const acc = makeStatutAccessors({
    '1': { lrCode: 'VU', protege: true, znieff: false },
    '2': { lrCode: 'LC', protege: false, znieff: true },
    '3': { lrCode: 'EN', protege: true, znieff: true },
  })

  it('distinct cd_ref/code_zone : une espèce vue dans 3 communes ⇒ nb_especes=1, nb_zones=3', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '1', code_zone: '80001', nom_valide: 'Sp1', nb_obs: 4 }),
      obs({ cd_ref: '1', code_zone: '80002', nom_valide: 'Sp1', nb_obs: 6 }),
      obs({ cd_ref: '1', code_zone: '80003', nom_valide: 'Sp1', nb_obs: 2 }),
    ]
    const kpi = deriveTaxonKpiFromRows(rows, EMPTY_FICHE_FILTERS)
    expect(kpi.nb_obs).toBe(12)
    expect(kpi.nb_especes).toBe(1)
    expect(kpi.nb_zones).toBe(3)
  })

  // [20-2b / AC17] Repli sous-espèce → espèce parente (cd_ref_sp).
  //
  // ANCRE-TEST @invariant:INV-004 · @inv-mutation — moitié « COMPTAGE ».
  // (La moitié « attribution de statut » est ancrée sur `statutsFromRows`, plus bas.)
  // Mutation de contrôle : `especes.add(r.cd_ref)` au lieu de `r.cd_ref_sp ?? r.cd_ref` ⇒ rouge.
  it('repli cd_ref_sp : SSES + espèce parente (même cd_ref_sp) ⇒ nb_especes=1 (comptées 1 fois)', () => {
    const rows: ObservationFiltrableRow[] = [
      // Espèce parente (cd_ref 60585) et sa sous-espèce (cd_ref 99999) partagent cd_ref_sp 60585.
      obs({ cd_ref: '60585', cd_ref_sp: '60585', code_zone: '80001', nom_valide: 'Parus major', nb_obs: 10 }),
      obs({ cd_ref: '99999', cd_ref_sp: '60585', code_zone: '80002', nom_valide: 'Parus major xyz', nb_obs: 5 }),
    ]
    const kpi = deriveTaxonKpiFromRows(rows, EMPTY_FICHE_FILTERS)
    expect(kpi.nb_especes).toBe(1) // repliées sur l'espèce parente
    expect(kpi.nb_obs).toBe(15) // observations NON repliées (somme)
    expect(kpi.nb_zones).toBe(2)
  })

  it('repli gracieux : feed SANS cd_ref_sp ⇒ dénombrement retombe sur cd_ref (2 taxons = 2)', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '60585', code_zone: '80001', nom_valide: 'Parus major', nb_obs: 10 }),
      obs({ cd_ref: '99999', code_zone: '80002', nom_valide: 'Parus major xyz', nb_obs: 5 }),
    ]
    // Aucune colonne cd_ref_sp posée par le helper (undefined) → `?? cd_ref` → 2 espèces distinctes.
    const kpi = deriveTaxonKpiFromRows(rows, EMPTY_FICHE_FILTERS)
    expect(kpi.nb_especes).toBe(2)
  })

  it('anti-double-comptage cross-VM (A4) : même obs en com+epci sans lieu posé ⇒ comptée 1× (univers com)', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ type_territoire: 'com', code_zone: '80001', cd_ref: '1', nom_valide: 'Sp1', an_obs: 2019, nb_obs: 10 }),
      obs({ type_territoire: 'com', code_zone: '80002', cd_ref: '2', nom_valide: 'Sp2', an_obs: 2021, nb_obs: 5 }),
      // mêmes obs ventilées dans d'autres VMs — NE DOIVENT PAS gonfler le KPI à filtre vide.
      obs({ type_territoire: 'epci', code_zone: 'E1', cd_ref: '1', nom_valide: 'Sp1', an_obs: 2019, nb_obs: 15 }),
      obs({ type_territoire: 'znieff', code_zone: 'Z1', cd_ref: '2', nom_valide: 'Sp2', an_obs: 2021, nb_obs: 8 }),
    ]
    const kpi = deriveTaxonKpiFromRows(rows, EMPTY_FICHE_FILTERS)
    // restreint à com : nb_obs 10+5=15, nb_especes {1,2}=2, nb_zones {80001,80002}=2.
    expect(kpi).toEqual({ nb_obs: 15, nb_especes: 2, an_min: 2019, an_max: 2021, nb_zones: 2 })
  })

  it('filtre LR via opts.listeRougeAccessor restreint nb_especes', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '1', code_zone: '80001', nom_valide: 'Sp1', nb_obs: 10 }), // VU
      obs({ cd_ref: '2', code_zone: '80002', nom_valide: 'Sp2', nb_obs: 5 }), // LC
      obs({ cd_ref: '3', code_zone: '80003', nom_valide: 'Sp3', nb_obs: 3 }), // EN
    ]
    const kpi = deriveTaxonKpiFromRows(
      rows,
      { ...EMPTY_FICHE_FILTERS, listeRouge: ['VU', 'EN'] },
      { listeRougeAccessor: acc.listeRouge },
    )
    // seules VU(1) + EN(3) → 2 espèces, 2 zones, nb_obs 10+3=13.
    expect(kpi.nb_especes).toBe(2)
    expect(kpi.nb_zones).toBe(2)
    expect(kpi.nb_obs).toBe(13)
  })

  it('intersection de TOUS les axes (pas d\'exclusion d\'axe, AC6) : clic mois restreint le KPI', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '1', code_zone: '80001', nom_valide: 'Sp1', mois_obs: 6, an_obs: 2020, nb_obs: 10 }),
      obs({ cd_ref: '2', code_zone: '80002', nom_valide: 'Sp2', mois_obs: 1, an_obs: 2019, nb_obs: 5 }),
    ]
    const kpi = deriveTaxonKpiFromRows(rows, { ...EMPTY_FICHE_FILTERS, temporal: 6 })
    expect(kpi).toEqual({ nb_obs: 10, nb_especes: 1, an_min: 2020, an_max: 2020, nb_zones: 1 })
  })

  it('matière vide / filtrée vide ⇒ zéros (jamais NaN)', () => {
    expect(deriveTaxonKpiFromRows([], EMPTY_FICHE_FILTERS)).toEqual({
      nb_obs: 0,
      nb_especes: 0,
      an_min: null,
      an_max: null,
      nb_zones: 0,
    })
    const rows: ObservationFiltrableRow[] = [obs({ cd_ref: '1', nom_valide: 'Sp1', mois_obs: 6, nb_obs: 10 })]
    expect(deriveTaxonKpiFromRows(rows, { ...EMPTY_FICHE_FILTERS, temporal: 12 })).toEqual({
      nb_obs: 0,
      nb_especes: 0,
      an_min: null,
      an_max: null,
      nb_zones: 0,
    })
  })
})

// ─── Story 17-2 AC2 : invariant de réconciliation A6 (filet anti-flicker, tolérance ZÉRO) ──
describe('Story 17-2 AC2 — réconciliation deriveTaxonKpiFromRows(∅) === stats.kpi (témoin sous seuil)', () => {
  // Témoin sous seuil (forme spike Phylloscopidae) : matière grain-ligne `com` + lignes d'autres VMs
  // (mêmes obs ventilées). ⚠️ Story comptage 3 (AC22) — RÉÉCRIT : une observation de 4003 (2021)
  // touche DEUX communes (35003 et 35001). La somme des communes compte 451 rattachements pour 450
  // observations : l'invariant n'est vrai que si le KPI lit la matière distincte.
  const temoin: ObservationFiltrableRow[] = [
    obs({ type_territoire: 'com', code_zone: '35001', cd_ref: '4001', nom_valide: 'Phylloscopus collybita', an_obs: 2012, mois_obs: 4, nb_obs: 120 }),
    obs({ type_territoire: 'com', code_zone: '35002', cd_ref: '4001', nom_valide: 'Phylloscopus collybita', an_obs: 2018, mois_obs: 9, nb_obs: 80 }),
    obs({ type_territoire: 'com', code_zone: '35001', cd_ref: '4002', nom_valide: 'Phylloscopus trochilus', an_obs: 2010, mois_obs: 5, nb_obs: 200 }),
    obs({ type_territoire: 'com', code_zone: '35003', cd_ref: '4003', nom_valide: 'Phylloscopus sibilatrix', an_obs: 2021, mois_obs: 6, nb_obs: 50 }),
    obs({ type_territoire: 'com', code_zone: '35001', cd_ref: '4003', nom_valide: 'Phylloscopus sibilatrix', an_obs: 2021, mois_obs: 6, nb_obs: 1 }),
    // mêmes obs ventilées dans d'autres VMs — jamais sommées.
    obs({ type_territoire: 'epci', code_zone: 'E35', cd_ref: '4001', nom_valide: 'Phylloscopus collybita', an_obs: 2012, mois_obs: 4, nb_obs: 200 }),
    obs({ type_territoire: 'znieff', code_zone: 'Z1', cd_ref: '4002', nom_valide: 'Phylloscopus trochilus', an_obs: 2010, mois_obs: 5, nb_obs: 200 }),
  ]
  // Matière DISTINCTE (`/obs-distinctes`) : une ligne par (cd_ref, an, mois), sans zone.
  const distinct: ObservationFiltrableRow[] = [
    obs({ type_territoire: '', code_zone: '', cd_ref: '4001', nom_valide: 'Phylloscopus collybita', an_obs: 2012, mois_obs: 4, nb_obs: 120 }),
    obs({ type_territoire: '', code_zone: '', cd_ref: '4001', nom_valide: 'Phylloscopus collybita', an_obs: 2018, mois_obs: 9, nb_obs: 80 }),
    obs({ type_territoire: '', code_zone: '', cd_ref: '4002', nom_valide: 'Phylloscopus trochilus', an_obs: 2010, mois_obs: 5, nb_obs: 200 }),
    obs({ type_territoire: '', code_zone: '', cd_ref: '4003', nom_valide: 'Phylloscopus sibilatrix', an_obs: 2021, mois_obs: 6, nb_obs: 50 }),
  ]
  // @invariant-unchanged:INV-004 — nb_especes (COUNT(DISTINCT cd_ref_sp)) inchangé sur les deux matières.
  // Vérité du chemin FROID : nb_obs 450 observations distinctes, nb_especes 3, nb_zones
  // {35001,35002,35003}=3, an 2010..2021.
  const statsKpi = { nb_obs: 450, nb_especes: 3, an_min: 2010, an_max: 2021, nb_zones: 3 }

  it('à filtre ∅ : champ par champ === stats.kpi (nb_obs / nb_especes / nb_zones / an_min / an_max)', () => {
    // Miroir du chemin réel du binding : obsFiltrables passés BRUTS (ficheBaseUniverse est
    // appelé en interne par deriveTaxonKpiFromRows — ne pas le pré-appliquer ici).
    const kpi = deriveTaxonKpiFromRows(temoin, EMPTY_FICHE_FILTERS, {}, undefined, distinct)
    expect(kpi.nb_obs).toBe(statsKpi.nb_obs)
    expect(kpi.nb_especes).toBe(statsKpi.nb_especes)
    expect(kpi.nb_zones).toBe(statsKpi.nb_zones)
    expect(kpi.an_min).toBe(statsKpi.an_min)
    expect(kpi.an_max).toBe(statsKpi.an_max)
    // égalité OBJET complète (tolérance zéro sur tout le payload).
    expect(kpi).toEqual(statsKpi)
  })

  it('témoin : sans matière distincte (repli), la somme des communes gonfle (451 ≠ 450)', () => {
    expect(deriveTaxonKpiFromRows(temoin, EMPTY_FICHE_FILTERS, {}, undefined, null).nb_obs).toBe(451)
  })
})

// ─── Story 17-3 : statutsFromRows (distribution statuts re-dérivée du grain-ligne) ──
describe('Story 17-3 — statutsFromRows (espèces distinctes × statutsParEspece, A4/A6/AC3)', () => {
  const statuts: Record<string, StatutEspece> = {
    '1': { lrCode: 'VU', protege: true, znieff: false },
    '2': { lrCode: 'LC', protege: false, znieff: true },
    '3': { lrCode: 'EN', protege: true, znieff: true },
    // cd_ref '4' VOLONTAIREMENT absent (cas réel 15 clés / 16 espèces, spike 17-0).
  }
  const acc = makeStatutAccessors(statuts)
  const grainOpts = { listeRougeAccessor: acc.listeRouge, statutReglementaireAccessor: acc.statutReglementaire }

  it('distinct cd_ref : une espèce vue 3× ⇒ UNE seule entrée', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '1', code_zone: '80001', nom_valide: 'Sp1', mois_obs: 4, nb_obs: 10 }),
      obs({ cd_ref: '1', code_zone: '80002', nom_valide: 'Sp1', mois_obs: 5, nb_obs: 6 }),
      obs({ cd_ref: '1', code_zone: '80003', nom_valide: 'Sp1', mois_obs: 6, nb_obs: 2 }),
    ]
    const out = statutsFromRows(rows, statuts, EMPTY_FICHE_FILTERS)
    expect(out).toEqual([{ cd_ref: '1', group2_inpn: null, lrCode: 'VU', protege: true, znieff: false, annees: [] }])
  })

  // ANCRE-TEST @invariant:INV-004 · @inv-mutation — moitié « ATTRIBUTION DE STATUT ».
  //
  // Miroir EXACT du test de comptage (« repli cd_ref_sp : SSES + espèce parente ⇒ nb_especes=1 »)
  // mais avec l'attente INVERSE : ici les deux taxons restent DEUX entrées, car une sous-espèce
  // peut porter un statut LR distinct de son espèce. La divergence comptage↔statut est VOULUE
  // (20-2b / AC12) — sans cette assertion, l'ancre INV-004 ne couvrirait que sa moitié comptage
  // et un `Set(cd_ref_sp)` dans `statutsFromRows` passerait vert (vérifié par mutation, 22-3).
  //
  // Mutation de contrôle : keyer `statutsFromRows` sur `cd_ref_sp ?? cd_ref` ⇒ rouge.
  it('INV-004 — statut keyé sur cd_ref RÉEL : SSES + espèce parente (même cd_ref_sp) ⇒ 2 entrées, statuts LR non mélangés', () => {
    const statutsSses: Record<string, StatutEspece> = {
      '60585': { lrCode: 'LC', protege: false, znieff: false }, // espèce parente
      '99999': { lrCode: 'EN', protege: true, znieff: true }, // sa sous-espèce, statut PROPRE
    }
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '60585', cd_ref_sp: '60585', nom_valide: 'Parus major', nb_obs: 10 }),
      obs({ cd_ref: '99999', cd_ref_sp: '60585', nom_valide: 'Parus major xyz', nb_obs: 5 }),
    ]
    const out = statutsFromRows(rows, statutsSses, EMPTY_FICHE_FILTERS)
    expect(out.map((e) => e.cd_ref).sort()).toEqual(['60585', '99999'])
    // Les statuts propres survivent ET restent APPARIÉS à leur taxon : replier la clé les aurait
    // fondus en un seul. Deux `.map().sort()` indépendants laisseraient passer une inversion
    // d'attribution (statut de la SSES collé au parent) — d'où l'appariement explicite.
    expect(
      out.map((e) => [e.cd_ref, e.lrCode]).sort((a, b) => a[0]!.localeCompare(b[0]!)),
    ).toEqual([['60585', 'LC'], ['99999', 'EN']])
    expect(out.find((e) => e.cd_ref === '99999')?.protege).toBe(true)
  })

  // Story `backlog-statuts-s4` (T1) — le cube TRANSPORTE `cd_ref_sp`.
  //
  // ⚠️ Ce n'est PAS un assouplissement d'INV-004, c'est sa SECONDE moitié rendue calculable :
  // le cube garde une ligne par `cd_ref` (attribution de statut, test ci-dessus) ET porte
  // désormais de quoi COMPTER des espèces (`especeKey`). Sans ce transport, `cd_ref_sp` valait
  // `undefined` sur toute ligne du cube re-dérivé ⇒ repli gracieux sur `cd_ref` ⇒ tout
  // dénominateur bâti dessus sur-compte les sous-espèces, EN SILENCE (mesuré sur une base réelle :
  // 146 grappes à ≥2 cd_ref observés, dont 56 divergentes en code LR).
  //
  // Mutation de contrôle : retirer `cd_ref_sp` de l'objet produit ⇒ rouge sur la 2ᵉ assertion.
  it('S4/T1 — `cd_ref_sp` propagé ligne à ligne (les TROIS états, jamais `?? cd_ref`)', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '60585', cd_ref_sp: '60585', nom_valide: 'Parus major', nb_obs: 10 }),
      obs({ cd_ref: '99999', cd_ref_sp: '60585', nom_valide: 'Parus major xyz', nb_obs: 5 }),
      obs({ cd_ref: '77777', cd_ref_sp: null, nom_valide: 'Parus (genre)', nb_obs: 2 }), // pas une espèce
      obs({ cd_ref: '4', nom_valide: 'Feed sans la colonne', nb_obs: 1 }), // undefined
    ]
    const out = statutsFromRows(rows, {}, EMPTY_FICHE_FILTERS)
    const parCdRef = Object.fromEntries(out.map((e) => [e.cd_ref, e.cd_ref_sp]))
    expect(parCdRef).toEqual({ '60585': '60585', '99999': '60585', '77777': null, '4': undefined })
    // Le `null` survit comme `null` (non comptable) et l'`undefined` comme `undefined` (repli
    // gracieux) : les confondre est précisément ce qu'INV-004 interdit.
    expect(out.find((e) => e.cd_ref === '77777')!.cd_ref_sp).toBeNull()
    expect(compteEspeces(out)).toBe(2) // {60585 replié, 4 par repli gracieux} — le genre est hors
  })

  it('AC3 — espèce sans entrée statut ⇒ {lrCode:null, protege:false, znieff:false} SANS crash', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '3', nom_valide: 'Sp3', nb_obs: 5 }),
      obs({ cd_ref: '4', nom_valide: 'Sp4-sans-statut', nb_obs: 3 }), // absent de `statuts`
    ]
    const out = statutsFromRows(rows, statuts, EMPTY_FICHE_FILTERS)
    const byRef = Object.fromEntries(out.map((e) => [e.cd_ref, e]))
    expect(byRef['4']).toEqual({ cd_ref: '4', group2_inpn: null, lrCode: null, protege: false, znieff: false, annees: [] })
    // l'adaptateur range lrCode null en « Non évalué » ; ici on vérifie l'AMONT (pas d'undefined).
    expect(byRef['4'].lrCode).toBeNull()
  })

  it('AC5 — anti-double-comptage cross-VM : même espèce en com+epci sans lieu posé ⇒ 1 entrée (univers com)', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ type_territoire: 'com', code_zone: '80001', cd_ref: '1', nom_valide: 'Sp1', nb_obs: 10 }),
      obs({ type_territoire: 'com', code_zone: '80002', cd_ref: '2', nom_valide: 'Sp2', nb_obs: 5 }),
      // mêmes obs ventilées ailleurs — NE doivent PAS introduire de doublon à filtre ∅.
      obs({ type_territoire: 'epci', code_zone: 'E1', cd_ref: '1', nom_valide: 'Sp1', nb_obs: 15 }),
      obs({ type_territoire: 'znieff', code_zone: 'Z1', cd_ref: '2', nom_valide: 'Sp2', nb_obs: 8 }),
    ]
    const out = statutsFromRows(rows, statuts, EMPTY_FICHE_FILTERS)
    expect(out.map((e) => e.cd_ref).sort()).toEqual(['1', '2'])
  })

  it('filtre taxo (opts) restreint l\'ensemble des espèces distinctes', () => {
    const taxoAccessor = ficheTaxoAccessor('ordre') // sous-groupe = famille
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '1', nom_valide: 'Lanius collurio', famille: 'Laniidae', nb_obs: 10 }),
      obs({ cd_ref: '2', nom_valide: 'Lanius excubitor', famille: 'Laniidae', nb_obs: 5 }),
      obs({ cd_ref: '3', nom_valide: 'Pica pica', famille: 'Corvidae', nb_obs: 3 }),
    ]
    const out = statutsFromRows(rows, statuts, { ...EMPTY_FICHE_FILTERS, taxo: ['Laniidae'] }, { taxoAccessor })
    expect(out.map((e) => e.cd_ref).sort()).toEqual(['1', '2'])
  })

  it('filtre LR (opts) RESTREINT la distribution (intersection, comme le KPI)', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '1', nom_valide: 'Sp1', nb_obs: 10 }), // VU
      obs({ cd_ref: '2', nom_valide: 'Sp2', nb_obs: 5 }), // LC
      obs({ cd_ref: '3', nom_valide: 'Sp3', nb_obs: 3 }), // EN
    ]
    const out = statutsFromRows(rows, statuts, { ...EMPTY_FICHE_FILTERS, listeRouge: ['VU', 'EN'] }, grainOpts)
    expect(out.map((e) => e.lrCode).sort()).toEqual(['EN', 'VU'])
  })

  it('matière vide ⇒ []', () => {
    expect(statutsFromRows([], statuts, EMPTY_FICHE_FILTERS)).toEqual([])
  })
})

// ─── Story 17-3 AC2 : réconciliation A6 statutsFromRows(∅) === statutsAgreges (/especes) ──
describe('Story 17-3 AC2 — réconciliation statutsFromRows(∅) === statutsAgreges (témoin sous seuil)', () => {
  // Témoin grain-ligne `com` (4 espèces distinctes) + lignes ventilées ailleurs (exclues par
  // ficheBaseUniverse→com). statutsParEspece couvre 3/4 espèces ('4003' SANS statut → 15/16).
  const temoin: ObservationFiltrableRow[] = [
    obs({ type_territoire: 'com', code_zone: '35001', cd_ref: '4001', nom_valide: 'Phylloscopus collybita', an_obs: 2012, mois_obs: 4, nb_obs: 120 }),
    obs({ type_territoire: 'com', code_zone: '35002', cd_ref: '4001', nom_valide: 'Phylloscopus collybita', an_obs: 2018, mois_obs: 9, nb_obs: 80 }),
    obs({ type_territoire: 'com', code_zone: '35001', cd_ref: '4002', nom_valide: 'Phylloscopus trochilus', an_obs: 2010, mois_obs: 5, nb_obs: 200 }),
    obs({ type_territoire: 'com', code_zone: '35003', cd_ref: '4003', nom_valide: 'Phylloscopus sibilatrix', an_obs: 2021, mois_obs: 6, nb_obs: 50 }),
    obs({ type_territoire: 'com', code_zone: '35002', cd_ref: '4004', nom_valide: 'Phylloscopus bonelli', an_obs: 2015, mois_obs: 7, nb_obs: 30 }),
    // mêmes obs ventilées dans d'autres VMs — exclues par ficheBaseUniverse→com.
    obs({ type_territoire: 'epci', code_zone: 'E35', cd_ref: '4001', nom_valide: 'Phylloscopus collybita', an_obs: 2012, mois_obs: 4, nb_obs: 200 }),
    obs({ type_territoire: 'znieff', code_zone: 'Z1', cd_ref: '4002', nom_valide: 'Phylloscopus trochilus', an_obs: 2010, mois_obs: 5, nb_obs: 200 }),
  ]
  const statutsParEspece: Record<string, StatutEspece> = {
    '4001': { lrCode: 'LC', protege: true, znieff: false },
    '4002': { lrCode: 'VU', protege: true, znieff: true },
    '4004': { lrCode: 'LC', protege: false, znieff: true },
    // '4003' VOLONTAIREMENT absent (espèce sans statut classé, 15/16).
  }
  // Vérité-terrain serveur (computeTaxonStatutsAgreges sur les 4 espèces distinctes `com`) :
  // parCategorie (lrCode non-null) = LC×2 (4001,4004), VU×1 (4002) ; '4003' (null) compte
  // dans nbTotal mais AUCUNE catégorie. nbProtegees = {4001,4002}=2 ; nbZnieff = {4002,4004}=2.
  const statutsAgreges = {
    nbTotal: 4,
    parCategorie: { LC: 2, VU: 1 },
    nbProtegees: 2,
    nbZnieff: 2,
  }

  it('à filtre ∅ : distribution LR (par lrCode) + comptages réglementaires === statutsAgreges (tolérance zéro)', () => {
    // Miroir du chemin réel du binding : obsFiltrables BRUTS (ficheBaseUniverse interne).
    const out = statutsFromRows(temoin, statutsParEspece, EMPTY_FICHE_FILTERS)

    // nbTotal = espèces distinctes (incl. non évaluée 4003).
    expect(out.length).toBe(statutsAgreges.nbTotal)

    // parCategorie : comptage par lrCode NON-NULL (le null '4003' n'ajoute aucune clé).
    const parCategorie: Record<string, number> = {}
    for (const e of out) if (e.lrCode) parCategorie[e.lrCode] = (parCategorie[e.lrCode] ?? 0) + 1
    expect(parCategorie).toEqual(statutsAgreges.parCategorie)

    // comptages réglementaires distincts (espèces).
    expect(out.filter((e) => e.protege).length).toBe(statutsAgreges.nbProtegees)
    expect(out.filter((e) => e.znieff).length).toBe(statutsAgreges.nbZnieff)
  })
})

// ─── Story 18-35 AC3 : invariant « filtre vide ≡ /stats statique » sur un SUPRA SERVI ──
// Re-vérification du follow-up #2 du spike 18-32 (jamais soldé : Columbidae était DÉGRADÉ, donc
// `obsFiltrables=[]` ⇒ rien à projeter). Ici, fixture famille SERVIE (< 60 k) : la re-dérivation
// grain-ligne à FILTRE VIDE, projetée par les 3 adaptateurs (RedList/treemap/waffle), doit
// reproduire À L'IDENTIQUE la distribution du cube `/statuts` statique (`composeTaxonStatutsCube`)
// projeté par les MÊMES adaptateurs. Le risque résiduel n'est PAS la classification (les deux
// sources lisent les mêmes statuts BDC par cd_ref — on dérive donc le lookup DEPUIS le cube pour
// l'isoler) mais la DEDUP distinct-cd_ref + la garde `ficheBaseUniverse→com` (anti double-comptage
// cross-VM, bug 3439) : la fixture inclut volontairement des lignes ventilées en epci/znieff que la
// garde DOIT écarter sans dédoubler la distribution.
describe('Story 18-35 AC3 — statutsFromRows(∅) ≡ composeTaxonStatutsCube via les 3 adaptateurs (supra servi)', () => {
  // Fixture famille SERVIE type Falconidae (cd_ref 186058 = Falco subbuteo) — 4 espèces distinctes,
  // multi-années, dont une SANS statut (186061 → « Non évalué », cas 15/16 spike 17-0).
  const obsRows: TaxonStatutCubeObsRow[] = [
    { cd_ref: '186058', group2_inpn: 'Oiseaux', an_obs: 2012, nb_obs: 40 },
    { cd_ref: '186058', group2_inpn: 'Oiseaux', an_obs: 2019, nb_obs: 22 },
    { cd_ref: '186059', group2_inpn: 'Oiseaux', an_obs: 2015, nb_obs: 18 },
    { cd_ref: '186060', group2_inpn: 'Oiseaux', an_obs: 2018, nb_obs: 9 },
    { cd_ref: '186061', group2_inpn: 'Oiseaux', an_obs: 2020, nb_obs: 4 },
  ]
  const statutRows: TaxonStatutRow[] = [
    { cd_ref: 186058, cd_type_statut: 'LRN', code_statut: 'EN', label_statut: 'En danger', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
    { cd_ref: 186058, cd_type_statut: 'PN', code_statut: 'PN', label_statut: 'Protégée', cd_sig: null, lb_type_statut: 'Protection', regroupement_type: 'Protection' },
    { cd_ref: 186059, cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'Vulnérable', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
    { cd_ref: 186059, cd_type_statut: 'ZDET', code_statut: 'D', label_statut: 'Déterminante', cd_sig: null, lb_type_statut: 'ZNIEFF', regroupement_type: 'ZNIEFF' },
    { cd_ref: 186060, cd_type_statut: 'LRN', code_statut: 'LC', label_statut: 'Préoccupation mineure', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
    // 186061 VOLONTAIREMENT absent → cube le classe {lrCode:null, protege:false, znieff:false}.
  ]
  const cube = composeTaxonStatutsCube(obsRows, statutRows)

  // Lookup grain-ligne (2ᵉ passe `observationsFiltrablesQuery`) — DÉRIVÉ du cube : en prod les deux
  // viennent des MÊMES statuts BDC classés par cd_ref (contrat 17-2), donc s'accordent. On le dérive
  // ici pour ne PAS re-tester `classifyStatuts` (couvert ailleurs) et cibler la dedup/anti-3439.
  const lookup: Record<string, StatutEspece> = Object.fromEntries(
    cube.especes.map((e) => [e.cd_ref, { lrCode: e.lrCode, protege: e.protege, znieff: e.znieff }]),
  )

  // Matière grain-ligne SERVIE — mêmes 4 espèces en `com` (multi-lignes pour exercer la dedup
  // distinct-cd_ref) + lignes ventilées en epci/znieff que `ficheBaseUniverse→com` DOIT écarter.
  const grainRows: ObservationFiltrableRow[] = [
    obs({ type_territoire: 'com', code_zone: '50001', cd_ref: '186058', nom_valide: 'Falco subbuteo', famille: 'Falconidae', an_obs: 2012, mois_obs: 5, nb_obs: 40 }),
    obs({ type_territoire: 'com', code_zone: '50002', cd_ref: '186058', nom_valide: 'Falco subbuteo', famille: 'Falconidae', an_obs: 2019, mois_obs: 7, nb_obs: 22 }),
    obs({ type_territoire: 'com', code_zone: '50001', cd_ref: '186059', nom_valide: 'Falco tinnunculus', famille: 'Falconidae', an_obs: 2015, mois_obs: 6, nb_obs: 18 }),
    obs({ type_territoire: 'com', code_zone: '50003', cd_ref: '186060', nom_valide: 'Falco peregrinus', famille: 'Falconidae', an_obs: 2018, mois_obs: 4, nb_obs: 9 }),
    obs({ type_territoire: 'com', code_zone: '50002', cd_ref: '186061', nom_valide: 'Falco columbarius', famille: 'Falconidae', an_obs: 2020, mois_obs: 9, nb_obs: 4 }),
    // mêmes espèces ventilées dans d'autres VMs — anti double-comptage 3439 (doivent disparaître).
    obs({ type_territoire: 'epci', code_zone: 'E50', cd_ref: '186058', nom_valide: 'Falco subbuteo', famille: 'Falconidae', an_obs: 2012, mois_obs: 5, nb_obs: 99 }),
    obs({ type_territoire: 'znieff', code_zone: 'Z9', cd_ref: '186059', nom_valide: 'Falco tinnunculus', famille: 'Falconidae', an_obs: 2015, mois_obs: 6, nb_obs: 99 }),
  ]

  const derived = statutsFromRows(grainRows, lookup, EMPTY_FICHE_FILTERS)

  it('même ensemble d\'espèces distinctes (com only) que le cube — anti double-comptage 3439', () => {
    expect(derived.map((e) => e.cd_ref).sort()).toEqual(cube.especes.map((e) => e.cd_ref).sort())
  })

  it('listesRouges (RedListBar) byte-identique cube ↔ re-dérive à filtre ∅', () => {
    expect(ficheStatutsCubeToRedListProps(derived)).toEqual(ficheStatutsCubeToRedListProps(cube.especes))
  })

  it('statutsReglementaires (treemap) byte-identique cube ↔ re-dérive à filtre ∅', () => {
    expect(ficheStatutsCubeToTreemapProps(derived)).toEqual(ficheStatutsCubeToTreemapProps(cube.especes))
  })

  it('waffleStatuts byte-identique cube ↔ re-dérive à filtre ∅ (data + total)', () => {
    expect(ficheStatutsCubeToWaffleProps(derived)).toEqual(ficheStatutsCubeToWaffleProps(cube.especes))
  })
})

// ─── Story 18-9 — filterRows axes groupe + taxo drill-down (AC3) ──────────────

/** Fabrique grain-ligne pour les axes injectés (`group2_inpn` + colonnes taxo). */
function obsRow(p: Partial<ObservationFiltrableRow> & { cd_ref: string; group2_inpn: string; nb_obs: number }): ObservationFiltrableRow {
  return {
    type_territoire: p.type_territoire ?? 'com',
    code_zone: p.code_zone ?? '80001',
    nom_zone: p.nom_zone ?? 'Abbeville',
    an_obs: p.an_obs ?? 2020,
    mois_obs: p.mois_obs ?? 6,
    cd_ref: p.cd_ref,
    nom_valide: p.nom_valide ?? null,
    nom_vern: p.nom_vern ?? null,
    group1_inpn: p.group1_inpn ?? null,
    group2_inpn: p.group2_inpn,
    ordre: p.ordre ?? 'Passeriformes',
    famille: p.famille ?? 'Laniidae',
    classe: p.classe ?? 'Aves',
    phylum: p.phylum ?? 'Chordata',
    regne: p.regne ?? 'Animalia',
    nb_obs: p.nb_obs,
  }
}

describe('AC3 — filterRows axe groupe (group2_inpn injecté)', () => {
  const rows: ObservationFiltrableRow[] = [
    obsRow({ cd_ref: '1', group2_inpn: 'Oiseaux', nb_obs: 10 }),
    obsRow({ cd_ref: '2', group2_inpn: 'Insectes', nb_obs: 20 }),
    obsRow({ cd_ref: '3', group2_inpn: 'Mammifères', nb_obs: 30 }),
  ]
  const groupeAccessor = ficheGroupeAccessor()

  it('axe groupe contraint ⇒ ne garde que les lignes du/des groupe(s) (OR intra-axe)', () => {
    const out = filterRows(rows, { temporal: null, geographic: null, groupe: ['Oiseaux', 'Insectes'] }, { groupeAccessor })
    expect(out.map((r) => r.cd_ref).sort()).toEqual(['1', '2'])
  })

  it('groupe scalaire → un seul groupe', () => {
    const out = filterRows(rows, { temporal: null, geographic: null, groupe: 'Mammifères' }, { groupeAccessor })
    expect(out.map((r) => r.cd_ref)).toEqual(['3'])
  })

  it('AND inter-axes : groupe ET mois', () => {
    const mixed: ObservationFiltrableRow[] = [
      obsRow({ cd_ref: '1', group2_inpn: 'Oiseaux', mois_obs: 4, nb_obs: 10 }),
      obsRow({ cd_ref: '1', group2_inpn: 'Oiseaux', mois_obs: 6, nb_obs: 5 }),
      obsRow({ cd_ref: '2', group2_inpn: 'Insectes', mois_obs: 6, nb_obs: 20 }),
    ]
    const out = filterRows(mixed, { temporal: 6, geographic: null, groupe: 'Oiseaux' }, { groupeAccessor })
    expect(out).toHaveLength(1)
    expect(out[0].nb_obs).toBe(5)
  })

  it('axe groupe vide ⇒ matière byte-identique (non-régression A.8)', () => {
    expect(filterRows(rows, { ...EMPTY_FICHE_FILTERS, groupe: null }, { groupeAccessor })).toHaveLength(3)
    expect(filterRows(rows, { ...EMPTY_FICHE_FILTERS, groupe: [] }, { groupeAccessor })).toHaveLength(3)
  })

  it('axe groupe contraint MAIS accesseur absent ⇒ prédicat jamais exécuté (matière identité, parité 17-5)', () => {
    // Phase 1 / fiche espèce : pas de groupeAccessor → l'axe ne se déclenche pas.
    const out = filterRows(rows, { temporal: null, geographic: null, groupe: 'Oiseaux' })
    expect(out).toHaveLength(3)
  })

  it('combiné groupe + taxo drill-down (AND inter-axes)', () => {
    const drill: ObservationFiltrableRow[] = [
      obsRow({ cd_ref: '1', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', nb_obs: 10 }),
      obsRow({ cd_ref: '2', group2_inpn: 'Oiseaux', ordre: 'Anseriformes', nb_obs: 8 }),
      obsRow({ cd_ref: '3', group2_inpn: 'Insectes', ordre: 'Passeriformes', nb_obs: 5 }),
    ]
    const state: FicheFilterState = {
      temporal: null, geographic: null,
      groupe: 'Oiseaux',
      taxo: ['Passeriformes'], taxoCol: 'ordre',
    }
    const out = filterRows(drill, state, { groupeAccessor, taxoAccessor: ficheTaxoAccessor('classe') })
    expect(out.map((r) => r.cd_ref)).toEqual(['1']) // Oiseaux ∩ ordre Passeriformes
  })
})

// ─── Story 18-29 — exclusion « année en cours » + pastille « année partielle » (P16) ───

describe('18-29 — ficheBaseUniverse : exclusion de l\'année en cours (AC3)', () => {
  const CY = 2026
  const rowsCY: TerritoireBreakdownRow[] = [
    row({ code_zone: 'A', an_obs: CY - 1, mois_obs: 6, nb_obs: 10 }),
    row({ code_zone: 'A', an_obs: CY, mois_obs: 3, nb_obs: 7 }),
  ]

  it('T1 — excludeIncompleteYear=true : retire an_obs === currentYear, garde currentYear-1', () => {
    const state: FicheFilterState = { temporal: null, geographic: null, excludeIncompleteYear: true }
    const out = ficheBaseUniverse(rowsCY, state, CY)
    expect(out.map((r) => r.an_obs)).toEqual([CY - 1])
  })

  it('T2 — excludeIncompleteYear=false : conserve an_obs === currentYear', () => {
    const state: FicheFilterState = { temporal: null, geographic: null, excludeIncompleteYear: false }
    const out = ficheBaseUniverse(rowsCY, state, CY)
    expect(out.map((r) => r.an_obs).sort()).toEqual([CY - 1, CY])
  })

  it('T2bis — currentYear absent : aucune exclusion même si flag=true (rétro-compat fixtures pures)', () => {
    const state: FicheFilterState = { temporal: null, geographic: null, excludeIncompleteYear: true }
    expect(ficheBaseUniverse(rowsCY, state).map((r) => r.an_obs).sort()).toEqual([CY - 1, CY])
    // excludeIncompleteYearRows : même source de vérité que le chokepoint
    expect(excludeIncompleteYearRows(rowsCY, state, CY).map((r) => r.an_obs)).toEqual([CY - 1])
    expect(excludeIncompleteYearRows(rowsCY, state).map((r) => r.an_obs).sort()).toEqual([CY - 1, CY])
  })

  it('T3 — exclusion + borne annee.min : les deux s\'appliquent (deux étages P14 intacts)', () => {
    const rows: TerritoireBreakdownRow[] = [
      row({ code_zone: 'A', an_obs: 2018, mois_obs: 6, nb_obs: 3 }),
      row({ code_zone: 'A', an_obs: 2022, mois_obs: 6, nb_obs: 4 }),
      row({ code_zone: 'A', an_obs: CY, mois_obs: 6, nb_obs: 9 }),
    ]
    const state: FicheFilterState = {
      temporal: null, geographic: null, excludeIncompleteYear: true,
      annee: { min: 2020, max: null },
    }
    // ficheBaseUniverse retire CY ; filterRows applique la borne min 2020
    const out = filterRows(ficheBaseUniverse(rows, state, CY), state)
    expect(out.map((r) => r.an_obs)).toEqual([2022])
  })
})

describe('18-29 — showPartialYearPill (AC4/AC7) + polarité (AC2)', () => {
  const CY = 2026
  const displayedWithCY = [2023, 2024, 2025, CY]
  const displayedWithoutCY = [2021, 2022, 2023]
  const coche: FicheFilterState = { temporal: null, geographic: null, excludeIncompleteYear: false }
  const decoche: FicheFilterState = { temporal: null, geographic: null, excludeIncompleteYear: true }

  it('T4 — true pour les reps à axe année quand flag coché + currentYear affichée', () => {
    for (const rep of ['observationsAnnuelles', 'richesseAnnuelle', 'fiche.accumulationObs', 'bumpStatutsLR', 'bumpFamilles', 'areaBumpFamilles', 'evolutionGroupes', 'effortRichesse', 'decouvertesAnnuelles']) {
      expect(showPartialYearPill(rep, coche, displayedWithCY, CY)).toBe(true)
    }
    // YEAR_AXIS_REPS contient exactement ces 9 reps (story 18-29 + correctif bump :
    // `bumpStatutsLR` est un multi-lignes à axe année, parité ZoneDashboards.tsx:291 ;
    // story 18-45 : `bumpFamilles` ; story 18-46 : `areaBumpFamilles` ; story 18-53 :
    // `evolutionGroupes` (stream à axe année) ; story 18-57 : `effortRichesse` (ligne
    // 2 séries à axe année) ; story 18-58 : `decouvertesAnnuelles` (histogramme à axe
    // année) — même axe année, parité capture PO).
    expect([...YEAR_AXIS_REPS].sort()).toEqual(
      ['areaBumpFamilles', 'bumpFamilles', 'bumpStatutsLR', 'decouvertesAnnuelles', 'effortRichesse', 'evolutionGroupes', 'fiche.accumulationObs', 'observationsAnnuelles', 'richesseAnnuelle'],
    )
  })

  it('T5 — false pour phenologie + calendarObs (hors YEAR_AXIS_REPS), quel que soit le flag', () => {
    for (const rep of ['phenologie', 'calendarObs']) {
      expect(showPartialYearPill(rep, coche, displayedWithCY, CY)).toBe(false)
      expect(showPartialYearPill(rep, decoche, displayedWithCY, CY)).toBe(false)
    }
  })

  it('T6 — false quand excludeIncompleteYear=true (année exclue ⇒ rien d\'incomplet montré)', () => {
    expect(showPartialYearPill('observationsAnnuelles', decoche, displayedWithCY, CY)).toBe(false)
  })

  it('T7 — false quand displayedYears n\'inclut pas currentYear (borne max OU pas d\'obs récente)', () => {
    expect(showPartialYearPill('observationsAnnuelles', coche, displayedWithoutCY, CY)).toBe(false)
  })

  it('T8 — polarité de dérivation init = miroir adminSlice (!(show_incomplete_year === true))', () => {
    // show_incomplete_year absent/undefined → excludeIncompleteYear=true → pas de pastille
    expect(!(undefined === true)).toBe(true)
    // show_incomplete_year=true → excludeIncompleteYear=false → pastille possible
    expect(!(true === true)).toBe(false)
    // Garde de sécurité : un état SANS le champ (undefined) ne montre jamais la pastille
    const sansFlag: FicheFilterState = { temporal: null, geographic: null }
    expect(showPartialYearPill('observationsAnnuelles', sansFlag, displayedWithCY, CY)).toBe(false)
  })
})

// ─── Story 18-33 : especesFromRows (liste « Espèces de ce taxon » re-dérivée, bug P0) ──
describe('Story 18-33 — especesFromRows (AC2/AC3 : re-dérive la table, ne ment plus)', () => {
  const statuts: Record<string, StatutEspece> = {
    '1': { lrCode: 'VU', protege: true, znieff: false },
    '2': { lrCode: 'LC', protege: false, znieff: true },
    '3': { lrCode: 'EN', protege: true, znieff: true },
    // cd_ref '4' ABSENT du lookup → projeté en { null, false, false } (AC3, jamais un crash).
  }
  const acc = makeStatutAccessors(statuts)
  // Matière com : 3 espèces sur plusieurs zones/années/mois + une 4ᵉ sans statut.
  const rows: ObservationFiltrableRow[] = [
    obs({ cd_ref: '1', code_zone: '80001', nom_valide: 'Sp1', nom_vern: 'Espèce 1', an_obs: 2019, mois_obs: 4, nb_obs: 10 }),
    obs({ cd_ref: '1', code_zone: '80002', nom_valide: 'Sp1', nom_vern: 'Espèce 1', an_obs: 2021, mois_obs: 6, nb_obs: 6 }),
    obs({ cd_ref: '2', code_zone: '80001', nom_valide: 'Sp2', an_obs: 2020, mois_obs: 5, nb_obs: 5 }),
    obs({ cd_ref: '3', code_zone: '80003', nom_valide: 'Sp3', an_obs: 2021, mois_obs: 6, nb_obs: 3 }),
    obs({ cd_ref: '4', code_zone: '80001', nom_valide: 'Sp4', an_obs: 2020, mois_obs: 6, nb_obs: 20 }),
  ]

  it('AC3 — filtre vide ≡ /stats : GROUP BY cd_ref, SUM(nb_obs), ORDER BY nb_obs DESC puis cd_ref ASC', () => {
    const out = especesFromRows(rows, statuts, EMPTY_FICHE_FILTERS)
    expect(out).toEqual([
      { cd_ref: '4', nom_vern: null, nom_valide: 'Sp4', group2_inpn: 'Oiseaux', nb_obs: 20, lrCode: null, protege: false, znieff: false },
      { cd_ref: '1', nom_vern: 'Espèce 1', nom_valide: 'Sp1', group2_inpn: 'Oiseaux', nb_obs: 16, lrCode: 'VU', protege: true, znieff: false },
      { cd_ref: '2', nom_vern: null, nom_valide: 'Sp2', group2_inpn: 'Oiseaux', nb_obs: 5, lrCode: 'LC', protege: false, znieff: true },
      { cd_ref: '3', nom_vern: null, nom_valide: 'Sp3', group2_inpn: 'Oiseaux', nb_obs: 3, lrCode: 'EN', protege: true, znieff: true },
    ])
  })

  it('AC2 — filtre LR (VU,EN) restreint RÉELLEMENT la liste (plus de mensonge par omission)', () => {
    const out = especesFromRows(
      rows,
      statuts,
      { ...EMPTY_FICHE_FILTERS, listeRouge: ['VU', 'EN'] },
      { listeRougeAccessor: acc.listeRouge },
    )
    expect(out.map((e) => e.cd_ref)).toEqual(['1', '3']) // VU(1) + EN(3), trié nb_obs DESC
  })

  it('AC2 — borne année « Depuis 2021 » restreint la liste + recalcule nb_obs', () => {
    const out = especesFromRows(rows, statuts, { ...EMPTY_FICHE_FILTERS, annee: { min: 2021, max: null } })
    // 2021 : Sp1 (6, sa zone 2019 tombe), Sp3 (3). Sp2/Sp4 (2020) écartées.
    expect(out).toEqual([
      { cd_ref: '1', nom_vern: 'Espèce 1', nom_valide: 'Sp1', group2_inpn: 'Oiseaux', nb_obs: 6, lrCode: 'VU', protege: true, znieff: false },
      { cd_ref: '3', nom_vern: null, nom_valide: 'Sp3', group2_inpn: 'Oiseaux', nb_obs: 3, lrCode: 'EN', protege: true, znieff: true },
    ])
  })

  it('AC3 — anti double-comptage cross-VM : mêmes obs en epci/znieff écartées sans lieu posé', () => {
    const withDups: ObservationFiltrableRow[] = [
      ...rows,
      obs({ type_territoire: 'epci', code_zone: 'E1', cd_ref: '1', nom_valide: 'Sp1', an_obs: 2019, mois_obs: 4, nb_obs: 999 }),
    ]
    const out = especesFromRows(withDups, statuts, EMPTY_FICHE_FILTERS)
    // Sp1 reste à 16 (univers com), la couche epci (999) est écartée par ficheBaseUniverse.
    expect(out.find((e) => e.cd_ref === '1')?.nb_obs).toBe(16)
  })

  it('matière vide / filtre trop étroit ⇒ liste vide (jamais NaN, jamais crash)', () => {
    expect(especesFromRows([], statuts, EMPTY_FICHE_FILTERS)).toEqual([])
    expect(especesFromRows(rows, statuts, { ...EMPTY_FICHE_FILTERS, temporal: 12 })).toEqual([])
  })
})

// ─── Story 20-2c : repli AFFICHAGE liste descendante sur l'espèce (cd_ref_sp) ─────
describe('Story 20-2c — buildFicheSpeciesRepr (représentant, AC1/AC2)', () => {
  it('ES + SSES même espèce → 1 entrée, représentant = ES (971791, l\'espèce préférée)', () => {
    const rows = [
      { cd_ref: '971792', cd_ref_sp: '971791' }, // SSES
      { cd_ref: '971791', cd_ref_sp: '971791' }, // ES
    ]
    const repr = buildFicheSpeciesRepr(rows)
    expect(repr.size).toBe(1)
    expect(repr.get('971791')).toBe('971791')
  })

  it('ordre inverse (ES rencontrée en 1er) → toujours l\'ES représentante', () => {
    const repr = buildFicheSpeciesRepr([
      { cd_ref: '971791', cd_ref_sp: '971791' },
      { cd_ref: '971792', cd_ref_sp: '971791' },
    ])
    expect(repr.get('971791')).toBe('971791')
  })

  it('SSES seule (parent jamais observé) → représentant = SSES', () => {
    const repr = buildFicheSpeciesRepr([{ cd_ref: '971792', cd_ref_sp: '971791' }])
    expect(repr.get('971791')).toBe('971792')
  })

  it('2 SSES d\'une espèce non observée → tie-break min(cd_ref) = 972001 (déterministe, ≡ serveur)', () => {
    // ordres inverses ⇒ même résultat (le min gagne, pas le premier rencontré — divergence vs 20-3)
    expect(buildFicheSpeciesRepr([
      { cd_ref: '972005', cd_ref_sp: '971791' },
      { cd_ref: '972001', cd_ref_sp: '971791' },
    ]).get('971791')).toBe('972001')
    expect(buildFicheSpeciesRepr([
      { cd_ref: '972001', cd_ref_sp: '971791' },
      { cd_ref: '972005', cd_ref_sp: '971791' },
    ]).get('971791')).toBe('972001')
  })

  it('feed SANS cd_ref_sp → repli gracieux identité (sp = cd_ref)', () => {
    const repr = buildFicheSpeciesRepr([{ cd_ref: '42' }, { cd_ref: '43' }])
    expect(repr.get('42')).toBe('42')
    expect(repr.get('43')).toBe('43')
  })
})

describe('Story 20-2c — especesFromRows replié cd_ref_sp (AC3/AC4/AC9)', () => {
  const statuts: Record<string, StatutEspece> = {
    '971791': { lrCode: 'VU', protege: true, znieff: false }, // statut porté par l'ES (représentant)
    '971792': { lrCode: 'EN', protege: false, znieff: false }, // statut de la SSES — NON retenu (repli sur repr)
  }

  it('AC4 — ES + SSES même espèce → 1 ligne (nb_obs sommé), label = binôme ES, statut = statut ES', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '971791', cd_ref_sp: '971791', nom_valide: 'Gomphocerippus brunneus', nom_vern: 'Criquet', nb_obs: 10 }),
      obs({ cd_ref: '971792', cd_ref_sp: '971791', nom_valide: 'Gomphocerippus brunneus brunneus', nom_vern: null, nb_obs: 4 }),
    ]
    const out = especesFromRows(rows, statuts, EMPTY_FICHE_FILTERS)
    expect(out).toEqual([
      { cd_ref: '971791', nom_vern: 'Criquet', nom_valide: 'Gomphocerippus brunneus', group2_inpn: 'Oiseaux', nb_obs: 14, lrCode: 'VU', protege: true, znieff: false },
    ])
  })

  it('SSES seule (parent non observé) → 1 ligne, représentant = SSES (label trinôme toléré), statut de la SSES', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '971792', cd_ref_sp: '971791', nom_valide: 'Gomphocerippus brunneus brunneus', nb_obs: 4 }),
    ]
    const out = especesFromRows(rows, statuts, EMPTY_FICHE_FILTERS)
    expect(out).toEqual([
      { cd_ref: '971792', nom_vern: null, nom_valide: 'Gomphocerippus brunneus brunneus', group2_inpn: 'Oiseaux', nb_obs: 4, lrCode: 'EN', protege: false, znieff: false },
    ])
  })

  it('feed sans cd_ref_sp → comportement IDENTITÉ (N entrées, byte-identique pré-20-2c)', () => {
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '971791', nom_valide: 'Sp A', nb_obs: 10 }),
      obs({ cd_ref: '971792', nom_valide: 'Sp B', nb_obs: 4 }),
    ]
    expect(especesFromRows(rows, {}, EMPTY_FICHE_FILTERS).map((e) => e.cd_ref)).toEqual(['971791', '971792'])
  })

  it('AC9 — parité ordre serveur↔client : tie-break par cd_ref_sp même quand représentant ≠ cd_ref_sp', () => {
    // 2 espèces à nb_obs ÉGAL, parents NON observés → représentants = SSES (≠ cd_ref_sp).
    // Espèce sp=971791 : SSES 972005 (repr min = 972005 car une seule) ; nb_obs 5.
    // Espèce sp=971790 : SSES 972010 (repr = 972010) ; nb_obs 5.
    // Le tri DOIT départager par cd_ref_sp (971790 < 971791), PAS par représentant (972005 < 972010).
    const rows: ObservationFiltrableRow[] = [
      obs({ cd_ref: '972005', cd_ref_sp: '971791', nom_valide: 'B ssp', nb_obs: 5 }),
      obs({ cd_ref: '972010', cd_ref_sp: '971790', nom_valide: 'A ssp', nb_obs: 5 }),
    ]
    const out = especesFromRows(rows, {}, EMPTY_FICHE_FILTERS)
    // Ordre par cd_ref_sp ASC : 971790 (repr 972010) avant 971791 (repr 972005).
    expect(out.map((e) => e.cd_ref)).toEqual(['972010', '972005'])
  })

  it('foldEspecesByRepr : nb_obs sommé sur SSES+ES, sort nb_obs DESC puis cd_ref_sp ASC', () => {
    const rows = [
      { cd_ref: '971792', cd_ref_sp: '971791', nom_vern: null, nom_valide: 'B ssp', group2_inpn: 'G', nb_obs: 4 },
      { cd_ref: '971791', cd_ref_sp: '971791', nom_vern: 'v', nom_valide: 'B', group2_inpn: 'G', nb_obs: 10 },
      { cd_ref: '5', cd_ref_sp: '5', nom_vern: null, nom_valide: 'A', group2_inpn: 'G', nb_obs: 20 },
    ]
    const out = foldEspecesByRepr(rows)
    expect(out).toEqual([
      { cd_ref_sp: '5', cd_ref: '5', nom_vern: null, nom_valide: 'A', group2_inpn: 'G', nb_obs: 20 },
      { cd_ref_sp: '971791', cd_ref: '971791', nom_vern: 'v', nom_valide: 'B', group2_inpn: 'G', nb_obs: 14 },
    ])
  })
})

// ─── Story 18-36 : compositionTaxoFromRows (sunburst/treemap re-dérivés) ──────────
describe('Story 18-36 — compositionTaxoFromRows (AC1/AC3 : recompose l\'arbre, ne ment plus)', () => {
  // Matière com : 3 espèces (cd_ref 1/2/10 — `10` teste l'ordre NUMÉRIQUE vs string) sur
  // plusieurs zones/années/mois (le summing par an_obs doit matcher SUM(nb_obs) SQL).
  const grain: ObservationFiltrableRow[] = [
    obs({ cd_ref: '1', code_zone: '80001', nom_valide: 'Lanius collurio', famille: 'Laniidae', an_obs: 2019, mois_obs: 4, nb_obs: 10 }),
    obs({ cd_ref: '1', code_zone: '80002', nom_valide: 'Lanius collurio', famille: 'Laniidae', an_obs: 2019, mois_obs: 6, nb_obs: 6 }),
    obs({ cd_ref: '1', code_zone: '80001', nom_valide: 'Lanius collurio', famille: 'Laniidae', an_obs: 2021, mois_obs: 5, nb_obs: 4 }),
    obs({ cd_ref: '2', code_zone: '80001', nom_valide: 'Pica pica', famille: 'Corvidae', an_obs: 2020, mois_obs: 6, nb_obs: 5 }),
    obs({ cd_ref: '10', code_zone: '80003', nom_valide: 'Corvus corone', famille: 'Corvidae', an_obs: 2020, mois_obs: 6, nb_obs: 3 }),
  ]

  // Pass-1 SQL (`buildTaxonStructureSql`) ÉQUIVALENT : une ligne par (cd_ref × an_obs), nb sommé,
  // ascendance par MAX, ORDER BY cd_ref::int, an_obs. Source d'équivalence INDÉPENDANTE du sélecteur.
  function s(p: Partial<TaxonStructureRow> & { cd_ref: string; nom_valide: string; famille: string; an_obs: number; nb_obs: number }): TaxonStructureRow {
    return {
      cd_ref: p.cd_ref,
      nom_valide: p.nom_valide,
      nom_vern: p.nom_vern ?? null,
      group2_inpn: 'Oiseaux',
      famille: p.famille,
      ordre: 'Passeriformes',
      classe: 'Aves',
      phylum: 'Chordata',
      regne: 'Animalia',
      an_obs: p.an_obs,
      nb_obs: p.nb_obs,
    }
  }
  const structureRows: TaxonStructureRow[] = [
    s({ cd_ref: '1', nom_valide: 'Lanius collurio', famille: 'Laniidae', an_obs: 2019, nb_obs: 16 }),
    s({ cd_ref: '1', nom_valide: 'Lanius collurio', famille: 'Laniidae', an_obs: 2021, nb_obs: 4 }),
    s({ cd_ref: '2', nom_valide: 'Pica pica', famille: 'Corvidae', an_obs: 2020, nb_obs: 5 }),
    s({ cd_ref: '10', nom_valide: 'Corvus corone', famille: 'Corvidae', an_obs: 2020, nb_obs: 3 }),
  ]

  it('AC3 — filtre vide ≡ composeTaxonStructureCube non filtré (cd_ref, Σ nb_obs, ascendance, ordre)', () => {
    const filtered = filterRows(ficheBaseUniverse(grain, EMPTY_FICHE_FILTERS), EMPTY_FICHE_FILTERS)
    const out = compositionTaxoFromRows(filtered)
    const reference = composeTaxonStructureCube(structureRows, []).especes
    expect(out).toEqual(reference)
    // garde explicite sur l'ordre NUMÉRIQUE (1, 2, 10 — pas l'ordre lexicographique 1, 10, 2).
    expect(out.map((e) => e.cd_ref)).toEqual(['1', '2', '10'])
    // annees triées par an_obs + sommées par an_obs (16 = 10+6 sur la zone 80001/80002 de 2019).
    expect(out[0].annees).toEqual([{ an_obs: 2019, nb_obs: 16 }, { an_obs: 2021, nb_obs: 4 }])
  })

  it('AC2 — borne « Depuis 2021 » RECOMPOSE l\'arbre (Sp1 réduit à 2021, Sp2/Sp10 écartées)', () => {
    const state: FicheFilterState = { ...EMPTY_FICHE_FILTERS, annee: { min: 2021, max: null } }
    const out = compositionTaxoFromRows(filterRows(ficheBaseUniverse(grain, state), state))
    expect(out).toEqual([
      {
        cd_ref: '1', nom_valide: 'Lanius collurio', nom_vern: null, group2_inpn: 'Oiseaux',
        famille: 'Laniidae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia',
        annees: [{ an_obs: 2021, nb_obs: 4 }],
      },
    ])
  })

  it('AC3 — anti double-comptage cross-VM : mêmes obs en epci écartées sans lieu posé', () => {
    const withDup: ObservationFiltrableRow[] = [
      ...grain,
      obs({ type_territoire: 'epci', code_zone: 'E1', cd_ref: '1', nom_valide: 'Lanius collurio', famille: 'Laniidae', an_obs: 2019, mois_obs: 4, nb_obs: 999 }),
    ]
    const out = compositionTaxoFromRows(filterRows(ficheBaseUniverse(withDup, EMPTY_FICHE_FILTERS), EMPTY_FICHE_FILTERS))
    // Sp1/2019 reste à 16 (univers com) : la couche epci (999) est écartée par ficheBaseUniverse.
    expect(out.find((e) => e.cd_ref === '1')?.annees.find((a) => a.an_obs === 2019)?.nb_obs).toBe(16)
  })

  it('sélecteur PUR : ne filtre PAS lui-même (lignes brutes incluses telles quelles)', () => {
    // Appelé SANS filterRows : toutes les lignes sont rollupées (c\'est redriveSurface qui filtre).
    const out = compositionTaxoFromRows(grain)
    expect(out.map((e) => e.cd_ref)).toEqual(['1', '2', '10'])
    expect(compositionTaxoFromRows([])).toEqual([])
  })
})

// ─── Story 18-37 — filteredCdRefs (AC3 anti-divergence carte ↔ table) ─────────

describe('Story 18-37 — filteredCdRefs : accord avec especesFromRows (AC3)', () => {
  const statsVides: Record<string, import('../observationsFiltrablesQuery').StatutEspece> = {}

  it('filtre vide → tous les cd_ref des lignes com présents', () => {
    const cdRefs = filteredCdRefs(GRAIN_ROWS, EMPTY_FICHE_FILTERS, {})
    // GRAIN_ROWS = cd_ref 1,2,3 (tous com par défaut)
    expect(new Set(cdRefs)).toEqual(new Set([1, 2, 3]))
  })

  it('accord avec especesFromRows : même set de cd_ref pour (rows, filters) identiques', () => {
    const filters: FicheFilterState = { ...EMPTY_FICHE_FILTERS, temporal: [4] } // mois 4
    const taxoAccessor = ficheTaxoAccessor('ordre')
    const grainOpts = { taxoAccessor }

    const fromEspeces = especesFromRows(GRAIN_ROWS, statsVides, filters, grainOpts).map((e) => Number(e.cd_ref))
    const fromCdRefs = filteredCdRefs(GRAIN_ROWS, filters, grainOpts)

    expect(new Set(fromCdRefs)).toEqual(new Set(fromEspeces))
  })

  it('filtre LR posé → set restreint aux espèces passant le filtre (accord table)', () => {
    const statuts: Record<string, import('../observationsFiltrablesQuery').StatutEspece> = {
      '1': { lrCode: 'VU', protege: false, znieff: false },
      '2': { lrCode: 'LC', protege: false, znieff: false },
      '3': { lrCode: null, protege: false, znieff: false },
    }
    const { listeRouge: lrAccessor } = makeStatutAccessors(statuts)
    const grainOpts = { listeRougeAccessor: lrAccessor }
    const filters: FicheFilterState = { ...EMPTY_FICHE_FILTERS, listeRouge: ['VU'] }

    const fromCdRefs = filteredCdRefs(GRAIN_ROWS, filters, grainOpts)
    const fromEspeces = especesFromRows(GRAIN_ROWS, statuts, filters, grainOpts).map((e) => Number(e.cd_ref))

    expect(new Set(fromCdRefs)).toEqual(new Set(fromEspeces))
    expect(fromCdRefs).toContain(1)  // VU → passe
    expect(fromCdRefs).not.toContain(2) // LC → ne passe pas
  })

  it('retourne des nombres (pas des strings)', () => {
    const cdRefs = filteredCdRefs(GRAIN_ROWS, EMPTY_FICHE_FILTERS, {})
    cdRefs.forEach((c) => expect(typeof c).toBe('number'))
  })
})

/**
 * Domaines de filtre SOURCÉS DES CUBES (story opt-in #5, AC3) — utilisés en mode dégradé volume +
 * opt-in armé, quand le grain-ligne est sauté et le découpage `/territoires` absent (tooLarge).
 */
describe('cubeListeRougeDomain — codes LR distincts triés par sévérité (story opt-in #5)', () => {
  const cubeEsp = (cd_ref: string, lrCode: string | null): TaxonStatutCubeEspece => ({
    cd_ref, group2_inpn: 'Oiseaux', lrCode, protege: false, znieff: false, annees: [],
  })

  it('dédoublonne et trie par sévérité décroissante (CR > … > LC > … > NE)', () => {
    const especes = [cubeEsp('1', 'LC'), cubeEsp('2', 'VU'), cubeEsp('3', 'LC'), cubeEsp('4', 'CR')]
    expect(cubeListeRougeDomain(especes)).toEqual(['CR', 'VU', 'LC'])
  })

  it('ignore les `lrCode` null', () => {
    const especes = [cubeEsp('1', null), cubeEsp('2', 'EN'), cubeEsp('3', null)]
    expect(cubeListeRougeDomain(especes)).toEqual(['EN'])
  })

  it('cube vide ⇒ []', () => {
    expect(cubeListeRougeDomain([])).toEqual([])
  })
})

describe('cubeStatutReglDomain / cubeStatutReglHasVariety — tags + variété (story opt-in #5)', () => {
  const cubeEsp = (cd_ref: string, protege: boolean, znieff: boolean): TaxonStatutCubeEspece => ({
    cd_ref, group2_inpn: null, lrCode: null, protege, znieff, annees: [],
  })

  it('tags présents dans l’ordre fixe protege→znieff', () => {
    const especes = [cubeEsp('1', false, true), cubeEsp('2', true, false)]
    expect(cubeStatutReglDomain(especes)).toEqual(['protege', 'znieff'])
  })

  it('aucune espèce taggée ⇒ domaine vide', () => {
    expect(cubeStatutReglDomain([cubeEsp('1', false, false)])).toEqual([])
  })

  it('variété TRUE dès ≥2 états distincts (protégé vs aucun)', () => {
    const especes = [cubeEsp('1', true, false), cubeEsp('2', false, false)]
    expect(cubeStatutReglHasVariety(especes)).toBe(true)
  })

  it('variété FALSE si tous les états sont identiques (tous « aucun »)', () => {
    const especes = [cubeEsp('1', false, false), cubeEsp('2', false, false)]
    expect(cubeStatutReglHasVariety(especes)).toBe(false)
  })
})

describe('cubeSubgroupDomain — sous-taxons du cube structure (story opt-in #5)', () => {
  const structEsp = (cd_ref: string, p: Partial<TaxonStructureEspece>): TaxonStructureEspece => ({
    cd_ref, nom_valide: null, nom_vern: null, group2_inpn: null,
    famille: null, ordre: null, classe: null, phylum: null, regne: null, annees: [], ...p,
  })

  it('classe (Aves) → colonne `ordre` : ordres distincts triés (locale fr)', () => {
    const especes = [
      structEsp('1', { ordre: 'Passeriformes' }),
      structEsp('2', { ordre: 'Columbiformes' }),
      structEsp('3', { ordre: 'Passeriformes' }),
    ]
    expect(cubeSubgroupDomain(especes, 'classe')).toEqual(['Columbiformes', 'Passeriformes'])
  })

  it('regne → colonne `phylum`', () => {
    const especes = [structEsp('1', { phylum: 'Chordata' }), structEsp('2', { phylum: 'Arthropoda' })]
    expect(cubeSubgroupDomain(especes, 'regne')).toEqual(['Arthropoda', 'Chordata'])
  })

  it('famille → colonne `nom_valide` (espèce, genre absent des VMs — archi D1)', () => {
    const especes = [structEsp('1', { nom_valide: 'Vulpes vulpes' }), structEsp('2', { nom_valide: 'Canis lupus' })]
    expect(cubeSubgroupDomain(especes, 'famille')).toEqual(['Canis lupus', 'Vulpes vulpes'])
  })

  it('valeurs nulles/vides ignorées ; cube vide ⇒ []', () => {
    expect(cubeSubgroupDomain([structEsp('1', { ordre: null })], 'classe')).toEqual([])
    expect(cubeSubgroupDomain([], 'classe')).toEqual([])
  })
})
