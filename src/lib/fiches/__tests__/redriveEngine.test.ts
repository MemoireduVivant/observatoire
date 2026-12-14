// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du MOTEUR DE RE-DÉRIVATION GRAIN-LIGNE GÉNÉRALISÉ (story 18-33).
 *
 * Structure TDD du refactor (ordre non négociable) :
 *  - §T1 (FILET ISO-PHÉNO, AC4) : fige la composition phéno ACTUELLE (inline dans
 *    `FicheCrossFilterBindingBase`) en valeurs golden. VERT sur le code actuel AVANT
 *    toute extraction — c'est le filet qui prouve que le moteur ne régresse pas la phéno.
 *  - §T2 (AC1) : prouve que `redriveSurface(...)` (moteur générique extrait) produit
 *    EXACTEMENT la composition inline (et donc les golden). ROUGE si le moteur diverge.
 *  - §grainSkipped (AC5) : projection PURE de l'état dégradé existant (jamais une
 *    nouvelle détection/seuil).
 */
import { describe, it, expect } from 'vitest'
import {
  filterRowsExcludingAxis,
  ficheBaseUniverse,
} from '../selectors'
import { phenoFromRows } from '../crossFilterDerive'
import { redriveSurface, isGrainSkipped } from '../redriveEngine'
import { EMPTY_FICHE_FILTERS } from '../filterEngine'
import type { TerritoireBreakdownRow } from '../territoiresQuery'
import type { FicheFilterState } from '../types'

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

/**
 * Composition phéno LEGACY — copie LITTÉRALE de l'inline `FicheCrossFilterBindingBase`
 * (branche re-dérivation, [FicheCrossFilterBindingBase.tsx:182]) AVANT extraction. C'est
 * la référence d'iso-comportement : le moteur extrait doit lui être byte-identique.
 */
function legacyPheno(rows: TerritoireBreakdownRow[], filters: FicheFilterState, currentYear?: number) {
  return phenoFromRows(
    filterRowsExcludingAxis(ficheBaseUniverse(rows, filters, currentYear), filters, 'mois'),
  )
}

// Matière UNION (15-5) : com + une couche epci dupliquée (doit être écartée par
// `ficheBaseUniverse` quand aucun lieu n'est posé — anti double-comptage bug 3439).
const ROWS: TerritoireBreakdownRow[] = [
  row({ code_zone: '80001', an_obs: 2019, mois_obs: 3, nb_obs: 12 }),
  row({ code_zone: '80001', an_obs: 2020, mois_obs: 4, nb_obs: 9 }),
  row({ code_zone: '80001', an_obs: 2020, mois_obs: 6, nb_obs: 7 }),
  row({ code_zone: '80002', an_obs: 2020, mois_obs: 6, nb_obs: 5 }),
  row({ code_zone: '80001', an_obs: 2021, mois_obs: 6, nb_obs: 4 }),
  // couche cross-VM dupliquée — gonflerait la phéno sans ficheBaseUniverse.
  row({ type_territoire: 'epci', code_zone: 'E1', an_obs: 2020, mois_obs: 6, nb_obs: 100 }),
]

// Scénarios qui empruntent la BRANCHE RE-DÉRIVATION (axe géo OU borne année actif).
const SCENARIOS: Array<{ nom: string; filters: FicheFilterState; currentYear?: number; golden: { mois_obs: number; nb_obs: number }[] }> = [
  {
    nom: 'borne année « Depuis 2020 » sans lieu (univers com, epci écarté)',
    filters: { ...EMPTY_FICHE_FILTERS, annee: { min: 2020, max: null }, excludeIncompleteYear: false },
    golden: [
      { mois_obs: 4, nb_obs: 9 },
      { mois_obs: 6, nb_obs: 16 }, // 7 + 5 + 4
    ],
  },
  {
    nom: 'lieu 80001 posé (ficheBaseUniverse garde tout, filterRows épingle la zone)',
    filters: { ...EMPTY_FICHE_FILTERS, geographic: '80001', excludeIncompleteYear: false },
    golden: [
      { mois_obs: 3, nb_obs: 12 },
      { mois_obs: 4, nb_obs: 9 },
      { mois_obs: 6, nb_obs: 11 }, // 7 + 4
    ],
  },
  {
    nom: 'borne année + mois 6 (le mois est SURLIGNAGE : exclu du filtrage ⇒ tous les mois restent)',
    filters: { ...EMPTY_FICHE_FILTERS, annee: { min: 2020, max: null }, temporal: 6, excludeIncompleteYear: false },
    golden: [
      { mois_obs: 4, nb_obs: 9 },
      { mois_obs: 6, nb_obs: 16 },
    ],
  },
  {
    nom: 'borne année + exclusion « année en cours » (currentYear=2021 ⇒ 2021 retirée)',
    filters: { ...EMPTY_FICHE_FILTERS, annee: { min: 2019, max: null }, excludeIncompleteYear: true },
    currentYear: 2021,
    golden: [
      { mois_obs: 3, nb_obs: 12 },
      { mois_obs: 4, nb_obs: 9 },
      { mois_obs: 6, nb_obs: 12 }, // 7 + 5 (2021 exclu)
    ],
  },
]

