// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — re-dérivation pure des charts (Epic 15, story 15-10a).
 *
 * Couvre `phenoFromRows` : agrégation, tri. `topFromRows` supprimé (story 16-11).
 */
import { describe, it, expect } from 'vitest'
import { phenoFromRows, annuelFromRows, richesseFromRows, decouvertesFromRows, fraicheurFromRows, famillesRankFromRows, famillesRankFromStructure, famillesValuesFromRows, famillesValuesFromStructure, groupesBubbleFromRows, groupesBubbleFromSaison, heatmapPointsFromRows, evolutionGroupesFromRows, evolutionGroupesFromStructure, annuelGroupeFromRows, richesseGroupeFromRows, scatterRichesseFromRows, scatterRichesseFromStructure, swarmEspecesFromRows, swarmEspecesFromStructure, topEspecesFromRows, topEspecesFromStructure, radarFromRows, chordGroupesStatutsFromRows, chordGroupesStatutsFromStatutsEspeces, clipAnnuelByYear, clipBumpByYear } from '../crossFilterDerive'
import { buildDecouvertesData } from '@/components/dashboards/DecouvertesAnnuellesBar'
import type { TaxonStructureEspece, TaxonStatutCubeEspece } from '@/types/fiche-taxon'
import { ficheBaseUniverse, especesFromRows } from '../selectors'
import { EMPTY_FICHE_FILTERS } from '../filterEngine'
import type { TerritoireBreakdownRow } from '../territoiresQuery'
import type { ObservationFiltrableRow } from '../observationsFiltrablesQuery'

function row(p: Partial<TerritoireBreakdownRow>): TerritoireBreakdownRow {
  return {
    type_territoire: 'com',
    code_zone: '80001',
    nom_zone: 'Abbeville',
    an_obs: 2020,
    mois_obs: 6,
    nb_obs: 10,
    ...p,
  }
}

describe('phenoFromRows', () => {
  it('agrège nb_obs par mois et trie croissant', () => {
    const rows = [
      row({ mois_obs: 6, nb_obs: 10 }),
      row({ mois_obs: 6, nb_obs: 5, an_obs: 2021 }),
      row({ mois_obs: 3, nb_obs: 7 }),
    ]
    expect(phenoFromRows(rows)).toEqual([
      { mois_obs: 3, nb_obs: 7 },
      { mois_obs: 6, nb_obs: 15 },
    ])
  })

  it('ignore les mois hors bornes 1-12', () => {
    const rows = [row({ mois_obs: 0, nb_obs: 99 }), row({ mois_obs: 13, nb_obs: 99 }), row({ mois_obs: 5, nb_obs: 4 })]
    expect(phenoFromRows(rows)).toEqual([{ mois_obs: 5, nb_obs: 4 }])
  })

  it('retourne [] sur matière vide', () => {
    expect(phenoFromRows([])).toEqual([])
  })
})

describe('annuelFromRows', () => {
  it('agrège nb_obs par année et trie croissant', () => {
    const rows = [
      row({ an_obs: 2020, nb_obs: 10 }),
      row({ an_obs: 2020, nb_obs: 5, mois_obs: 3 }),
      row({ an_obs: 2018, nb_obs: 7 }),
    ]
    expect(annuelFromRows(rows)).toEqual([
      { an_obs: 2018, nb_obs: 7 },
      { an_obs: 2020, nb_obs: 15 },
    ])
  })

  it('retourne [] sur matière vide', () => {
    expect(annuelFromRows([])).toEqual([])
  })

  it('accepte le grain-ligne (cd_ref présent) sans changement de signature (story 17-1)', () => {
    const grain = [
      { an_obs: 2020, mois_obs: 6, nb_obs: 10, cd_ref: '1' },
      { an_obs: 2020, mois_obs: 6, nb_obs: 5, cd_ref: '2' },
    ]
    expect(annuelFromRows(grain)).toEqual([{ an_obs: 2020, nb_obs: 15 }])
  })
})

describe('richesseFromRows (story 17-1)', () => {
  it('compte les cd_ref DISTINCTS par année et trie croissant', () => {
    const rows = [
      { an_obs: 2020, cd_ref: '1' },
      { an_obs: 2020, cd_ref: '2' },
      { an_obs: 2020, cd_ref: '1' }, // doublon même année → compté 1×
      { an_obs: 2018, cd_ref: '7' },
    ]
    expect(richesseFromRows(rows)).toEqual([
      { an_obs: 2018, nb_especes: 1 },
      { an_obs: 2020, nb_especes: 2 },
    ])
  })

  it('compte une espèce vue sur 2 ans 1× PAR année (Set par an_obs)', () => {
    const rows = [
      { an_obs: 2019, cd_ref: '42' },
      { an_obs: 2020, cd_ref: '42' },
    ]
    expect(richesseFromRows(rows)).toEqual([
      { an_obs: 2019, nb_especes: 1 },
      { an_obs: 2020, nb_especes: 1 },
    ])
  })

  it('retourne [] sur matière vide', () => {
    expect(richesseFromRows([])).toEqual([])
  })
})

describe('fraicheurFromRows (story 18-54, AC2) — cohortes de fraîcheur (espèces distinctes)', () => {
  const CURRENT_YEAR = 2026

  it('compte les cd_ref DISTINCTS par fenêtre emboîtée, cohortes monotones total ≥ 10a ≥ 5a ≥ ya', () => {
    const rows = [
      { an_obs: 1990, cd_ref: 'a' }, // historique seul
      { an_obs: 2014, cd_ref: 'b' }, // ∈ 10a (2026-10=2016 ? non — 2014 < 2016) → historique seul
      { an_obs: 2018, cd_ref: 'c' }, // ∈ 10a (≥2016), pas 5a
      { an_obs: 2023, cd_ref: 'd' }, // ∈ 10a ∈ 5a (≥2021), pas ya
      { an_obs: 2026, cd_ref: 'e' }, // ∈ ya
    ]
    const r = fraicheurFromRows(rows, CURRENT_YEAR)
    expect(r).toEqual({
      total_historique: 5,
      depuis_10_ans: 3, // c, d, e
      depuis_5_ans: 2, // d, e
      cette_annee: 1, // e
    })
    // monotonie emboîtée (chaque fenêtre ⊆ la précédente)
    expect(r.total_historique).toBeGreaterThanOrEqual(r.depuis_10_ans)
    expect(r.depuis_10_ans).toBeGreaterThanOrEqual(r.depuis_5_ans)
    expect(r.depuis_5_ans).toBeGreaterThanOrEqual(r.cette_annee)
  })

  it('dédoublonne par cd_ref : une espèce vue 3 ans compte 1× dans CHAQUE fenêtre qu’elle atteint', () => {
    const rows = [
      { an_obs: 2010, cd_ref: 'z' },
      { an_obs: 2022, cd_ref: 'z' },
      { an_obs: 2026, cd_ref: 'z' },
    ]
    expect(fraicheurFromRows(rows, CURRENT_YEAR)).toEqual({
      total_historique: 1,
      depuis_10_ans: 1,
      depuis_5_ans: 1,
      cette_annee: 1,
    })
  })

  it('bornes INCLUSIVES : an_obs == currentYear-10 ∈ 10a, == currentYear-5 ∈ 5a, == currentYear ∈ ya', () => {
    const rows = [
      { an_obs: CURRENT_YEAR - 10, cd_ref: 'p' }, // exactement 10 ans → ∈ 10a (pas 5a)
      { an_obs: CURRENT_YEAR - 5, cd_ref: 'q' }, // exactement 5 ans → ∈ 5a
      { an_obs: CURRENT_YEAR, cd_ref: 'r' }, // exactement cette année → ∈ ya
    ]
    expect(fraicheurFromRows(rows, CURRENT_YEAR)).toEqual({
      total_historique: 3,
      depuis_10_ans: 3, // p, q, r
      depuis_5_ans: 2, // q, r
      cette_annee: 1, // r
    })
  })

  it('parité TERRITOIRE byte-identique : ≡ cohortes Set(Cd Ref) de FunnelFraicheur (4 tailles)', () => {
    // Matière grain-ligne (fiche) ↔ observations territoire ({An Obs, Cd Ref}) sur le MÊME jeu.
    const grain = [
      { an_obs: 2005, cd_ref: '1' },
      { an_obs: 2017, cd_ref: '2' },
      { an_obs: 2017, cd_ref: '2' }, // doublon
      { an_obs: 2022, cd_ref: '3' },
      { an_obs: 2026, cd_ref: '4' },
      { an_obs: 2026, cd_ref: '2' }, // espèce 2 revue cette année
    ]
    // Pipeline TERRITOIRE inline (FunnelFraicheur.tsx:79-89), bornes inclusives.
    const obs = grain.map((g) => ({ 'An Obs': g.an_obs, 'Cd Ref': g.cd_ref }))
    const territoire = {
      total_historique: new Set(obs.map((o) => o['Cd Ref'])).size,
      depuis_10_ans: new Set(obs.filter((o) => o['An Obs'] >= CURRENT_YEAR - 10).map((o) => o['Cd Ref'])).size,
      depuis_5_ans: new Set(obs.filter((o) => o['An Obs'] >= CURRENT_YEAR - 5).map((o) => o['Cd Ref'])).size,
      cette_annee: new Set(obs.filter((o) => o['An Obs'] >= CURRENT_YEAR).map((o) => o['Cd Ref'])).size,
    }
    expect(fraicheurFromRows(grain, CURRENT_YEAR)).toEqual(territoire)
  })

  it('retourne {0,0,0,0} sur matière vide', () => {
    expect(fraicheurFromRows([], CURRENT_YEAR)).toEqual({
      total_historique: 0,
      depuis_10_ans: 0,
      depuis_5_ans: 0,
      cette_annee: 0,
    })
  })
})

// ─── story 18-5 — clip de la série annuelle à la borne année (cold-start) ──────
//
// Le défaut admin « Depuis 2000 » est posé dans `filters.annee` dès le montage, mais la
// branche VERBATIM des bindings sert `stats.annuel` serveur (1970+) tant que la matière
// grain-ligne n'est pas chargée. `clipAnnuelByYear` applique la borne SANS matière grain-ligne.
describe('clipAnnuelByYear (story 18-5)', () => {
  const SERIE = [
    { an_obs: 1973, nb_obs: 5, nb_especes: 2 },
    { an_obs: 1999, nb_obs: 8, nb_especes: 3 },
    { an_obs: 2000, nb_obs: 10, nb_especes: 4 },
    { an_obs: 2010, nb_obs: 20, nb_especes: 6 },
    { an_obs: 2025, nb_obs: 3, nb_especes: 1 },
  ]

  it('AC1 — clippe les années < min (borne « Depuis 2000 ») au montage, sans interaction', () => {
    const clipped = clipAnnuelByYear(SERIE, { min: 2000, max: null })
    expect(clipped.map((p) => p.an_obs)).toEqual([2000, 2010, 2025])
    expect(clipped.every((p) => p.an_obs >= 2000)).toBe(true)
  })

  it('borne min INCLUSIVE (2000 conservé) — sémantique byte-identique à filterRows', () => {
    expect(clipAnnuelByYear(SERIE, { min: 2000, max: null }).some((p) => p.an_obs === 2000)).toBe(true)
    expect(clipAnnuelByYear(SERIE, { min: 2001, max: null }).some((p) => p.an_obs === 2000)).toBe(false)
  })

  it('borne max INCLUSIVE + plage [min,max] fermée', () => {
    const clipped = clipAnnuelByYear(SERIE, { min: 2000, max: 2010 })
    expect(clipped.map((p) => p.an_obs)).toEqual([2000, 2010])
  })

  it('AC4 — annee null ⇒ série COMPLÈTE inchangée (aucun défaut admin)', () => {
    expect(clipAnnuelByYear(SERIE, null).map((p) => p.an_obs)).toEqual([1973, 1999, 2000, 2010, 2025])
  })

  it('AC4 — bornes min/max toutes deux null ⇒ série complète inchangée', () => {
    expect(clipAnnuelByYear(SERIE, { min: null, max: null })).toHaveLength(SERIE.length)
  })

  it('préserve nb_obs ET nb_especes (sert observations ET richesse)', () => {
    const clipped = clipAnnuelByYear(SERIE, { min: 2000, max: null })
    expect(clipped[0]).toEqual({ an_obs: 2000, nb_obs: 10, nb_especes: 4 })
  })

  it('ne mute pas la série source (fonction pure)', () => {
    const src = [...SERIE]
    clipAnnuelByYear(SERIE, { min: 2000, max: null })
    expect(SERIE).toEqual(src)
  })

  it('série vide ⇒ []', () => {
    expect(clipAnnuelByYear([], { min: 2000, max: null })).toEqual([])
  })
})

