// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du REROUTAGE des cartes « grain disponible » TAXON vers le moteur `redriveSurface`
 * (story 18-34 — annuels / richesse / accumulation / KPI).
 *
 * Structure TDD du refactor (ordre non négociable, modèle 18-33) :
 *  - §T1 (FILET ISO, AC4) : fige la composition annuelle/richesse/KPI ACTUELLE (inline dans
 *    `FicheTaxonCrossFilterBinding`) en valeurs golden. VERT sur le code actuel AVANT toute
 *    extension/reroutage — c'est le filet qui prouve que le moteur ne régresse pas.
 *  - §T2 (AC1/AC2/AC3) : prouve que `redriveSurface(...)` (moteur étendu) produit EXACTEMENT
 *    la composition inline (et donc les golden). ROUGE si le moteur diverge.
 *  - §T3 (AC5) : invariant « filtre vide ≡ /stats statique » par surface re-routée.
 */
import { describe, it, expect } from 'vitest'
import {
  filterRows,
  filterRowsExcludingYearSelection,
  ficheBaseUniverse,
  deriveTaxonKpiFromRows,
  taxonKpiFromRows,
  makeStatutAccessors,
  type FicheGrainPredicateOpts,
} from '../selectors'
import { annuelFromRows, richesseFromRows } from '../crossFilterDerive'
import { redriveSurface } from '../redriveEngine'
import { EMPTY_FICHE_FILTERS } from '../filterEngine'
import type { ObservationFiltrableRow, StatutEspece } from '../observationsFiltrablesQuery'
import type { FicheFilterState } from '../types'
import type { TaxonStatsKpi } from '@/types/fiche-taxon'