describe('§T1 — FILET ISO-PHÉNO (AC4) : golden de la composition phéno actuelle', () => {
  for (const s of SCENARIOS) {
    it(`legacy === golden — ${s.nom}`, () => {
      expect(legacyPheno(ROWS, s.filters, s.currentYear)).toEqual(s.golden)
    })
  }
})

describe('§T2 — MOTEUR GÉNÉRIQUE (AC1) : redriveSurface ≡ composition inline', () => {
  for (const s of SCENARIOS) {
    it(`redriveSurface === legacy === golden — ${s.nom}`, () => {
      const out = redriveSurface(ROWS, s.filters, phenoFromRows, {
        excludeAxis: 'mois',
        currentYear: s.currentYear,
      })
      expect(out).toEqual(legacyPheno(ROWS, s.filters, s.currentYear))
      expect(out).toEqual(s.golden)
    })
  }

  it('sans excludeAxis : applique filterRows COMPLET (intersection de tous les axes)', () => {
    // mois 6 N'EST PLUS neutralisé ⇒ seule la matière de juin survit (parité KPI/especes).
    const filters: FicheFilterState = { ...EMPTY_FICHE_FILTERS, temporal: 6, geographic: '80001', excludeIncompleteYear: false }
    const out = redriveSurface(ROWS, filters, phenoFromRows, {})
    expect(out).toEqual([{ mois_obs: 6, nb_obs: 11 }]) // 80001 juin : 7 + 4
  })
})

describe('§excludeYearSelection (story 18-34, AC1) — P14 2ᵉ étage : garde la borne, neutralise le set', () => {
  // Matière agrégée mono-zone sur 3 années (2019/2020/2021) — l'abscisse est l'année.
  const annuelRows: TerritoireBreakdownRow[] = [
    row({ an_obs: 2019, mois_obs: 6, nb_obs: 12 }),
    row({ an_obs: 2020, mois_obs: 6, nb_obs: 9 }),
    row({ an_obs: 2021, mois_obs: 6, nb_obs: 4 }),
  ]
  const annuel = (rows: ReadonlyArray<{ an_obs: number; nb_obs: number }>) =>
    [...rows].reduce<Record<number, number>>((acc, r) => ({ ...acc, [r.an_obs]: (acc[r.an_obs] ?? 0) + r.nb_obs }), {})

  it('borne « Depuis 2020 » + SET [2020] : la borne CLIPPE (2019 tombe), le set est NEUTRALISÉ (2021 RESTE)', () => {
    const filters: FicheFilterState = {
      ...EMPTY_FICHE_FILTERS,
      annee: { min: 2020, max: null },
      selectedAnnees: [2020],
    }
    const out = redriveSurface(annuelRows, filters, (rows) => annuel(rows), { excludeYearSelection: true })
    // 2019 clippé par la borne ; 2020 ET 2021 présents (le set ne s'applique PAS — anti-effondrement).
    expect(out).toEqual({ 2020: 9, 2021: 4 })
  })

  it('SANS excludeYearSelection : `filterRows` COMPLET applique le set ⇒ axe X effondré (1 seule barre)', () => {
    const filters: FicheFilterState = { ...EMPTY_FICHE_FILTERS, selectedAnnees: [2020] }
    const out = redriveSurface(annuelRows, filters, (rows) => annuel(rows), {})
    expect(out).toEqual({ 2020: 9 }) // démonstration de l'effondrement que le mode P14 évite
  })

  it('garde : `excludeAxis` et `excludeYearSelection` sont mutuellement exclusifs (throw)', () => {
    expect(() =>
      redriveSurface(annuelRows, EMPTY_FICHE_FILTERS, (rows) => annuel(rows), {
        excludeAxis: 'mois',
        excludeYearSelection: true,
      }),
    ).toThrow(/mutuellement exclusif/i)
  })
})

describe('§grainSkipped (AC5) — projection PURE de l\'état dégradé existant', () => {
  it('dégradé volume (donneesVolumineuses) + matière grain absente ⇒ true', () => {
    expect(isGrainSkipped({ donneesVolumineuses: true, grainRowsLength: 0 })).toBe(true)
  })
  it('matière grain SERVIE ⇒ false (re-dérivation possible)', () => {
    expect(isGrainSkipped({ donneesVolumineuses: false, grainRowsLength: 42 })).toBe(false)
  })
  it('override serveur résolu (17-7) ⇒ false même en volume (la matière re-fetchée rétablit)', () => {
    expect(isGrainSkipped({ donneesVolumineuses: true, grainRowsLength: 0, serverBacked: true })).toBe(false)
  })
})