// ─── story 18-13 — clip du CUBE TEMPOREL « bump » à la borne année (cold-start) ─
//
// FRÈRE de `clipAnnuelByYear` : `bumpStatutsLR` est servi VERBATIM depuis le cube /statuts
// (toute la plage 1970+) et n'avait jamais été clippé. `clipBumpByYear` borne l'axe X (année =
// `x`), DROP les séries devenues entièrement nulles et RECOMPOSE `yMax`. Même prédicat de borne.
describe('clipBumpByYear (story 18-13)', () => {
  // 2 catégories LR, points de 1970 à 2026 à cheval sur la borne 2000.
  const PROPS = {
    series: [
      {
        id: 'VU',
        data: [
          { x: 1970, y: 1 },
          { x: 1990, y: 2 },
          { x: 2005, y: 4 },
          { x: 2026, y: 3 },
        ],
      },
      {
        id: 'NT',
        data: [
          { x: 1985, y: 5 }, // valeur MAX, dans une année AVANT la borne → doit disparaître du yMax
          { x: 2010, y: 2 },
        ],
      },
    ],
    yMax: 5,
  }

  it('AC1 — aucun point d\'année < min (plancher 2000) au montage, sans interaction', () => {
    const clipped = clipBumpByYear(PROPS, { min: 2000, max: null })
    const allX = clipped.series.flatMap((s) => s.data.map((p) => p.x))
    expect(allX.every((x) => x >= 2000)).toBe(true)
    expect(allX).toEqual([2005, 2026, 2010])
  })

  it('AC4 — recompose yMax depuis les valeurs RESTANTES (le pic 1985=5 amputé)', () => {
    // Après clip à 2000 : valeurs restantes = {4, 3, 2} ⇒ yMax = 4 (≠ 5 fantôme).
    expect(clipBumpByYear(PROPS, { min: 2000, max: null }).yMax).toBe(4)
  })

  it('borne min/max INCLUSIVE + plage fermée (sémantique byte-identique à clipAnnuelByYear)', () => {
    const clipped = clipBumpByYear(PROPS, { min: 2005, max: 2010 })
    expect(clipped.series.flatMap((s) => s.data.map((p) => p.x)).sort((a, b) => a - b)).toEqual([2005, 2010])
  })

  it('AC2 — annee null ⇒ cube COMPLET inchangé (aucun défaut admin)', () => {
    const clipped = clipBumpByYear(PROPS, null)
    expect(clipped.series.flatMap((s) => s.data.map((p) => p.x))).toEqual([1970, 1990, 2005, 2026, 1985, 2010])
    expect(clipped.yMax).toBe(5)
  })

  it('AC2 — bornes min/max toutes deux null ⇒ cube complet inchangé', () => {
    expect(clipBumpByYear(PROPS, { min: null, max: null }).series).toHaveLength(2)
  })

  it('DROP les séries devenues entièrement nulles après clip', () => {
    const props = {
      series: [
        { id: 'CR', data: [{ x: 1980, y: 7 }] }, // toute la série < borne ⇒ vidée ⇒ droppée
        { id: 'EN', data: [{ x: 2015, y: 3 }] },
      ],
      yMax: 7,
    }
    const clipped = clipBumpByYear(props, { min: 2000, max: null })
    expect(clipped.series.map((s) => s.id)).toEqual(['EN'])
    expect(clipped.yMax).toBe(3)
  })

  it('yMax fallback 10 si toutes les valeurs sont amputées (série finale vide)', () => {
    const props = { series: [{ id: 'VU', data: [{ x: 1990, y: 2 }] }], yMax: 2 }
    const clipped = clipBumpByYear(props, { min: 2000, max: null })
    expect(clipped.series).toEqual([])
    expect(clipped.yMax).toBe(10)
  })

  it('ne mute NI les props NI les séries source (fonction pure)', () => {
    const before = JSON.stringify(PROPS)
    clipBumpByYear(PROPS, { min: 2000, max: null })
    expect(JSON.stringify(PROPS)).toBe(before)
  })
})

// ─── AC2 (A6) — invariant de réconciliation « filtre vide == /stats » ──────────
//
// Filet anti-flicker (tolérance ZÉRO, verdict spike prep-postepic17-0, Δ=0 partout).
// La fixture témoin (sous seuil) inclut volontairement des DOUBLONS cross-VM (epci/znieff
// rejouant les mêmes observations que com) : c'est ce qui rend le test PROBANT. Sans
// `ficheBaseUniverse` (restriction à `com` = univers serveur exact de buildTaxonAnnuelSql),
// la somme 2018 vaudrait 32 (com 20 + epci 12) au lieu de 20 → flicker au 1ᵉʳ filtre.
describe('AC2 (A6) — réconciliation annuel/richesse à filtre ∅ === /stats (story 17-1)', () => {
  function gobs(p: Partial<ObservationFiltrableRow> & { an_obs: number; cd_ref: string; nb_obs: number }): ObservationFiltrableRow {
    return {
      type_territoire: 'com',
      code_zone: '80001',
      nom_zone: 'Abbeville',
      mois_obs: 6,
      nom_valide: null,
      nom_vern: null,
      group1_inpn: null,
      group2_inpn: null,
      ordre: null,
      famille: null,
      classe: null,
      phylum: null,
      regne: null,
      ...p,
    }
  }

  // Univers `com` (= ce que /stats agrège sur observatoire_commune).
  const COM: ObservationFiltrableRow[] = [
    gobs({ an_obs: 2018, cd_ref: 'A', nb_obs: 12 }),
    gobs({ an_obs: 2018, cd_ref: 'B', nb_obs: 8 }),
    gobs({ an_obs: 2019, cd_ref: 'A', nb_obs: 30 }),
    gobs({ an_obs: 2020, cd_ref: 'A', nb_obs: 5 }),
    gobs({ an_obs: 2020, cd_ref: 'B', nb_obs: 7 }),
    gobs({ an_obs: 2020, cd_ref: 'C', nb_obs: 3 }),
  ]
  // Doublons cross-VM rejouant les mêmes obs (UNION 15-5) — DOIVENT être exclus.
  const CROSS: ObservationFiltrableRow[] = [
    gobs({ type_territoire: 'epci', code_zone: 'E1', an_obs: 2018, cd_ref: 'A', nb_obs: 12 }),
    gobs({ type_territoire: 'znieff', code_zone: 'Z1', an_obs: 2020, cd_ref: 'A', nb_obs: 5 }),
  ]
  const ROWS = [...COM, ...CROSS]

  // Vérité-terrain serveur (buildTaxonAnnuelSql sur com) — `nb_obs` = SUM, `nb_especes` = DISTINCT cd_ref.
  const STATS_ANNUEL = [
    { an_obs: 2018, nb_obs: 20, nb_especes: 2 },
    { an_obs: 2019, nb_obs: 30, nb_especes: 1 },
    { an_obs: 2020, nb_obs: 15, nb_especes: 3 },
  ]

  it('annuelFromRows(ficheBaseUniverse(rows, ∅)) === stats.annuel.nb_obs (champ par champ)', () => {
    const annuel = annuelFromRows(ficheBaseUniverse(ROWS, EMPTY_FICHE_FILTERS))
    expect(annuel.map((p) => p.nb_obs)).toEqual(STATS_ANNUEL.map((p) => p.nb_obs))
    expect(annuel.map((p) => p.an_obs)).toEqual(STATS_ANNUEL.map((p) => p.an_obs))
  })

  it('richesseFromRows(ficheBaseUniverse(rows, ∅)) === stats.annuel.nb_especes (champ par champ)', () => {
    const richesse = richesseFromRows(ficheBaseUniverse(ROWS, EMPTY_FICHE_FILTERS))
    expect(richesse.map((p) => p.nb_especes)).toEqual(STATS_ANNUEL.map((p) => p.nb_especes))
    expect(richesse.map((p) => p.an_obs)).toEqual(STATS_ANNUEL.map((p) => p.an_obs))
  })

  it('SANS ficheBaseUniverse (UNION brute) la somme DIVERGE — le garde anti-3439 est load-bearing', () => {
    // Preuve négative : sommer l'UNION double-compte 2018 (20 → 32) et 2020 (15 → 20).
    const naif = annuelFromRows(ROWS)
    expect(naif.find((p) => p.an_obs === 2018)!.nb_obs).toBe(32)
    expect(naif.find((p) => p.an_obs === 2018)!.nb_obs).not.toBe(20)
  })
})

describe('decouvertesFromRows (story 18-58, AC2) — rythme de découverte (MIN an_obs / cd_ref)', () => {
  const grain = (an_obs: number, cd_ref: string) => ({ an_obs, cd_ref })

  it('MIN(an_obs) par cd_ref puis COUNT par première année, trié croissant', () => {
    // A : 2018,2019,2020 → primeur 2018 ; B : 2018,2020 → 2018 ; C : 2020 → 2020.
    const rows = [
      grain(2018, 'A'), grain(2019, 'A'), grain(2020, 'A'),
      grain(2018, 'B'), grain(2020, 'B'),
      grain(2020, 'C'),
    ]
    expect(decouvertesFromRows(rows)).toEqual([
      { an_obs: 2018, nb_especes: 2 }, // A + B
      { an_obs: 2020, nb_especes: 1 }, // C
    ])
  })

  it('5 obs du même cd_ref sur 5 ans → 1 seule découverte (année MIN)', () => {
    const rows = [2017, 2018, 2019, 2020, 2021].map((y) => grain(y, 'A'))
    expect(decouvertesFromRows(rows)).toEqual([{ an_obs: 2017, nb_especes: 1 }])
  })

  it('rows vides → []', () => {
    expect(decouvertesFromRows([])).toEqual([])
  })

  it('within-window (Décision Étape 0) : sur rows DÉJÀ bornées, une espèce vue avant ET dans la fenêtre est comptée à son MIN DANS la fenêtre', () => {
    // A vraiment vue 2010 + re-observée 2016 ; sous une borne « depuis 2015 », le sélecteur reçoit
    // SEULEMENT les lignes bornées (2016) → A RÉAPPARAÎT comme découverte 2016 (parité territoire).
    const bornedRows = [grain(2016, 'A'), grain(2017, 'B')]
    expect(decouvertesFromRows(bornedRows)).toEqual([
      { an_obs: 2016, nb_especes: 1 },
      { an_obs: 2017, nb_especes: 1 },
    ])
  })

  it('parité hors-React : decouvertesFromRows(grain) ≡ buildDecouvertesData territoire (deep-equal)', () => {
    // Même matière, deux chemins : le territoire (filter-then-min sur observations) et la fiche
    // (sélecteur pur sur grain-ligne). À grain équivalent, projection IDENTIQUE (byte-identité AC2).
    const obs = [
      { 'Cd Ref': 'A', 'Nb Obs': 12, 'An Obs': 2018, 'Mois Obs': 3 },
      { 'Cd Ref': 'A', 'Nb Obs': 5,  'An Obs': 2020, 'Mois Obs': 4 },
      { 'Cd Ref': 'B', 'Nb Obs': 8,  'An Obs': 2018, 'Mois Obs': 5 },
      { 'Cd Ref': 'C', 'Nb Obs': 3,  'An Obs': 2020, 'Mois Obs': 6 },
    ]
    const speciesData = new Map(['A', 'B', 'C'].map((id) => [id, { cdRef: id } as never]))
    // buildDecouvertesData filtre puis projette `{ année: string, 'Nouvelles espèces': n }`.
    const territoire = buildDecouvertesData(obs as never, speciesData, EMPTY_FICHE_FILTERS as never)
    const fiche = decouvertesFromRows(obs.map((o) => ({ an_obs: o['An Obs'], cd_ref: o['Cd Ref'] })))
    // Forme territoire → forme sélecteur pour comparer.
    const territoireNorm = territoire.map((d) => ({ an_obs: Number(d['année']), nb_especes: d['Nouvelles espèces'] }))
    expect(fiche).toEqual(territoireNorm)
  })
})