function obs(p: Partial<ObservationFiltrableRow> & { nom_valide: string; nb_obs: number }): ObservationFiltrableRow {
  return {
    type_territoire: p.type_territoire ?? 'com',
    code_zone: p.code_zone ?? '80001',
    nom_zone: p.nom_zone ?? 'Abbeville',
    an_obs: p.an_obs ?? 2020,
    mois_obs: p.mois_obs ?? 6,
    cd_ref: p.cd_ref ?? '1',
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

// Lookup statut pour l'axe LR (cd_ref '1' VU, '2' LC, '3' EN).
const STATUTS: Record<string, StatutEspece> = {
  '1': { lrCode: 'VU', protege: true, znieff: false },
  '2': { lrCode: 'LC', protege: false, znieff: true },
  '3': { lrCode: 'EN', protege: true, znieff: true },
}
const GRAIN_OPTS: FicheGrainPredicateOpts<ObservationFiltrableRow> = {
  listeRougeAccessor: makeStatutAccessors(STATUTS).listeRouge,
}

// Matière grain-ligne : com (univers serveur) + une couche epci dupliquée (écartée par
// `ficheBaseUniverse` sans lieu posé — anti double-comptage cross-VM, bug 3439).
const ROWS: ObservationFiltrableRow[] = [
  obs({ cd_ref: '1', code_zone: '80001', nom_valide: 'Sp1', an_obs: 2019, mois_obs: 3, nb_obs: 12 }),
  obs({ cd_ref: '1', code_zone: '80001', nom_valide: 'Sp1', an_obs: 2020, mois_obs: 4, nb_obs: 9 }),
  obs({ cd_ref: '2', code_zone: '80001', nom_valide: 'Sp2', an_obs: 2020, mois_obs: 6, nb_obs: 7 }),
  obs({ cd_ref: '2', code_zone: '80002', nom_valide: 'Sp2', an_obs: 2020, mois_obs: 6, nb_obs: 5 }),
  obs({ cd_ref: '3', code_zone: '80001', nom_valide: 'Sp3', an_obs: 2021, mois_obs: 6, nb_obs: 4 }),
  // couche cross-VM dupliquée — gonflerait l'annuel/KPI sans ficheBaseUniverse.
  obs({ type_territoire: 'epci', code_zone: 'E1', cd_ref: '1', nom_valide: 'Sp1', an_obs: 2020, mois_obs: 6, nb_obs: 100 }),
]

/**
 * Compositions LEGACY — copie LITTÉRALE de l'inline `FicheTaxonCrossFilterBinding`
 * (`annuelDerive` [l.248-255] + `kpiDerive` [l.285]) AVANT reroutage. Références d'iso-comportement.
 */
function legacyAnnuelBase(filters: FicheFilterState, currentYear?: number) {
  return filterRowsExcludingYearSelection(
    ficheBaseUniverse(ROWS, filters, currentYear),
    filters,
    GRAIN_OPTS,
  )
}
const legacyAnnuel = (filters: FicheFilterState, currentYear?: number) =>
  annuelFromRows(legacyAnnuelBase(filters, currentYear))
const legacyRichesse = (filters: FicheFilterState, currentYear?: number) =>
  richesseFromRows(legacyAnnuelBase(filters, currentYear))
const legacyKpi = (filters: FicheFilterState, currentYear?: number): TaxonStatsKpi =>
  deriveTaxonKpiFromRows(ROWS, filters, GRAIN_OPTS, currentYear)

// Scénarios couvrant : borne seule / borne+mois+lieu / set année + flag année-en-cours / axe LR.
const SCENARIOS: Array<{
  nom: string
  filters: FicheFilterState
  currentYear?: number
  annuel: { an_obs: number; nb_obs: number }[]
  richesse: { an_obs: number; nb_especes: number }[]
  kpi: TaxonStatsKpi
}> = [
  {
    nom: 'borne année « Depuis 2020 » seule (univers com, epci écarté)',
    filters: { ...EMPTY_FICHE_FILTERS, annee: { min: 2020, max: null }, excludeIncompleteYear: false },
    annuel: [
      { an_obs: 2020, nb_obs: 21 }, // 9 + 7 + 5
      { an_obs: 2021, nb_obs: 4 },
    ],
    richesse: [
      { an_obs: 2020, nb_especes: 2 }, // {1,2}
      { an_obs: 2021, nb_especes: 1 }, // {3}
    ],
    kpi: { nb_obs: 25, nb_especes: 3, an_min: 2020, an_max: 2021, nb_zones: 2 },
  },
  {
    nom: 'borne année + mois 6 + lieu 80001 (intersection annuel ≡ KPI, set vide)',
    filters: {
      ...EMPTY_FICHE_FILTERS,
      annee: { min: 2020, max: null },
      temporal: 6,
      geographic: '80001',
      excludeIncompleteYear: false,
    },
    annuel: [
      { an_obs: 2020, nb_obs: 7 },
      { an_obs: 2021, nb_obs: 4 },
    ],
    richesse: [
      { an_obs: 2020, nb_especes: 1 }, // {2}
      { an_obs: 2021, nb_especes: 1 }, // {3}
    ],
    kpi: { nb_obs: 11, nb_especes: 2, an_min: 2020, an_max: 2021, nb_zones: 1 },
  },
  {
    nom: 'SET année [2020] + exclusion année en cours (currentYear=2021) — annuel NEUTRALISE le set, KPI l\'APPLIQUE',
    filters: { ...EMPTY_FICHE_FILTERS, selectedAnnees: [2020], excludeIncompleteYear: true },
    currentYear: 2021,
    // ANNUEL : le SET est exclu (anti-effondrement axe X) → 2019 + 2020 restent ; 2021 retirée (année en cours).
    annuel: [
      { an_obs: 2019, nb_obs: 12 },
      { an_obs: 2020, nb_obs: 21 },
    ],
    richesse: [
      { an_obs: 2019, nb_especes: 1 }, // {1}
      { an_obs: 2020, nb_especes: 2 }, // {1,2}
    ],
    // KPI : le SET 2020 EST appliqué (intersection complète) → seule 2020 (2021 déjà exclue).
    kpi: { nb_obs: 21, nb_especes: 2, an_min: 2020, an_max: 2020, nb_zones: 2 },
  },
  {
    nom: 'axe LR (VU,EN) — restreint annuel/richesse/KPI aux espèces 1 et 3',
    filters: { ...EMPTY_FICHE_FILTERS, listeRouge: ['VU', 'EN'], excludeIncompleteYear: false },
    annuel: [
      { an_obs: 2019, nb_obs: 12 }, // Sp1
      { an_obs: 2020, nb_obs: 9 }, // Sp1
      { an_obs: 2021, nb_obs: 4 }, // Sp3
    ],
    richesse: [
      { an_obs: 2019, nb_especes: 1 },
      { an_obs: 2020, nb_especes: 1 },
      { an_obs: 2021, nb_especes: 1 },
    ],
    kpi: { nb_obs: 25, nb_especes: 2, an_min: 2019, an_max: 2021, nb_zones: 1 },
  },
]

describe('§T1 — FILET ISO (AC4) : golden de la composition annuelle/richesse/KPI inline', () => {
  for (const s of SCENARIOS) {
    it(`legacyAnnuel === golden — ${s.nom}`, () => {
      expect(legacyAnnuel(s.filters, s.currentYear)).toEqual(s.annuel)
    })
    it(`legacyRichesse === golden — ${s.nom}`, () => {
      expect(legacyRichesse(s.filters, s.currentYear)).toEqual(s.richesse)
    })
    it(`legacyKpi === golden — ${s.nom}`, () => {
      expect(legacyKpi(s.filters, s.currentYear)).toEqual(s.kpi)
    })
  }
})

describe('§T2 — MOTEUR ÉTENDU (AC1/AC2/AC3) : redriveSurface ≡ composition inline ≡ golden', () => {
  for (const s of SCENARIOS) {
    it(`redriveSurface(annuelFromRows, excludeYearSelection) === legacy — ${s.nom}`, () => {
      const out = redriveSurface(ROWS, s.filters, annuelFromRows, {
        grainOpts: GRAIN_OPTS,
        currentYear: s.currentYear,
        excludeYearSelection: true,
      })
      expect(out).toEqual(legacyAnnuel(s.filters, s.currentYear))
      expect(out).toEqual(s.annuel)
    })
    it(`redriveSurface(richesseFromRows, excludeYearSelection) === legacy — ${s.nom}`, () => {
      const out = redriveSurface(ROWS, s.filters, richesseFromRows, {
        grainOpts: GRAIN_OPTS,
        currentYear: s.currentYear,
        excludeYearSelection: true,
      })
      expect(out).toEqual(legacyRichesse(s.filters, s.currentYear))
      expect(out).toEqual(s.richesse)
    })
    it(`redriveSurface(taxonKpiFromRows) [SANS exclusion] === legacy KPI — ${s.nom}`, () => {
      const out = redriveSurface(ROWS, s.filters, taxonKpiFromRows, {
        grainOpts: GRAIN_OPTS,
        currentYear: s.currentYear,
      })
      expect(out).toEqual(legacyKpi(s.filters, s.currentYear))
      expect(out).toEqual(s.kpi)
    })
  }

  it('AC1 — excludeAxis et excludeYearSelection sont MUTUELLEMENT EXCLUSIFS (garde)', () => {
    expect(() =>
      redriveSurface(ROWS, EMPTY_FICHE_FILTERS, annuelFromRows, {
        excludeAxis: 'mois',
        excludeYearSelection: true,
      }),
    ).toThrow(/mutuellement exclusif|mutually exclusive/i)
  })
})

describe('§T3 — Invariant « ∅ ≡ /stats statique » (AC5) par surface re-routée', () => {
  // ⚠️ Story comptage 3 (AC22) — RÉÉCRIT, pas affaibli. `/stats` froid compte des OBSERVATIONS
  // distinctes ; l'ancien invariant comparait le moteur à la somme des COMMUNES, qui n'est égale au
  // serveur que si aucune observation ne touche deux communes. Ici, 2 des observations de Sp2 en
  // juin 2020 touchent 80001 ET 80002 : 12 rattachements (7 + 5) pour 10 observations.
  const DISTINCT: ObservationFiltrableRow[] = [
    obs({ type_territoire: '', code_zone: '', cd_ref: '1', nom_valide: 'Sp1', an_obs: 2019, mois_obs: 3, nb_obs: 12 }),
    obs({ type_territoire: '', code_zone: '', cd_ref: '1', nom_valide: 'Sp1', an_obs: 2020, mois_obs: 4, nb_obs: 9 }),
    obs({ type_territoire: '', code_zone: '', cd_ref: '2', nom_valide: 'Sp2', an_obs: 2020, mois_obs: 6, nb_obs: 10 }),
    obs({ type_territoire: '', code_zone: '', cd_ref: '3', nom_valide: 'Sp3', an_obs: 2021, mois_obs: 6, nb_obs: 4 }),
  ]
  const comRows = ROWS.filter((r) => r.type_territoire === 'com')

  it('annuelFromRows via moteur ≡ /stats froid (observations distinctes), et ≠ somme des communes', () => {
    const out = redriveSurface(ROWS, EMPTY_FICHE_FILTERS, annuelFromRows, {
      distinct: DISTINCT,
      grainOpts: GRAIN_OPTS,
      excludeYearSelection: true,
    })
    expect(out).toEqual([{ an_obs: 2019, nb_obs: 12 }, { an_obs: 2020, nb_obs: 19 }, { an_obs: 2021, nb_obs: 4 }])
    expect(annuelFromRows(comRows)).toContainEqual({ an_obs: 2020, nb_obs: 21 }) // l'ancien calcul
  })

  it('richesseFromRows via moteur : identique sur les deux matières (compte d’espèces, D7)', () => {
    const out = redriveSurface(ROWS, EMPTY_FICHE_FILTERS, richesseFromRows, {
      distinct: DISTINCT,
      grainOpts: GRAIN_OPTS,
      excludeYearSelection: true,
    })
    expect(out).toEqual(richesseFromRows(comRows))
  })

  it('KPI taxon ≡ /stats froid : observations distinctes, espèces et zones inchangées', () => {
    const out = deriveTaxonKpiFromRows(ROWS, EMPTY_FICHE_FILTERS, GRAIN_OPTS, undefined, DISTINCT)
    // nb_obs 12+9+10+4=35 (et non 37), especes {1,2,3}=3, zones {80001,80002}=2 (sur les zones).
    expect(out).toEqual({ nb_obs: 35, nb_especes: 3, an_min: 2019, an_max: 2021, nb_zones: 2 })
    expect(taxonKpiFromRows(comRows).nb_obs).toBe(37) // l'ancien calcul
  })
})