describe('famillesRankFromRows (story 18-45, AC3) — classement des 10 familles par année', () => {
  // Fixture grain-ligne minimale : seules les colonnes lues par le sélecteur (an_obs/nb_obs/famille).
  function frow(famille: string | null, an_obs: number, nb_obs: number) {
    return { an_obs, nb_obs, famille }
  }

  // 4 familles sur 3 années avec une INVERSION de classement 2020→2021 (Anatidae↔Carabidae),
  // une famille à 2 points seulement (Paridae, absente en 2022 → y=null), une famille à 1 point
  // (Solo, 2020 seul → filtrée par le seuil ≥ 2 points).
  const ROWS = [
    frow('Anatidae', 2020, 100), frow('Anatidae', 2021, 50), frow('Anatidae', 2022, 10),
    frow('Carabidae', 2020, 10), frow('Carabidae', 2021, 80), frow('Carabidae', 2022, 90),
    frow('Paridae', 2020, 5), frow('Paridae', 2021, 5),
    frow('Solo', 2020, 1),
  ]

  it('(b) ordre des séries = top par nb_obs cumulé décroissant ; (d) filtre les séries < 2 points', () => {
    const series = famillesRankFromRows(ROWS)
    // totaux : Carabidae=180 > Anatidae=160 > Paridae=10 > Solo=1 ; Solo (1 point) éliminée.
    expect(series.map((s) => s.id)).toEqual(['Carabidae', 'Anatidae', 'Paridae'])
  })

  it('(c) rang par année = 1 pour le max nb_obs, avec inversion temporelle ; null aux années sans obs', () => {
    const series = famillesRankFromRows(ROWS)
    const byId = Object.fromEntries(series.map((s) => [s.id, s.data]))
    // 2020 : Anatidae(100)=1, Carabidae(10)=2, Paridae(5)=3 ; 2021 : Carabidae(80)=1, Anatidae(50)=2, Paridae=3 ;
    // 2022 : Carabidae(90)=1, Anatidae(10)=2, Paridae absente → null.
    expect(byId['Anatidae']).toEqual([{ x: 2020, y: 1 }, { x: 2021, y: 2 }, { x: 2022, y: 2 }])
    expect(byId['Carabidae']).toEqual([{ x: 2020, y: 2 }, { x: 2021, y: 1 }, { x: 2022, y: 1 }])
    expect(byId['Paridae']).toEqual([{ x: 2020, y: 3 }, { x: 2021, y: 3 }, { x: 2022, y: null }])
  })

  it('(b) plafonne à 10 familles (top-10 par nb_obs cumulé), les plus petites éliminées', () => {
    // 12 familles sur 3 ans, nb décroissant avec l'index → F1..F10 gardées, F11/F12 hors top-10.
    const rows = []
    for (let i = 1; i <= 12; i++) {
      const nb = 1000 - i * 10
      rows.push(frow(`F${i}`, 2020, nb), frow(`F${i}`, 2021, nb), frow(`F${i}`, 2022, nb))
    }
    const series = famillesRankFromRows(rows)
    expect(series).toHaveLength(10)
    expect(series.map((s) => s.id)).not.toContain('F11')
    expect(series.map((s) => s.id)).not.toContain('F12')
  })

  it('famille nulle → repli "Inconnu" (miroir territoire sp.famille || "Inconnu")', () => {
    const rows = [frow(null, 2020, 10), frow(null, 2021, 20), frow('Anatidae', 2020, 5), frow('Anatidae', 2021, 5)]
    const ids = famillesRankFromRows(rows).map((s) => s.id)
    expect(ids).toContain('Inconnu')
  })

  it('aucune ligne → aucune série', () => {
    expect(famillesRankFromRows([])).toEqual([])
  })
})

describe('famillesRankFromStructure (story 18-45 — repli serveur via cube /structure)', () => {
  // Cube structure : 1 ligne par cd_ref, ascendance + annees[]. Anatidae porte 2 cd_ref
  // (preuve d'agrégation par famille = somme des annees des espèces homonymes de famille).
  const cube = [
    { cd_ref: '11', nom_valide: 'Anas', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Anatidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 60 }, { an_obs: 2021, nb_obs: 50 }, { an_obs: 2022, nb_obs: 10 }] },
    { cd_ref: '12', nom_valide: 'Aythya', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Anatidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 40 }] },
    { cd_ref: '20', nom_valide: 'Carabus', nom_vern: null, group2_inpn: 'Coléoptères', famille: 'Carabidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 10 }, { an_obs: 2021, nb_obs: 80 }, { an_obs: 2022, nb_obs: 90 }] },
    { cd_ref: '30', nom_valide: 'Parus', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 5 }, { an_obs: 2021, nb_obs: 5 }] },
  ]

  it('produit le MÊME classement que famillesRankFromRows sur le grain équivalent (parité repli↔grain)', () => {
    const grain = cube.flatMap((e) => e.annees.map((a) => ({ famille: e.famille, an_obs: a.an_obs, nb_obs: a.nb_obs })))
    expect(famillesRankFromStructure(cube)).toEqual(famillesRankFromRows(grain))
  })

  it('agrège les espèces homonymes de famille (Anatidae 11+12) et classe par total', () => {
    const series = famillesRankFromStructure(cube)
    // totaux : Carabidae=180 > Anatidae=160 (60+50+10+40) > Paridae=10
    expect(series.map((s) => s.id)).toEqual(['Carabidae', 'Anatidae', 'Paridae'])
  })

  it('cube vide → aucune série (repli honnête)', () => {
    expect(famillesRankFromStructure([])).toEqual([])
  })

  it('borne année « Depuis 2000 » clippe l\'axe X ET re-tranche le classement (parité plancher admin)', () => {
    const cubeMultiAns = [
      { cd_ref: '1', nom_valide: 'A', nom_vern: null, group2_inpn: null, famille: 'Anatidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 1990, nb_obs: 999 }, { an_obs: 2020, nb_obs: 10 }, { an_obs: 2021, nb_obs: 20 }, { an_obs: 2022, nb_obs: 30 }] },
      { cd_ref: '2', nom_valide: 'B', nom_vern: null, group2_inpn: null, famille: 'Corvidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 5 }, { an_obs: 2021, nb_obs: 5 }, { an_obs: 2022, nb_obs: 5 }] },
    ]
    const series = famillesRankFromStructure(cubeMultiAns, { min: 2000, max: null })
    // aucune année < 2000 (1990 amputée) → axe X clippé au plancher.
    const allYears = series.flatMap((s) => s.data.map((d) => d.x))
    expect(allYears.every((y) => y >= 2000)).toBe(true)
    expect(allYears).not.toContain(1990)
  })

  it('borne nulle ⇒ toutes les années conservées (aucun défaut)', () => {
    const cube = [
      { cd_ref: '1', nom_valide: 'A', nom_vern: null, group2_inpn: null, famille: 'Anatidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 1990, nb_obs: 9 }, { an_obs: 2020, nb_obs: 9 }, { an_obs: 2021, nb_obs: 9 }] },
    ]
    const years = famillesRankFromStructure(cube, null).flatMap((s) => s.data.map((d) => d.x))
    expect(years).toContain(1990)
  })
})

describe('famillesValuesFromRows (story 18-46, AC3) — VOLUME des 10 familles par année', () => {
  function frow(famille: string | null, an_obs: number, nb_obs: number) {
    return { an_obs, nb_obs, famille }
  }

  // 4 familles sur 3 années. Carabidae(180) > Anatidae(160) > Paridae(10) > Solo(1).
  // Solo n'a qu'1 point : contrairement au Bump, elle N'EST PAS filtrée (pas de seuil ≥ 2 points).
  const ROWS = [
    frow('Anatidae', 2020, 100), frow('Anatidae', 2021, 50), frow('Anatidae', 2022, 10),
    frow('Carabidae', 2020, 10), frow('Carabidae', 2021, 80), frow('Carabidae', 2022, 90),
    frow('Paridae', 2020, 5), frow('Paridae', 2021, 5),
    frow('Solo', 2020, 1),
  ]

  it('(a) top-10 par SUM(nb_obs) décroissant ; (d) AUCUN filtre ≥ 2 points (Solo 1 point conservée)', () => {
    const series = famillesValuesFromRows(ROWS)
    // ordre par total décroissant ; Solo (1 point) RESTE (delta vs Bump, Décision G).
    expect(series.map((s) => s.id)).toEqual(['Carabidae', 'Anatidae', 'Paridae', 'Solo'])
  })

  it('(b)/(c) y = VALEUR BRUTE par année, y:0 (jamais null) sur l\'amplitude complète des années', () => {
    const series = famillesValuesFromRows(ROWS)
    const byId = Object.fromEntries(series.map((s) => [s.id, s.data]))
    // valeurs brutes (pas un rang) ; toutes les années présentes ; 0 aux trous.
    expect(byId['Anatidae']).toEqual([{ x: 2020, y: 100 }, { x: 2021, y: 50 }, { x: 2022, y: 10 }])
    expect(byId['Paridae']).toEqual([{ x: 2020, y: 5 }, { x: 2021, y: 5 }, { x: 2022, y: 0 }])
    expect(byId['Solo']).toEqual([{ x: 2020, y: 1 }, { x: 2021, y: 0 }, { x: 2022, y: 0 }])
  })

  it('(c) longueur de chaque série == amplitude des années distinctes (pas de trous)', () => {
    const series = famillesValuesFromRows(ROWS)
    series.forEach((s) => expect(s.data).toHaveLength(3))
  })

  it('(b) plafonne à exactement min(10, nbFamilles) séries', () => {
    const rows = []
    for (let i = 1; i <= 12; i++) {
      const nb = 1000 - i * 10
      rows.push(frow(`F${i}`, 2020, nb), frow(`F${i}`, 2021, nb), frow(`F${i}`, 2022, nb))
    }
    const series = famillesValuesFromRows(rows)
    expect(series).toHaveLength(10)
    expect(series.map((s) => s.id)).not.toContain('F11')
  })

  it('famille nulle → repli "Inconnu" (miroir territoire sp.famille || "Inconnu")', () => {
    const rows = [frow(null, 2020, 10), frow(null, 2021, 20), frow('Anatidae', 2020, 5), frow('Anatidae', 2021, 5)]
    const ids = famillesValuesFromRows(rows).map((s) => s.id)
    expect(ids).toContain('Inconnu')
  })

  it('aucune ligne → aucune série', () => {
    expect(famillesValuesFromRows([])).toEqual([])
  })
})

describe('famillesValuesFromStructure (story 18-46 — repli serveur via cube /structure)', () => {
  const cube = [
    { cd_ref: '11', nom_valide: 'Anas', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Anatidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 60 }, { an_obs: 2021, nb_obs: 50 }, { an_obs: 2022, nb_obs: 10 }] },
    { cd_ref: '12', nom_valide: 'Aythya', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Anatidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 40 }] },
    { cd_ref: '20', nom_valide: 'Carabus', nom_vern: null, group2_inpn: 'Coléoptères', famille: 'Carabidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 10 }, { an_obs: 2021, nb_obs: 80 }, { an_obs: 2022, nb_obs: 90 }] },
    { cd_ref: '30', nom_valide: 'Parus', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 5 }, { an_obs: 2021, nb_obs: 5 }] },
  ]

  it('produit le MÊME résultat que famillesValuesFromRows sur le grain équivalent (parité cube↔grain)', () => {
    const grain = cube.flatMap((e) => e.annees.map((a) => ({ famille: e.famille, an_obs: a.an_obs, nb_obs: a.nb_obs })))
    expect(famillesValuesFromStructure(cube)).toEqual(famillesValuesFromRows(grain))
  })

  it('agrège les espèces homonymes de famille (Anatidae 11+12) en valeurs brutes', () => {
    const series = famillesValuesFromStructure(cube)
    const anatidae = series.find((s) => s.id === 'Anatidae')!
    // 2020 = 60+40 = 100 (somme des deux cd_ref).
    expect(anatidae.data.find((d) => d.x === 2020)!.y).toBe(100)
  })

  it('cube vide → aucune série (repli honnête)', () => {
    expect(famillesValuesFromStructure([])).toEqual([])
  })

  it('borne année « Depuis 2000 » clippe l\'axe X ET re-tranche le top-10 (parité plancher admin)', () => {
    const cubeMultiAns = [
      { cd_ref: '1', nom_valide: 'A', nom_vern: null, group2_inpn: null, famille: 'Anatidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 1990, nb_obs: 999 }, { an_obs: 2020, nb_obs: 10 }, { an_obs: 2021, nb_obs: 20 }, { an_obs: 2022, nb_obs: 30 }] },
    ]
    const allYears = famillesValuesFromStructure(cubeMultiAns, { min: 2000, max: null }).flatMap((s) => s.data.map((d) => d.x))
    expect(allYears.every((y) => y >= 2000)).toBe(true)
    expect(allYears).not.toContain(1990)
  })
})

describe('groupesBubbleFromRows (story 18-47, AC3) — bulles plates par group2_inpn', () => {
  const ROWS = [
    { group2_inpn: 'Oiseaux', nb_obs: 100 },
    { group2_inpn: 'Oiseaux', nb_obs: 50 },
    { group2_inpn: 'Coléoptères', nb_obs: 80 },
    { group2_inpn: 'Mammifères', nb_obs: 10 },
  ]

  it('somme nb_obs par group2_inpn, trié desc', () => {
    expect(groupesBubbleFromRows(ROWS)).toEqual([
      { id: 'Oiseaux', value: 150 },
      { id: 'Coléoptères', value: 80 },
      { id: 'Mammifères', value: 10 },
    ])
  })

  it('group2 nul/vide → ligne ÉCARTÉE (parité cube IS NOT NULL, pas de dead-end "Inconnu")', () => {
    // Le cube `saisonnaliteGroupe` filtre `group2_inpn IS NOT NULL` → le grain doit l'écarter aussi,
    // sinon la bulle "Inconnu" est un dead-end au clic (l'axe `groupe` fiche exclut `v == null`).
    const rows = [{ group2_inpn: null, nb_obs: 7 }, { group2_inpn: '', nb_obs: 4 }, { group2_inpn: 'Oiseaux', nb_obs: 3 }]
    expect(groupesBubbleFromRows(rows)).toEqual([{ id: 'Oiseaux', value: 3 }])
  })

  it('aucune ligne → aucune bulle', () => {
    expect(groupesBubbleFromRows([])).toEqual([])
  })
})

describe('S3 (ADR-18Cx-01) — zoom à colonne PARAMÉTRABLE (groupesBubble/heatmap/swarm)', () => {
  // Grain dénormalisé : 2 group2, sous Gastéropodes 2 ordres (Stylommatophora 2 familles, Architaenioglossa 1).
  const GRAIN = [
    { group2_inpn: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Helicidae', nom_valide: 'Helix pomatia', cd_ref: '1', nom_vern: 'Escargot', mois_obs: 5, nb_obs: 100 },
    { group2_inpn: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Hygromiidae', nom_valide: 'Hygromia cinctella', cd_ref: '2', nom_vern: null, mois_obs: 6, nb_obs: 40 },
    { group2_inpn: 'Gastéropodes', ordre: 'Architaenioglossa', famille: 'Viviparidae', nom_valide: 'Viviparus viviparus', cd_ref: '3', nom_vern: null, mois_obs: 5, nb_obs: 10 },
    { group2_inpn: 'Bivalves', ordre: 'Unionida', famille: 'Unionidae', nom_valide: 'Unio crassus', cd_ref: '4', nom_vern: null, mois_obs: 7, nb_obs: 5 },
  ]

  it('groupesBubbleFromRows : défaut group2 = BYTE-IDENTIQUE à un appel explicite group2 (non-régression)', () => {
    expect(groupesBubbleFromRows(GRAIN)).toEqual(groupesBubbleFromRows(GRAIN, { groupeCol: 'group2' }))
    expect(groupesBubbleFromRows(GRAIN)).toEqual([
      { id: 'Gastéropodes', value: 150 },
      { id: 'Bivalves', value: 5 },
    ])
  })

  it('groupesBubbleFromRows {groupeCol:"ordre"} → bulles = ORDRES (clés = ordres, plus group2)', () => {
    expect(groupesBubbleFromRows(GRAIN, { groupeCol: 'ordre' })).toEqual([
      { id: 'Stylommatophora', value: 140 },
      { id: 'Architaenioglossa', value: 10 },
      { id: 'Unionida', value: 5 },
    ])
  })

  it('groupesBubbleFromRows {groupeCol:"famille"} → bulles = FAMILLES', () => {
    expect(groupesBubbleFromRows(GRAIN, { groupeCol: 'famille' }).map((b) => b.id).sort()).toEqual(
      ['Helicidae', 'Hygromiidae', 'Unionidae', 'Viviparidae'],
    )
  })

  it('heatmapPointsFromRows {groupeCol:"ordre"} → LIGNES = ordres (champ porteur group2_inpn = valeur ordre)', () => {
    const pts = heatmapPointsFromRows(GRAIN, { groupeCol: 'ordre' })
    expect(new Set(pts.map((p) => p.group2_inpn))).toEqual(new Set(['Stylommatophora', 'Architaenioglossa', 'Unionida']))
    // défaut group2 reste byte-identique
    expect(heatmapPointsFromRows(GRAIN)).toEqual(heatmapPointsFromRows(GRAIN, { groupeCol: 'group2' }))
  })

  it('swarmEspecesFromRows {groupeCol:"ordre"} → colonne = ordre ; {groupeCol:"nom_valide"} → 1 colonne/espèce', () => {
    const parOrdre = swarmEspecesFromRows(GRAIN, { groupeCol: 'ordre' })
    expect(new Set(parOrdre.map((p) => p.groupe))).toEqual(new Set(['Stylommatophora', 'Architaenioglossa', 'Unionida']))
    const parEspece = swarmEspecesFromRows(GRAIN, { groupeCol: 'nom_valide' })
    // au terminal espèce : la colonne EST le nom valide de chaque point (1 point/colonne)
    expect(parEspece.every((p) => p.groupe === p.nomValide)).toBe(true)
    // défaut group2 byte-identique
    expect(swarmEspecesFromRows(GRAIN)).toEqual(swarmEspecesFromRows(GRAIN, { groupeCol: 'group2' }))
  })
})

describe('groupesBubbleFromSaison (story 18-47 — repli verbatim via cube /structure)', () => {
  // Cube saisonnalité : grain (mois × group2_inpn). Oiseaux porte 2 mois (agrégation par group2).
  const saison = [
    { mois_obs: 3, group2_inpn: 'Oiseaux', nb_obs: 100 },
    { mois_obs: 6, group2_inpn: 'Oiseaux', nb_obs: 50 },
    { mois_obs: 5, group2_inpn: 'Coléoptères', nb_obs: 80 },
    { mois_obs: 4, group2_inpn: 'Mammifères', nb_obs: 10 },
  ]

  it('parité cube↔grain : ≡ groupesBubbleFromRows sur le grain équivalent (totaux par group2)', () => {
    // grain équivalent : mêmes (group2_inpn, nb_obs) que la saison, agrégés par group2.
    const grain = saison.map((p) => ({ group2_inpn: p.group2_inpn, nb_obs: p.nb_obs }))
    expect(groupesBubbleFromSaison(saison)).toEqual(groupesBubbleFromRows(grain))
  })

  it('agrège la saisonnalité multi-mois par group2_inpn (Oiseaux 100+50=150)', () => {
    expect(groupesBubbleFromSaison(saison)).toEqual([
      { id: 'Oiseaux', value: 150 },
      { id: 'Coléoptères', value: 80 },
      { id: 'Mammifères', value: 10 },
    ])
  })

  it('cube vide → aucune bulle (repli honnête)', () => {
    expect(groupesBubbleFromSaison([])).toEqual([])
  })
})

describe('heatmapPointsFromRows (story 18-69, AC5) — saisonnalité (mois × group2_inpn) re-dérivée du grain', () => {
  const sortPoints = <T extends { mois_obs: number; group2_inpn: string }>(pts: ReadonlyArray<T>) =>
    [...pts].sort((a, b) =>
      a.group2_inpn === b.group2_inpn ? a.mois_obs - b.mois_obs : a.group2_inpn.localeCompare(b.group2_inpn),
    )

  it('agrège nb_obs par couple (mois_obs × group2_inpn)', () => {
    const rows = [
      { mois_obs: 3, group2_inpn: 'Oiseaux', nb_obs: 100 },
      { mois_obs: 3, group2_inpn: 'Oiseaux', nb_obs: 20 }, // même cellule → sommée
      { mois_obs: 6, group2_inpn: 'Oiseaux', nb_obs: 50 },
      { mois_obs: 5, group2_inpn: 'Coléoptères', nb_obs: 80 },
    ]
    expect(sortPoints(heatmapPointsFromRows(rows))).toEqual([
      { mois_obs: 5, group2_inpn: 'Coléoptères', nb_obs: 80 },
      { mois_obs: 3, group2_inpn: 'Oiseaux', nb_obs: 120 },
      { mois_obs: 6, group2_inpn: 'Oiseaux', nb_obs: 50 },
    ])
  })

  it('group2 nul/vide ÉCARTÉ + mois hors [1,12] ÉCARTÉ (parité cube IS NOT NULL, mêmes filtres SQL)', () => {
    const rows = [
      { mois_obs: 3, group2_inpn: null, nb_obs: 9 },
      { mois_obs: 4, group2_inpn: '', nb_obs: 7 },
      { mois_obs: 0, group2_inpn: 'Oiseaux', nb_obs: 5 },
      { mois_obs: 13, group2_inpn: 'Oiseaux', nb_obs: 4 },
      { mois_obs: null, group2_inpn: 'Oiseaux', nb_obs: 3 },
      { mois_obs: 7, group2_inpn: 'Oiseaux', nb_obs: 2 },
    ]
    expect(heatmapPointsFromRows(rows)).toEqual([{ mois_obs: 7, group2_inpn: 'Oiseaux', nb_obs: 2 }])
  })

  it('parité de contenu cube↔grain : totaux par cellule ≡ saisonGroupeToHeatmap source (mêmes (mois × groupe))', () => {
    // grain (an_obs présent mais ignoré par le sélecteur) ; à fixture équivalente, les totaux par cellule
    // doivent égaler ceux du cube `saisonnaliteGroupe` (grain mois × groupe).
    const grain = [
      { mois_obs: 3, group2_inpn: 'Oiseaux', an_obs: 1999, nb_obs: 100 },
      { mois_obs: 3, group2_inpn: 'Oiseaux', an_obs: 2010, nb_obs: 50 },
      { mois_obs: 6, group2_inpn: 'Coléoptères', an_obs: 2005, nb_obs: 80 },
    ]
    const cube = [
      { mois_obs: 3, group2_inpn: 'Oiseaux', nb_obs: 150 },
      { mois_obs: 6, group2_inpn: 'Coléoptères', nb_obs: 80 },
    ]
    expect(sortPoints(heatmapPointsFromRows(grain))).toEqual(sortPoints(cube))
  })

  it('aucune ligne → aucun point', () => {
    expect(heatmapPointsFromRows([])).toEqual([])
  })
})

describe('evolutionGroupesFromRows (story 18-53, AC3) — stream (an_obs × group2_inpn)', () => {
  const ROWS = [
    { an_obs: 2020, nb_obs: 10, group2_inpn: 'Oiseaux' },
    { an_obs: 2020, nb_obs: 5, group2_inpn: 'Oiseaux' },
    { an_obs: 2020, nb_obs: 7, group2_inpn: 'Coléoptères' },
    { an_obs: 2021, nb_obs: 20, group2_inpn: 'Oiseaux' },
    { an_obs: 2021, nb_obs: 3, group2_inpn: 'Coléoptères' },
  ]

  it('agrège nb_obs par (an_obs × group2_inpn) ; keys triées alpha, years asc, 0 si groupe absent', () => {
    expect(evolutionGroupesFromRows(ROWS)).toEqual({
      keys: ['Coléoptères', 'Oiseaux'],
      years: [2020, 2021],
      data: [
        { year: '2020', 'Coléoptères': 7, 'Oiseaux': 15 },
        { year: '2021', 'Coléoptères': 3, 'Oiseaux': 20 },
      ],
    })
  })

  it('group2 nul/vide → ligne ÉCARTÉE (parité cube IS NOT NULL, pas de dead-end "Inconnu")', () => {
    const rows = [
      { an_obs: 2020, nb_obs: 9, group2_inpn: null },
      { an_obs: 2020, nb_obs: 4, group2_inpn: '' },
      { an_obs: 2020, nb_obs: 3, group2_inpn: 'Oiseaux' },
    ]
    expect(evolutionGroupesFromRows(rows)).toEqual({
      keys: ['Oiseaux'],
      years: [2020],
      data: [{ year: '2020', 'Oiseaux': 3 }],
    })
  })

  it('aucune ligne → projection vide', () => {
    expect(evolutionGroupesFromRows([])).toEqual({ keys: [], years: [], data: [] })
  })
})

describe('annuelGroupeFromRows (story 18-67) — annuel ventilé à colonne d\'empilement paramétrable', () => {
  // Grain-ligne avec TOUTES les colonnes taxo (sous-ensemble d'ObservationFiltrableRow).
  const ROWS = [
    { an_obs: 2020, nb_obs: 10, group2_inpn: 'Oiseaux', ordre: 'Passériformes', famille: 'Paridés', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia' },
    { an_obs: 2020, nb_obs: 5, group2_inpn: 'Oiseaux', ordre: 'Ansériformes', famille: 'Anatidés', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia' },
    { an_obs: 2020, nb_obs: 7, group2_inpn: 'Coléoptères', ordre: 'Coleoptera', famille: 'Carabidés', classe: 'Insecta', phylum: 'Arthropoda', regne: 'Animalia' },
    { an_obs: 2021, nb_obs: 20, group2_inpn: 'Oiseaux', ordre: 'Passériformes', famille: 'Paridés', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia' },
    { an_obs: 2021, nb_obs: 3, group2_inpn: 'Coléoptères', ordre: 'Coleoptera', famille: 'Carabidés', classe: 'Insecta', phylum: 'Arthropoda', regne: 'Animalia' },
  ]

  it('groupeCol="group2" → STRICTEMENT identique à evolutionGroupesFromRows (calque 1:1, group2_inpn)', () => {
    expect(annuelGroupeFromRows(ROWS, { groupeCol: 'group2' })).toEqual(evolutionGroupesFromRows(ROWS))
  })

  it('groupeCol="ordre" → empile par ordre (keys triées alpha, years asc, 0 si absent)', () => {
    expect(annuelGroupeFromRows(ROWS, { groupeCol: 'ordre' })).toEqual({
      keys: ['Ansériformes', 'Coleoptera', 'Passériformes'],
      years: [2020, 2021],
      data: [
        { year: '2020', 'Ansériformes': 5, 'Coleoptera': 7, 'Passériformes': 10 },
        { year: '2021', 'Ansériformes': 0, 'Coleoptera': 3, 'Passériformes': 20 },
      ],
    })
  })

  it('groupeCol="famille" → empile par famille', () => {
    expect(annuelGroupeFromRows(ROWS, { groupeCol: 'famille' })).toEqual({
      keys: ['Anatidés', 'Carabidés', 'Paridés'],
      years: [2020, 2021],
      data: [
        { year: '2020', 'Anatidés': 5, 'Carabidés': 7, 'Paridés': 10 },
        { year: '2021', 'Anatidés': 0, 'Carabidés': 3, 'Paridés': 20 },
      ],
    })
  })

  it('paramétricité : group2 vs ordre vs phylum ⇒ keys distincts cohérents (même rows)', () => {
    expect(annuelGroupeFromRows(ROWS, { groupeCol: 'group2' }).keys).toEqual(['Coléoptères', 'Oiseaux'])
    expect(annuelGroupeFromRows(ROWS, { groupeCol: 'ordre' }).keys).toEqual(['Ansériformes', 'Coleoptera', 'Passériformes'])
    expect(annuelGroupeFromRows(ROWS, { groupeCol: 'phylum' }).keys).toEqual(['Arthropoda', 'Chordata'])
  })

  it('PARITÉ TOTALE (AC5) : Σ_keys par année === annuelFromRows(rows)[année].nb_obs (fixture sans nul)', () => {
    for (const groupeCol of ['group2', 'ordre', 'famille', 'classe', 'phylum'] as const) {
      const proj = annuelGroupeFromRows(ROWS, { groupeCol })
      const mono = annuelFromRows(ROWS)
      proj.data.forEach((row) => {
        const somme = proj.keys.reduce((s, k) => s + (row[k] as number), 0)
        const total = mono.find((m) => String(m.an_obs) === row.year)!.nb_obs
        expect(somme).toBe(total)
      })
    }
  })

  it('valeur de groupe nulle/vide → ligne ÉCARTÉE (anti dead-end ; écart documenté vs total mono-série)', () => {
    const rows = [
      { an_obs: 2020, nb_obs: 9, ordre: null },
      { an_obs: 2020, nb_obs: 4, ordre: '' },
      { an_obs: 2020, nb_obs: 3, ordre: 'Passériformes' },
    ]
    const proj = annuelGroupeFromRows(rows, { groupeCol: 'ordre' })
    expect(proj).toEqual({ keys: ['Passériformes'], years: [2020], data: [{ year: '2020', 'Passériformes': 3 }] })
    // Σ empilé (3) < total mono-série (16) : les 13 obs à ordre nul/vide sont écartées (écart ASSUMÉ).
    const somme = proj.keys.reduce((s, k) => s + (proj.data[0][k] as number), 0)
    expect(somme).toBeLessThan(annuelFromRows(rows)[0].nb_obs)
  })

  it('aucune ligne → projection vide', () => {
    expect(annuelGroupeFromRows([], { groupeCol: 'group2' })).toEqual({ keys: [], years: [], data: [] })
  })
})

describe('richesseGroupeFromRows (story 18-68) — richesse ventilée COUNT DISTINCT (jumelle de 18-67)', () => {
  // Grain-ligne avec cd_ref RÉPÉTÉS (même espèce vue plusieurs fois / sur plusieurs années) pour PROUVER
  // la sémantique COUNT(DISTINCT cd_ref) ≠ SUM(nb_obs). Toutes les colonnes taxo présentes (non nul).
  const ROWS = [
    // 2020 Oiseaux : cd_ref 100 vu DEUX fois (richesse 1) + cd_ref 101 (Ansériformes) → Oiseaux=2 distinct.
    { an_obs: 2020, cd_ref: '100', nb_obs: 10, group2_inpn: 'Oiseaux', ordre: 'Passériformes', famille: 'Paridés', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia' },
    { an_obs: 2020, cd_ref: '100', nb_obs: 5, group2_inpn: 'Oiseaux', ordre: 'Passériformes', famille: 'Paridés', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia' },
    { an_obs: 2020, cd_ref: '101', nb_obs: 5, group2_inpn: 'Oiseaux', ordre: 'Ansériformes', famille: 'Anatidés', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia' },
    { an_obs: 2020, cd_ref: '200', nb_obs: 7, group2_inpn: 'Coléoptères', ordre: 'Coleoptera', famille: 'Carabidés', classe: 'Insecta', phylum: 'Arthropoda', regne: 'Animalia' },
    // 2021 : cd_ref 100 REVU (compte 1 EN 2021 aussi, Set par année) + 2 Coléoptères distincts (200, 201).
    { an_obs: 2021, cd_ref: '100', nb_obs: 20, group2_inpn: 'Oiseaux', ordre: 'Passériformes', famille: 'Paridés', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia' },
    { an_obs: 2021, cd_ref: '200', nb_obs: 3, group2_inpn: 'Coléoptères', ordre: 'Coleoptera', famille: 'Carabidés', classe: 'Insecta', phylum: 'Arthropoda', regne: 'Animalia' },
    { an_obs: 2021, cd_ref: '201', nb_obs: 2, group2_inpn: 'Coléoptères', ordre: 'Coleoptera', famille: 'Carabidés', classe: 'Insecta', phylum: 'Arthropoda', regne: 'Animalia' },
  ]

  it('groupeCol="group2" → COUNT DISTINCT cd_ref par (année × groupe), keys triées alpha, years asc, 0 si absent', () => {
    expect(richesseGroupeFromRows(ROWS, { groupeCol: 'group2' })).toEqual({
      keys: ['Coléoptères', 'Oiseaux'],
      years: [2020, 2021],
      data: [
        { year: '2020', 'Coléoptères': 1, 'Oiseaux': 2 },
        { year: '2021', 'Coléoptères': 2, 'Oiseaux': 1 },
      ],
    })
  })

  it('LE TEST QUI PROUVE 18-68 ≠ 18-67 : la cellule = Set.size (distinct), JAMAIS Σ nb_obs', () => {
    const rich = richesseGroupeFromRows(ROWS, { groupeCol: 'group2' })
    const obs = annuelGroupeFromRows(ROWS, { groupeCol: 'group2' })
    // 2020 Oiseaux : richesse = 2 (cd_ref 100 & 101, le 100 vu 2× compte 1) ; observations = 10+5+5 = 20.
    expect(rich.data[0]['Oiseaux']).toBe(2)
    expect(obs.data[0]['Oiseaux']).toBe(20)
    expect(rich.data[0]['Oiseaux']).not.toBe(obs.data[0]['Oiseaux'])
  })

  it('une espèce vue sur 2 ans ⇒ comptée 1 PAR année (Set par an_obs, jamais fusionné)', () => {
    const rich = richesseGroupeFromRows(ROWS, { groupeCol: 'group2' })
    // cd_ref 100 (Oiseaux) présent en 2020 ET 2021 → 1 dans chaque année.
    expect(rich.data[0]['Oiseaux']).toBe(2) // 2020 : {100, 101}
    expect(rich.data[1]['Oiseaux']).toBe(1) // 2021 : {100}
  })

  it('groupeCol="ordre" / "famille" → partition COUNT DISTINCT par maillon profond', () => {
    expect(richesseGroupeFromRows(ROWS, { groupeCol: 'ordre' })).toEqual({
      keys: ['Ansériformes', 'Coleoptera', 'Passériformes'],
      years: [2020, 2021],
      data: [
        { year: '2020', 'Ansériformes': 1, 'Coleoptera': 1, 'Passériformes': 1 },
        { year: '2021', 'Ansériformes': 0, 'Coleoptera': 2, 'Passériformes': 1 },
      ],
    })
    expect(richesseGroupeFromRows(ROWS, { groupeCol: 'famille' })).toEqual({
      keys: ['Anatidés', 'Carabidés', 'Paridés'],
      years: [2020, 2021],
      data: [
        { year: '2020', 'Anatidés': 1, 'Carabidés': 1, 'Paridés': 1 },
        { year: '2021', 'Anatidés': 0, 'Carabidés': 2, 'Paridés': 1 },
      ],
    })
  })

  it('INVARIANT DE COHÉRENCE (AC5) : Σ_keys par année === richesseFromRows(rows)[année].nb_especes (fixture sans nul)', () => {
    const mono = richesseFromRows(ROWS)
    for (const groupeCol of ['group2', 'ordre', 'famille', 'classe', 'phylum'] as const) {
      const proj = richesseGroupeFromRows(ROWS, { groupeCol })
      proj.data.forEach((row) => {
        const somme = proj.keys.reduce((s, k) => s + (row[k] as number), 0)
        const total = mono.find((m) => String(m.an_obs) === row.year)!.nb_especes
        expect(somme, `groupeCol=${groupeCol} année=${row.year}`).toBe(total)
      })
    }
  })

  it('valeur de groupe nulle/vide → ligne ÉCARTÉE ; Σ empilé < total mono-série (caveat AC5.13)', () => {
    const rows = [
      { an_obs: 2020, cd_ref: '1', ordre: null },
      { an_obs: 2020, cd_ref: '2', ordre: '' },
      { an_obs: 2020, cd_ref: '3', ordre: 'Passériformes' },
    ]
    const proj = richesseGroupeFromRows(rows, { groupeCol: 'ordre' })
    expect(proj).toEqual({ keys: ['Passériformes'], years: [2020], data: [{ year: '2020', 'Passériformes': 1 }] })
    // Σ empilé (1) < total mono-série (3 espèces distinctes) : cd_ref 1 & 2 (ordre nul/vide) écartés.
    const somme = proj.keys.reduce((s, k) => s + (proj.data[0][k] as number), 0)
    expect(somme).toBeLessThan(richesseFromRows(rows)[0].nb_especes)
  })

  it('aucune ligne → projection vide', () => {
    expect(richesseGroupeFromRows([], { groupeCol: 'group2' })).toEqual({ keys: [], years: [], data: [] })
  })
})

describe('evolutionGroupesFromStructure (story 18-53 — repli verbatim via cube /structure especes)', () => {
  // Cube structure : 1 ligne/cd_ref, group2_inpn + annees[]. 2 espèces Oiseaux (agrégation par group2).
  const cube = [
    { cd_ref: '11', nom_valide: 'Anas', nom_vern: null, group2_inpn: 'Oiseaux', famille: null, ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 10 }, { an_obs: 2021, nb_obs: 20 }] },
    { cd_ref: '12', nom_valide: 'Parus', nom_vern: null, group2_inpn: 'Oiseaux', famille: null, ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 5 }] },
    { cd_ref: '20', nom_valide: 'Carabus', nom_vern: null, group2_inpn: 'Coléoptères', famille: null, ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 7 }, { an_obs: 2021, nb_obs: 3 }] },
  ]

  it('parité cube↔grain : ≡ evolutionGroupesFromRows sur le grain équivalent (totaux par an×group2)', () => {
    const grain = cube.flatMap((e) => e.annees.map((a) => ({ group2_inpn: e.group2_inpn, an_obs: a.an_obs, nb_obs: a.nb_obs })))
    expect(evolutionGroupesFromStructure(cube)).toEqual(evolutionGroupesFromRows(grain))
  })

  it('agrège les espèces homonymes de groupe (Oiseaux 11+12) par (an × group2)', () => {
    expect(evolutionGroupesFromStructure(cube)).toEqual({
      keys: ['Coléoptères', 'Oiseaux'],
      years: [2020, 2021],
      data: [
        { year: '2020', 'Coléoptères': 7, 'Oiseaux': 15 },
        { year: '2021', 'Coléoptères': 3, 'Oiseaux': 20 },
      ],
    })
  })

  it('borne année « Depuis 2000 » clippe l\'axe X AVANT agrégation (parité plancher admin)', () => {
    const cubeMultiAns = [
      { cd_ref: '1', nom_valide: 'A', nom_vern: null, group2_inpn: 'Oiseaux', famille: null, ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 1990, nb_obs: 999 }, { an_obs: 2020, nb_obs: 10 }, { an_obs: 2021, nb_obs: 20 }] },
    ]
    const proj = evolutionGroupesFromStructure(cubeMultiAns, { min: 2000, max: null })
    expect(proj.years.every((y) => y >= 2000)).toBe(true)
    expect(proj.years).not.toContain(1990)
  })

  it('borne nulle ⇒ toutes les années conservées (aucun défaut)', () => {
    const cube = [
      { cd_ref: '1', nom_valide: 'A', nom_vern: null, group2_inpn: 'Oiseaux', famille: null, ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 1990, nb_obs: 9 }, { an_obs: 2020, nb_obs: 9 }] },
    ]
    expect(evolutionGroupesFromStructure(cube, null).years).toContain(1990)
  })

  it('cube vide → projection vide (repli honnête)', () => {
    expect(evolutionGroupesFromStructure([])).toEqual({ keys: [], years: [], data: [] })
  })
})

describe('scatterRichesseFromRows (story 18-49, AC3) — richesse vs abondance par famille', () => {
  // Fixture grain-ligne : seules les colonnes lues (cd_ref/nb_obs/famille/group2_inpn).
  function srow(cd_ref: string, famille: string | null, group2_inpn: string | null, nb_obs: number) {
    return { cd_ref, famille, group2_inpn, nb_obs }
  }

  // Anatidae : 2 espèces distinctes (11, 12) ⇒ richesse 2, abondance 100+40=140 ; Carabidae : 1 esp ⇒
  // richesse 1, abondance 80 ; 11 réapparaît (autre ligne) ⇒ cd_ref dédoublonné par le Set.
  const ROWS = [
    srow('11', 'Anatidae', 'Oiseaux', 100),
    srow('12', 'Anatidae', 'Oiseaux', 40),
    srow('11', 'Anatidae', 'Oiseaux', 0),
    srow('20', 'Carabidae', 'Coléoptères', 80),
  ]

  it('richesse = COUNT(DISTINCT cd_ref), abondance = somme nb_obs, groupe = group2 du 1er point', () => {
    expect(scatterRichesseFromRows(ROWS)).toEqual([
      { id: 'Anatidae', richesse: 2, nbObs: 140, groupe: 'Oiseaux' },
      { id: 'Carabidae', richesse: 1, nbObs: 80, groupe: 'Coléoptères' },
    ])
  })

  it('ordre d’insertion préservé (pas de tri, parité territoire familleStats.forEach)', () => {
    const rows = [srow('2', 'Bbb', 'G', 5), srow('1', 'Aaa', 'G', 10)]
    expect(scatterRichesseFromRows(rows).map((d) => d.id)).toEqual(['Bbb', 'Aaa'])
  })

  // [20-2b / AC17] Repli richesse sous-espèce → espèce parente (cd_ref_sp).
  it('repli cd_ref_sp : SSES + espèce (même cd_ref_sp) sous une famille ⇒ richesse=1', () => {
    const rows = [
      { cd_ref: '60585', cd_ref_sp: '60585', famille: 'Paridae', group2_inpn: 'Oiseaux', nb_obs: 10 },
      { cd_ref: '99999', cd_ref_sp: '60585', famille: 'Paridae', group2_inpn: 'Oiseaux', nb_obs: 5 },
    ]
    expect(scatterRichesseFromRows(rows)).toEqual([
      { id: 'Paridae', richesse: 1, nbObs: 15, groupe: 'Oiseaux' },
    ])
  })

  it('repli gracieux : SANS cd_ref_sp ⇒ richesse retombe sur cd_ref (2 taxons = 2)', () => {
    // srow ne pose pas cd_ref_sp → `?? cd_ref` → 2 espèces distinctes.
    const rows = [srow('60585', 'Paridae', 'Oiseaux', 10), srow('99999', 'Paridae', 'Oiseaux', 5)]
    expect(scatterRichesseFromRows(rows)).toEqual([
      { id: 'Paridae', richesse: 2, nbObs: 15, groupe: 'Oiseaux' },
    ])
  })

  it('famille nulle/vide → ligne ÉCARTÉE (anti dead-end, miroir groupesBubbleFromRows/swarmEspecesFromRows)', () => {
    // Divergence ASSUMÉE vs territoire (`sp.famille || 'Inconnu'`) : un point `'Inconnu'` serait un
    // dead-end au clic (axe taxo col famille = 'Inconnu' jamais présent dans les VMs → fiche vidée).
    expect(scatterRichesseFromRows([srow('1', null, null, 5)])).toEqual([])
    expect(scatterRichesseFromRows([srow('1', '', 'Oiseaux', 5)])).toEqual([])
    // Les familles renseignées restent agrégées normalement (byte-identité territoire préservée).
    expect(scatterRichesseFromRows([srow('1', null, null, 5), srow('2', 'Anatidae', 'Oiseaux', 10)])).toEqual([
      { id: 'Anatidae', richesse: 1, nbObs: 10, groupe: 'Oiseaux' },
    ])
  })

  it('famille à abondance nulle (nbObs=0) écartée du résultat (parité filtre territoire)', () => {
    const rows = [srow('1', 'Zero', 'G', 0)]
    expect(scatterRichesseFromRows(rows)).toEqual([])
  })

  it('aucune ligne → aucun point', () => {
    expect(scatterRichesseFromRows([])).toEqual([])
  })

  it('parité hors-React : ≡ agrégation territoire computeFamilleStats (valeurs brutes)', () => {
    // Réplique inline de computeFamilleStats (territoire) sur le grain équivalent.
    const familleStats = new Map<string, { nb_obs: number; cd_refs: Set<string>; groupe: string }>()
    for (const r of ROWS) {
      const famille = r.famille || 'Inconnu'
      const groupe = r.group2_inpn || 'Autre'
      if (!familleStats.has(famille)) familleStats.set(famille, { nb_obs: 0, cd_refs: new Set(), groupe })
      const stat = familleStats.get(famille)!
      stat.nb_obs += r.nb_obs
      stat.cd_refs.add(r.cd_ref)
    }
    const territoire: { id: string; richesse: number; nbObs: number; groupe: string }[] = []
    familleStats.forEach((stat, famille) => {
      if (stat.nb_obs > 0 && stat.cd_refs.size > 0) territoire.push({ id: famille, richesse: stat.cd_refs.size, nbObs: stat.nb_obs, groupe: stat.groupe })
    })
    expect(scatterRichesseFromRows(ROWS)).toEqual(territoire)
  })
})

describe('scatterRichesseFromStructure (story 18-49 — repli verbatim via cube /structure)', () => {
  // Cube structure : 1 ligne par cd_ref, ascendance + annees[]. Anatidae porte 2 cd_ref (richesse 2).
  const cube = [
    { cd_ref: '11', nom_valide: 'Anas', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Anatidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 60 }, { an_obs: 2021, nb_obs: 40 }] },
    { cd_ref: '12', nom_valide: 'Aythya', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Anatidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 40 }] },
    { cd_ref: '20', nom_valide: 'Carabus', nom_vern: null, group2_inpn: 'Coléoptères', famille: 'Carabidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2021, nb_obs: 80 }] },
  ]

  it('parité cube↔grain : ≡ scatterRichesseFromRows sur le grain équivalent', () => {
    const grain = cube.flatMap((e) => e.annees.map((a) => ({ cd_ref: e.cd_ref, famille: e.famille, group2_inpn: e.group2_inpn, nb_obs: a.nb_obs })))
    expect(scatterRichesseFromStructure(cube)).toEqual(scatterRichesseFromRows(grain))
  })

  it('agrège richesse (cd_ref distinct) + abondance par famille (Anatidae 2 esp, 60+40+40=140)', () => {
    expect(scatterRichesseFromStructure(cube)).toEqual([
      { id: 'Anatidae', richesse: 2, nbObs: 140, groupe: 'Oiseaux' },
      { id: 'Carabidae', richesse: 1, nbObs: 80, groupe: 'Coléoptères' },
    ])
  })

  it('borne année appliquée AVANT agrégation (≥ 2021 : Anatidae richesse 1/40, Carabidae 1/80)', () => {
    expect(scatterRichesseFromStructure(cube, { min: 2021, max: null })).toEqual([
      { id: 'Anatidae', richesse: 1, nbObs: 40, groupe: 'Oiseaux' },
      { id: 'Carabidae', richesse: 1, nbObs: 80, groupe: 'Coléoptères' },
    ])
  })

  it('cube vide → aucun point (repli honnête)', () => {
    expect(scatterRichesseFromStructure([])).toEqual([])
  })
})

describe('swarmEspecesFromRows (story 18-50, AC3) — un point par cd_ref, colonne group2_inpn', () => {
  // grain `(an × mois × cd_ref)` : un cd_ref apparaît plusieurs fois (sommé), taxo dénormalisée stable.
  const ROWS = [
    { cd_ref: '1', nb_obs: 100, group2_inpn: 'Oiseaux', nom_valide: 'Turdus merula', nom_vern: 'Merle noir' },
    { cd_ref: '1', nb_obs: 50, group2_inpn: 'Oiseaux', nom_valide: 'Turdus merula', nom_vern: 'Merle noir' },
    { cd_ref: '2', nb_obs: 80, group2_inpn: 'Coléoptères', nom_valide: 'Carabus auratus', nom_vern: null },
    { cd_ref: '3', nb_obs: 10, group2_inpn: 'Mammifères', nom_valide: 'Vulpes vulpes', nom_vern: 'Renard' },
  ]

  it('somme nb_obs par cd_ref, groupe = group2_inpn, trié desc, nomValide/nomVern portés', () => {
    expect(swarmEspecesFromRows(ROWS)).toEqual([
      { id: '1', groupe: 'Oiseaux', nbObs: 150, nomValide: 'Turdus merula', nomVern: 'Merle noir' },
      { id: '2', groupe: 'Coléoptères', nbObs: 80, nomValide: 'Carabus auratus', nomVern: '' },
      { id: '3', groupe: 'Mammifères', nbObs: 10, nomValide: 'Vulpes vulpes', nomVern: 'Renard' },
    ])
  })

  it('nom_valide nul → repli cd_ref (miroir territoire sp.nomValide || cdRef)', () => {
    const rows = [{ cd_ref: '42', nb_obs: 5, group2_inpn: 'Oiseaux', nom_valide: null, nom_vern: null }]
    expect(swarmEspecesFromRows(rows)).toEqual([{ id: '42', groupe: 'Oiseaux', nbObs: 5, nomValide: '42', nomVern: '' }])
  })

  it('group2 nul/vide → espèce ÉCARTÉE (anti dead-end, miroir groupesBubbleFromRows)', () => {
    const rows = [
      { cd_ref: '1', nb_obs: 7, group2_inpn: null, nom_valide: 'X', nom_vern: null },
      { cd_ref: '2', nb_obs: 4, group2_inpn: '', nom_valide: 'Y', nom_vern: null },
      { cd_ref: '3', nb_obs: 3, group2_inpn: 'Oiseaux', nom_valide: 'Z', nom_vern: null },
    ]
    expect(swarmEspecesFromRows(rows)).toEqual([{ id: '3', groupe: 'Oiseaux', nbObs: 3, nomValide: 'Z', nomVern: '' }])
  })

  it('top-300 par nb_obs DESC (301 espèces → 300 conservées, la plus faible écartée)', () => {
    const rows = Array.from({ length: 301 }, (_, i) => ({
      cd_ref: String(i), nb_obs: i + 1, group2_inpn: 'Oiseaux', nom_valide: `sp${i}`, nom_vern: null,
    }))
    const out = swarmEspecesFromRows(rows)
    expect(out).toHaveLength(300)
    expect(out[0]).toMatchObject({ id: '300', nbObs: 301 }) // le plus fort en tête
    expect(out.some((d) => d.id === '0')).toBe(false) // nb_obs=1, écarté du top-300
  })

  it('AC3 — parité == territoire : id/groupe/valeur/tri sur fixture sans null (byte-identique)', () => {
    // Reproduit la pipeline territoire : somme par cd_ref, groupe = sp[groupField], top-300 DESC.
    const out = swarmEspecesFromRows(ROWS)
    const territoireLike = [...new Map(ROWS.map((r) => [r.cd_ref, r])).keys()]
      .map((cd) => {
        const total = ROWS.filter((r) => r.cd_ref === cd).reduce((s, r) => s + r.nb_obs, 0)
        const first = ROWS.find((r) => r.cd_ref === cd)!
        return { id: cd, groupe: first.group2_inpn!, nbObs: total, nomValide: first.nom_valide!, nomVern: first.nom_vern ?? '' }
      })
      .sort((a, b) => b.nbObs - a.nbObs)
      .slice(0, 300)
    expect(out).toEqual(territoireLike)
  })

  it('aucune ligne → aucun point', () => {
    expect(swarmEspecesFromRows([])).toEqual([])
  })
})

describe('swarmEspecesFromStructure (story 18-50 — repli SERVER-BACKED via cube /structure)', () => {
  const esp = (cd: string, group2: string | null, nomValide: string, nomVern: string | null, annees: { an_obs: number; nb_obs: number }[]): TaxonStructureEspece => ({
    cd_ref: cd, nom_valide: nomValide, nom_vern: nomVern, group2_inpn: group2,
    famille: null, ordre: null, classe: null, phylum: null, regne: null, annees,
  })
  const CUBE: TaxonStructureEspece[] = [
    esp('1', 'Oiseaux', 'Turdus merula', 'Merle noir', [{ an_obs: 2019, nb_obs: 100 }, { an_obs: 2020, nb_obs: 50 }]),
    esp('2', 'Coléoptères', 'Carabus auratus', null, [{ an_obs: 2020, nb_obs: 80 }]),
    esp('3', 'Mammifères', 'Vulpes vulpes', 'Renard', [{ an_obs: 2021, nb_obs: 10 }]),
  ]

  it('somme annees[].nb_obs par espèce, MÊME forme que swarmEspecesFromRows', () => {
    expect(swarmEspecesFromStructure(CUBE)).toEqual([
      { id: '1', groupe: 'Oiseaux', nbObs: 150, nomValide: 'Turdus merula', nomVern: 'Merle noir' },
      { id: '2', groupe: 'Coléoptères', nbObs: 80, nomValide: 'Carabus auratus', nomVern: '' },
      { id: '3', groupe: 'Mammifères', nbObs: 10, nomValide: 'Vulpes vulpes', nomVern: 'Renard' },
    ])
  })

  it('AC3 — parité cube↔grain : ≡ swarmEspecesFromRows sur le grain équivalent (totaux par cd_ref), SANS borne année', () => {
    // grain équivalent : une ligne par (cd_ref × année), mêmes totaux. Aucune borne appliquée (Décision I).
    const grain = CUBE.flatMap((e) =>
      e.annees.map((a) => ({ cd_ref: e.cd_ref, nb_obs: a.nb_obs, group2_inpn: e.group2_inpn, nom_valide: e.nom_valide, nom_vern: e.nom_vern })),
    )
    expect(swarmEspecesFromStructure(CUBE)).toEqual(swarmEspecesFromRows(grain))
  })

  it('group2 nul écarté par le sélecteur partagé (parité contenu cube↔grain)', () => {
    const cube = [esp('9', null, 'Sans groupe', null, [{ an_obs: 2020, nb_obs: 99 }]), ...CUBE]
    expect(swarmEspecesFromStructure(cube).some((d) => d.id === '9')).toBe(false)
  })

  it('cube vide → aucun point (repli honnête)', () => {
    expect(swarmEspecesFromStructure([])).toEqual([])
  })
})

describe('radarFromRows (story 18-51, AC3) — profil biodiversité par famille (display-only)', () => {
  // Fixture grain-ligne : colonnes lues (cd_ref/nb_obs/mois_obs/an_obs/famille).
  function rrow(cd_ref: string, famille: string | null, mois_obs: number, an_obs: number, nb_obs: number) {
    return { cd_ref, famille, mois_obs, an_obs, nb_obs }
  }
  // lrCode normalisé (chaîne 18-35) keyé cd_ref — menacée = {CR,EN,VU} STRICT (NT exclu).
  const STATUTS: Record<string, { lrCode: string | null }> = {
    '11': { lrCode: 'VU' }, '12': { lrCode: 'LC' }, '20': { lrCode: 'CR' }, '21': { lrCode: null },
  }
  // Anatidae : cd_ref {11(VU),12(LC)} ⇒ richesse 2, obs 100+40+0=140, menacées 1/2=50%, mois {1,2}=2, années {2020,2021}=2.
  // Carabidae : cd_ref {20(CR),21(null)} ⇒ richesse 2, obs 80+10=90, menacées 1/2=50%, mois {6,7}=2, années {2019}=1.
  const ROWS = [
    rrow('11', 'Anatidae', 1, 2020, 100),
    rrow('12', 'Anatidae', 2, 2021, 40),
    rrow('11', 'Anatidae', 1, 2020, 0), // dédoublonne cd_ref + mois + année (Set)
    rrow('20', 'Carabidae', 6, 2019, 80),
    rrow('21', 'Carabidae', 7, 2019, 10),
  ]

  it('5 métriques brutes par famille (richesse/abondance/menacées/saisonnalité/ancienneté)', () => {
    expect(radarFromRows(ROWS, STATUTS)).toEqual([
      { famille: 'Anatidae', raw: { nb_esp: 2, nb_obs: 140, taux_menacees: 50, saisonnalite: 2, anciennete: 2 } },
      { famille: 'Carabidae', raw: { nb_esp: 2, nb_obs: 90, taux_menacees: 50, saisonnalite: 2, anciennete: 1 } },
    ])
  })

  it('2+ familles → 2+ séries', () => {
    expect(radarFromRows(ROWS, STATUTS)).toHaveLength(2)
  })

  it('famille nulle/vide → "Inconnu" CONSERVÉ (display-only ⇒ pas de dead-end ; divergence vs scatterRichesseFromRows)', () => {
    expect(radarFromRows([rrow('1', null, 3, 2020, 5)], {})).toEqual([
      { famille: 'Inconnu', raw: { nb_esp: 1, nb_obs: 5, taux_menacees: 0, saisonnalite: 1, anciennete: 1 } },
    ])
    expect(radarFromRows([rrow('1', '', 3, 2020, 5)], {}).map((s) => s.famille)).toEqual(['Inconnu'])
  })

  it('menacée = lrCode ∈ {CR,EN,VU} STRICT (NT NON menacé — distinct de LR_MENACE_CATEGORIES M3)', () => {
    const rows = [rrow('a', 'F', 1, 2020, 1), rrow('b', 'F', 1, 2020, 1)]
    // a=NT (non menacé), b=EN (menacé) ⇒ 1/2 = 50 %.
    expect(radarFromRows(rows, { a: { lrCode: 'NT' }, b: { lrCode: 'EN' } })[0].raw.taux_menacees).toBe(50)
  })

  it('[Review 20-2b] taux borné ≤ 100 % : ≥2 sous-espèces menacées d\'une même espèce repliée comptent 1', () => {
    // 91 (SSES, EN) + 92 (SSES, CR) → même espèce repliée cd_ref_sp=90. Statut lu sur le cd_ref
    // réel (les deux menacés) mais dénombrement dédupliqué par cd_ref_sp : menacees=1, nb_esp=1
    // → 100 %. Avant le fix (menacees sur cd_ref réel), on aurait eu 2/1 = 200 %.
    const rows = [
      { cd_ref: '91', cd_ref_sp: '90', famille: 'F', mois_obs: 1, an_obs: 2020, nb_obs: 1 },
      { cd_ref: '92', cd_ref_sp: '90', famille: 'F', mois_obs: 1, an_obs: 2020, nb_obs: 1 },
    ]
    const serie = radarFromRows(rows, { '91': { lrCode: 'EN' }, '92': { lrCode: 'CR' } })[0]
    expect(serie.raw.nb_esp).toBe(1)
    expect(serie.raw.taux_menacees).toBe(100)
  })

  it('aucune ligne → aucune série', () => {
    expect(radarFromRows([], {})).toEqual([])
  })
})

describe('chordGroupesStatutsFromRows (story 18-52, AC3) — matrice Groupes × Statuts LR', () => {
  // lrCode keyé cd_ref (statutsParEspece, contrat 17-2).
  const STATUTS: Record<string, { lrCode: string | null }> = {
    '1': { lrCode: 'VU' }, '2': { lrCode: 'LC' }, '3': { lrCode: null }, '4': { lrCode: 'XX' },
  }
  // Oiseaux nb_obs = 10+5+3 = 18 (cd_ref 1 distinct sur 2 lignes + cd_ref 2) ; Insectes = 20 (cd_ref 3).
  const ROWS = [
    { cd_ref: '1', group2_inpn: 'Oiseaux', nb_obs: 10 },
    { cd_ref: '1', group2_inpn: 'Oiseaux', nb_obs: 5 }, // même cd_ref → distinct counting = 1
    { cd_ref: '2', group2_inpn: 'Oiseaux', nb_obs: 3 },
    { cd_ref: '3', group2_inpn: 'Insectes', nb_obs: 20 },
  ]

  it('top-10 groupes par nb_obs DESC + 6 catégories LR ⇒ keys', () => {
    const res = chordGroupesStatutsFromRows(ROWS, STATUTS)!
    expect(res.keys).toEqual(['Insectes', 'Oiseaux', 'CR', 'EN', 'VU', 'NT', 'LC', 'Non évalué'])
  })

  it('compte les cd_ref DISTINCTS par (group2 × cat LR), matrice symétrique', () => {
    const { matrix, keys } = chordGroupesStatutsFromRows(ROWS, STATUTS)!
    const idx = (k: string) => keys.indexOf(k)
    // Oiseaux : cd_ref 1 (VU) + cd_ref 2 (LC) — '1' compté UNE fois malgré 2 lignes.
    expect(matrix[idx('Oiseaux')][idx('VU')]).toBe(1)
    expect(matrix[idx('Oiseaux')][idx('LC')]).toBe(1)
    expect(matrix[idx('VU')][idx('Oiseaux')]).toBe(1) // symétrie
    // Insectes : cd_ref 3 (lrCode null) → 'Non évalué'.
    expect(matrix[idx('Insectes')][idx('Non évalué')]).toBe(1)
  })

  it('lrCode null OU hors-liste → catégorie "Non évalué" (parité territoire)', () => {
    const rows = [{ cd_ref: '3', group2_inpn: 'A', nb_obs: 1 }, { cd_ref: '4', group2_inpn: 'A', nb_obs: 1 }, { cd_ref: '1', group2_inpn: 'A', nb_obs: 1 }]
    const { matrix, keys } = chordGroupesStatutsFromRows(rows, STATUTS)!
    const idx = (k: string) => keys.indexOf(k)
    // cd_ref 3 (null) + cd_ref 4 (XX, hors-liste) ⇒ 2 espèces 'Non évalué' ; cd_ref 1 (VU).
    expect(matrix[idx('A')][idx('Non évalué')]).toBe(2)
    expect(matrix[idx('A')][idx('VU')]).toBe(1)
  })

  it('group2 nul/vide ÉCARTÉ (anti dead-end, miroir groupesBubbleFromRows)', () => {
    // [20-2b] cd_ref frais 91/92 (≠ ROWS 1/2) : le repli par représentant (cd_ref_sp) collapse
    // par cd_ref ; réutiliser 1/2 avec un group2 nul/vide en 1ʳᵉ position poisonnerait le
    // représentant de l'espèce (group2 déterminé par cd_ref en réel → collision fixture uniquement).
    const rows = [{ cd_ref: '91', group2_inpn: null, nb_obs: 9 }, { cd_ref: '92', group2_inpn: '', nb_obs: 9 }, ...ROWS]
    const res = chordGroupesStatutsFromRows(rows, STATUTS)!
    expect(res.keys).not.toContain('Inconnu')
    expect(res.keys.filter((k) => k === '' || k == null)).toEqual([])
  })

  it('garde hasLRData : aucune espèce CR/EN/VU/NT/LC ⇒ null', () => {
    const rows = [{ cd_ref: '3', group2_inpn: 'Insectes', nb_obs: 5 }] // lrCode null ⇒ Non évalué seul
    expect(chordGroupesStatutsFromRows(rows, STATUTS)).toBeNull()
  })

  it('aucune ligne ⇒ null', () => {
    expect(chordGroupesStatutsFromRows([], STATUTS)).toBeNull()
  })
})

describe('chordGroupesStatutsFromStatutsEspeces (story 18-52 — repli verbatim cube /statuts)', () => {
  const esp = (cd: string, group2: string | null, lrCode: string | null, annees: { an_obs: number; nb_obs: number }[]): TaxonStatutCubeEspece => ({
    cd_ref: cd, group2_inpn: group2, lrCode, protege: false, znieff: false, annees,
  })
  const CUBE: TaxonStatutCubeEspece[] = [
    esp('1', 'Oiseaux', 'VU', [{ an_obs: 2019, nb_obs: 10 }, { an_obs: 2020, nb_obs: 5 }]),
    esp('2', 'Oiseaux', 'LC', [{ an_obs: 2020, nb_obs: 3 }]),
    esp('3', 'Insectes', null, [{ an_obs: 2021, nb_obs: 20 }]),
  ]

  it('AC3 — parité cube↔grain : ≡ chordGroupesStatutsFromRows sur le grain équivalent (deep-equal matrix+keys)', () => {
    // grain équivalent : une ligne par (cd_ref × année), mêmes totaux ; lookup lrCode reconstruit du cube.
    const grain = CUBE.flatMap((e) => e.annees.map((a) => ({ cd_ref: e.cd_ref, group2_inpn: e.group2_inpn, nb_obs: a.nb_obs })))
    const statuts = Object.fromEntries(CUBE.map((e) => [e.cd_ref, { lrCode: e.lrCode }]))
    expect(chordGroupesStatutsFromStatutsEspeces(CUBE)).toEqual(chordGroupesStatutsFromRows(grain, statuts))
  })

  it('group2 nul écarté + garde hasLRData partagées (cube)', () => {
    const cube = [esp('9', null, 'CR', [{ an_obs: 2020, nb_obs: 99 }]), ...CUBE]
    const res = chordGroupesStatutsFromStatutsEspeces(cube)!
    // Insectes nb_obs=20 > Oiseaux nb_obs=18 ; cd_ref 9 (group2 null) écarté malgré son CR.
    expect(res.keys).toEqual(['Insectes', 'Oiseaux', 'CR', 'EN', 'VU', 'NT', 'LC', 'Non évalué'])
  })

  it('cube sans statut LR (que Non évalué) ⇒ null', () => {
    expect(chordGroupesStatutsFromStatutsEspeces([esp('3', 'Insectes', null, [{ an_obs: 2020, nb_obs: 5 }])])).toBeNull()
  })

  it('cube vide ⇒ null', () => {
    expect(chordGroupesStatutsFromStatutsEspeces([])).toBeNull()
  })
})

describe('topEspecesFromRows (story 18-56, AC3) — top 15 espèces par nb_obs', () => {
  // Fixture grain-ligne : seules les colonnes lues (cd_ref/nb_obs/nom_vern/nom_valide/group2_inpn).
  function trow(cd_ref: string, nb_obs: number, nom_vern: string | null, nom_valide: string | null, group2_inpn: string | null) {
    return { cd_ref, nb_obs, nom_vern, nom_valide, group2_inpn }
  }

  const ROWS = [
    trow('11', 100, 'Merle noir', 'Turdus merula', 'Passereaux'),
    trow('12', 40, 'Pinson', 'Fringilla coelebs', 'Passereaux'),
    trow('11', 50, 'Merle noir', 'Turdus merula', 'Passereaux'), // même cd_ref → sommé
    trow('20', 80, null, 'Carabus auratus', 'Coléoptères'),
  ]

  it('somme nb_obs par cd_ref, groupe = group2 du 1er point, tri DESC + cd_ref ASC', () => {
    expect(topEspecesFromRows(ROWS)).toEqual([
      { cdRef: '11', nomVern: 'Merle noir', nomValide: 'Turdus merula', groupe: 'Passereaux', nbObs: 150 },
      { cdRef: '20', nomVern: 'Carabus auratus', nomValide: 'Carabus auratus', groupe: 'Coléoptères', nbObs: 80 },
      { cdRef: '12', nomVern: 'Pinson', nomValide: 'Fringilla coelebs', groupe: 'Passereaux', nbObs: 40 },
    ])
  })

  it('nomVern = nom_vern || nom_valide || cd_ref ; groupe nul → Autre', () => {
    expect(topEspecesFromRows([trow('5', 10, null, null, null)])).toEqual([
      { cdRef: '5', nomVern: '5', nomValide: '', groupe: 'Autre', nbObs: 10 },
    ])
  })

  it('tie-break cd_ref ASC à nb_obs égal', () => {
    const rows = [trow('30', 5, 'B', 'B', 'G'), trow('10', 5, 'A', 'A', 'G')]
    expect(topEspecesFromRows(rows).map((d) => d.cdRef)).toEqual(['10', '30'])
  })

  it('slice top 15 (17 espèces → 15 conservées, les 2 plus faibles écartées)', () => {
    const rows = Array.from({ length: 17 }, (_, i) => trow(String(i + 1), (i + 1) * 10, `sp${i}`, `Sp ${i}`, 'G'))
    const out = topEspecesFromRows(rows)
    expect(out).toHaveLength(15)
    expect(out[0]).toMatchObject({ cdRef: '17', nbObs: 170 }) // le plus fort en tête
    expect(out.some((d) => d.cdRef === '1')).toBe(false) // nb_obs=10, écarté
    expect(out.some((d) => d.cdRef === '2')).toBe(false) // nb_obs=20, écarté
  })

  it('aucune ligne → aucune barre', () => {
    expect(topEspecesFromRows([])).toEqual([])
  })

  it('parité hors-React : ≡ agrégation territoire buildTopEspecesData (hors highlight-filter)', () => {
    // Réplique inline de buildTopEspecesData (group by cd_ref, somme, top-15 DESC) sur le grain équivalent.
    const counts = new Map<string, { nbObs: number; nomVern: string; nomValide: string; groupe: string }>()
    for (const r of ROWS) {
      const ex = counts.get(r.cd_ref)
      if (ex) ex.nbObs += r.nb_obs
      else counts.set(r.cd_ref, { nbObs: r.nb_obs, nomVern: r.nom_vern || r.nom_valide || r.cd_ref, nomValide: r.nom_valide || '', groupe: r.group2_inpn || 'Autre' })
    }
    const territoire = [...counts.entries()]
      .map(([cdRef, c]) => ({ cdRef, nomVern: c.nomVern, nomValide: c.nomValide, groupe: c.groupe, nbObs: c.nbObs }))
      .sort((a, b) => b.nbObs - a.nbObs || Number(a.cdRef) - Number(b.cdRef))
      .slice(0, 15)
    expect(topEspecesFromRows(ROWS)).toEqual(territoire)
  })

  it('accord avec especesFromRows(...).slice(0,15) : même set/ordre top-15 (story 18-33)', () => {
    // Grain-ligne `com` (passe ficheBaseUniverse identité à filtre vide) — 17 espèces.
    const grain = Array.from({ length: 17 }, (_, i) => ({
      type_territoire: 'com', code_zone: '80021', nom_zone: 'Z', an_obs: 2020, mois_obs: 5,
      cd_ref: String(i + 1), nom_valide: `Sp ${i}`, nom_vern: `sp${i}`,
      group1_inpn: null, group2_inpn: 'Passereaux', ordre: null, famille: null, classe: null, phylum: null, regne: null,
      nb_obs: (i + 1) * 10,
    }))
    const fromEspeces = especesFromRows(grain, {}, EMPTY_FICHE_FILTERS, {}).slice(0, 15).map((e) => e.cd_ref)
    const fromTop = topEspecesFromRows(grain).map((d) => d.cdRef)
    expect(fromTop).toEqual(fromEspeces)
  })
})

describe('Story 20-2c — top & swarm repliés cd_ref_sp (représentant)', () => {
  it('topEspecesFromRows : ES + SSES même espèce → 1 barre, nb_obs sommé, cdRef = représentant (ES)', () => {
    const rows = [
      { cd_ref: '971791', cd_ref_sp: '971791', nb_obs: 10, nom_vern: 'Criquet', nom_valide: 'Gomphocerippus brunneus', group2_inpn: 'Insectes' },
      { cd_ref: '971792', cd_ref_sp: '971791', nb_obs: 4, nom_vern: null, nom_valide: 'G. b. brunneus', group2_inpn: 'Insectes' },
    ]
    expect(topEspecesFromRows(rows)).toEqual([
      { cdRef: '971791', nomVern: 'Criquet', nomValide: 'Gomphocerippus brunneus', groupe: 'Insectes', nbObs: 14 },
    ])
  })

  it('topEspecesFromRows = especesFromRows(...).slice(0,15) sur fixture à SSES (contrat 18-56 maintenu)', () => {
    const base = { type_territoire: 'com', code_zone: '80021', nom_zone: 'Z', an_obs: 2020, mois_obs: 5, nom_vern: null, group1_inpn: null, group2_inpn: 'Passereaux', ordre: null, famille: null, classe: null, phylum: null, regne: null } as const
    const grain = [
      { ...base, cd_ref: '971791', cd_ref_sp: '971791', nom_valide: 'Sp ES', nb_obs: 10 },
      { ...base, cd_ref: '971792', cd_ref_sp: '971791', nom_valide: 'Sp SSES', nb_obs: 4 },
      { ...base, cd_ref: '30', cd_ref_sp: '30', nom_valide: 'Autre', nb_obs: 20 },
    ]
    const fromEspeces = especesFromRows(grain, {}, EMPTY_FICHE_FILTERS, {}).slice(0, 15).map((e) => e.cd_ref)
    const fromTop = topEspecesFromRows(grain).map((d) => d.cdRef)
    expect(fromTop).toEqual(fromEspeces)
    expect(fromTop).toEqual(['30', '971791']) // 971792 replié sur 971791
  })

  it('swarmEspecesFromRows : ES + SSES même espèce → 1 datum, id = représentant (ES), nbObs sommé', () => {
    const rows = [
      { cd_ref: '971791', cd_ref_sp: '971791', nb_obs: 10, group2_inpn: 'Insectes', nom_valide: 'Gomphocerippus brunneus', nom_vern: 'Criquet' },
      { cd_ref: '971792', cd_ref_sp: '971791', nb_obs: 4, group2_inpn: 'Insectes', nom_valide: 'G. b. brunneus', nom_vern: null },
    ]
    expect(swarmEspecesFromRows(rows)).toEqual([
      { id: '971791', groupe: 'Insectes', nbObs: 14, nomValide: 'Gomphocerippus brunneus', nomVern: 'Criquet' },
    ])
  })

  it('feed sans cd_ref_sp → dédup identité (byte-identique pré-20-2c) sur top ET swarm', () => {
    const trows = [
      { cd_ref: '1', nb_obs: 10, nom_vern: null, nom_valide: 'A', group2_inpn: 'G' },
      { cd_ref: '2', nb_obs: 5, nom_vern: null, nom_valide: 'B', group2_inpn: 'G' },
    ]
    expect(topEspecesFromRows(trows).map((d) => d.cdRef)).toEqual(['1', '2'])
    const srows = trows.map((r) => ({ ...r }))
    expect(swarmEspecesFromRows(srows).map((d) => d.id)).toEqual(['1', '2'])
  })
})

describe('topEspecesFromStructure (story 18-56 — repli verbatim via cube /structure)', () => {
  const cube = [
    { cd_ref: '11', nom_valide: 'Turdus merula', nom_vern: 'Merle noir', group2_inpn: 'Passereaux', famille: 'Turdidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 100 }, { an_obs: 2021, nb_obs: 50 }] },
    { cd_ref: '20', nom_valide: 'Carabus auratus', nom_vern: null, group2_inpn: 'Coléoptères', famille: 'Carabidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2021, nb_obs: 80 }] },
  ]

  it('parité cube↔grain : ≡ topEspecesFromRows sur le grain équivalent', () => {
    const grain = cube.flatMap((e) => e.annees.map((a) => ({ cd_ref: e.cd_ref, nb_obs: a.nb_obs, nom_vern: e.nom_vern, nom_valide: e.nom_valide, group2_inpn: e.group2_inpn })))
    expect(topEspecesFromStructure(cube)).toEqual(topEspecesFromRows(grain))
  })

  it('agrège nb_obs par cd_ref (Merle 100+50=150 en tête)', () => {
    expect(topEspecesFromStructure(cube)).toEqual([
      { cdRef: '11', nomVern: 'Merle noir', nomValide: 'Turdus merula', groupe: 'Passereaux', nbObs: 150 },
      { cdRef: '20', nomVern: 'Carabus auratus', nomValide: 'Carabus auratus', groupe: 'Coléoptères', nbObs: 80 },
    ])
  })

  it('borne année appliquée AVANT agrégation (≥ 2021 : Merle 50/Carabus 80 ⇒ Carabus en tête)', () => {
    expect(topEspecesFromStructure(cube, { min: 2021, max: null })).toEqual([
      { cdRef: '20', nomVern: 'Carabus auratus', nomValide: 'Carabus auratus', groupe: 'Coléoptères', nbObs: 80 },
      { cdRef: '11', nomVern: 'Merle noir', nomValide: 'Turdus merula', groupe: 'Passereaux', nbObs: 50 },
    ])
  })

  it('cube vide → aucune barre (repli honnête)', () => {
    expect(topEspecesFromStructure([])).toEqual([])
  })
})
