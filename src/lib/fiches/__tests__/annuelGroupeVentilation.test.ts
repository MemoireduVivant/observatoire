// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-drill-annuelles-fiche-parite` — T1/T2/T3 : les deux cartes annuelles de la fiche
 * taxon descendent d'un cran au clic de légende, et leurs séries appartiennent au nœud cliqué.
 *
 * ⚠️ Tests PARAMÉTRÉS (`describe.each`) sur les DEUX cartes, jamais dupliqués : c'est la condition
 * posée par la story pour que la prochaine carte ventilée hérite du filet (18-67 et 18-68 ont été
 * livrées l'une après l'autre avec le MÊME oubli, sans que rien ne rougisse).
 *
 * ⚠️ Assertions INTERDITES par la story : aucun assert sur le compteur de filtres ni sur l'état
 * interne du store — c'est le compteur qui avait donné l'illusion que l'interaction marchait. On
 * assert donc sur `groupeCol` (ce qui empile les barres) et sur les CLÉS DE SÉRIES (ce que le
 * visiteur voit dans la légende).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  resolveAnnuelVentilationPlan,
  ventilerAnnuelGroupe,
} from '../annuelGroupeVentilation'
import { annuelGroupeFromRows, richesseGroupeFromRows } from '../crossFilterDerive'
import { ficheTaxoAccessor, ficheGroupeAccessor, type FicheGrainPredicateOpts } from '../selectors'
import type { ObservationFiltrableRow } from '../observationsFiltrablesQuery'
import type { FicheFilterState } from '../types'
import type { DrillAscendanceRow } from '../ficheDrillLevel'
import type { TaxonRang } from '@/components/fiche-taxon/FicheTaxon'

// ── Fixture : le cas d'origine de la story (classe Bivalvia, cd_ref 186321) ────────────────
// Sphaeriida porte DEUX familles (Pisidiidae, Sphaeriidae) — sans quoi « les familles de
// Sphaeriida et elles seules » serait indiscernable d'un singleton accidentel.
function row(p: Partial<ObservationFiltrableRow> & { cd_ref: string; an_obs: number }): ObservationFiltrableRow {
  return {
    type_territoire: 'com',
    code_zone: '80001',
    nom_zone: 'Zone',
    mois_obs: 6,
    nom_valide: null,
    nom_vern: null,
    group1_inpn: 'Mollusques',
    group2_inpn: 'Mollusques',
    ordre: null,
    famille: null,
    classe: 'Bivalvia',
    phylum: 'Mollusca',
    regne: 'Animalia',
    nb_obs: 1,
    ...p,
  }
}

const ROWS: ObservationFiltrableRow[] = [
  row({ cd_ref: '1', an_obs: 2020, ordre: 'Sphaeriida', famille: 'Sphaeriidae', nb_obs: 5 }),
  // ⚠️ Deux lignes de plus sur (Sphaeriidae × 2020), dont une qui REJOUE le `cd_ref` 1 : sans elles,
  // la cellule vaudrait `1` en richesse comme en volume et les deux sélecteurs seraient
  // INDISCERNABLES (cf. le test « Σ nb_obs ≠ COUNT DISTINCT » plus bas). Σ = 5+6+4 = 15 ; |{1,7}| = 2.
  row({ cd_ref: '1', an_obs: 2020, ordre: 'Sphaeriida', famille: 'Sphaeriidae', nb_obs: 6 }),
  row({ cd_ref: '7', an_obs: 2020, ordre: 'Sphaeriida', famille: 'Sphaeriidae', nb_obs: 4 }),
  row({ cd_ref: '2', an_obs: 2021, ordre: 'Sphaeriida', famille: 'Sphaeriidae', nb_obs: 3 }),
  row({ cd_ref: '3', an_obs: 2020, ordre: 'Sphaeriida', famille: 'Pisidiidae', nb_obs: 7 }),
  row({ cd_ref: '4', an_obs: 2021, ordre: 'Unionida', famille: 'Unionidae', nb_obs: 4 }),
  row({ cd_ref: '5', an_obs: 2020, ordre: 'Venerida', famille: 'Veneridae', nb_obs: 2 }),
  // Un ordre porté par un AUTRE group2 — sert au cas « group2 posé » (scoping par l'axe `groupe`).
  row({ cd_ref: '6', an_obs: 2020, group1_inpn: 'Autres', group2_inpn: 'Autres', ordre: 'Myida', famille: 'Myidae' }),
]

const ASCENDANCE: DrillAscendanceRow[] = ROWS.map((r) => ({
  group2: r.group2_inpn,
  ordre: r.ordre,
  famille: r.famille,
  nom_valide: r.nom_valide,
}))

function grainOptsFor(rang: TaxonRang): FicheGrainPredicateOpts<ObservationFiltrableRow> {
  return {
    taxoAccessor: ficheTaxoAccessor(rang as never),
    groupeAccessor: ficheGroupeAccessor(),
  }
}

const BASE: FicheFilterState = { temporal: null, geographic: null }

/**
 * Les deux cartes annuelles — mêmes règles de ventilation, seul le sélecteur diffère.
 *
 * `cellule2020` = valeur ATTENDUE de la cellule (Sphaeriidae × 2020) pour CETTE carte. Elle est le
 * seul point où les deux passes du `describe.each` divergent : `groupeCol` et `proj.keys` sont
 * indépendants du sélecteur, donc sans elle, échanger `annuelGroupeFromRows` et
 * `richesseGroupeFromRows` laisserait la suite ENTIÈREMENT VERTE — le paramétrage donnerait
 * l'illusion d'une couverture doublée pour une couverture inchangée.
 */
const CARTES = [
  { chart: 'observationsAnnuelles', selector: annuelGroupeFromRows, cellule2020: 15 }, // Σ nb_obs
  { chart: 'richesseAnnuelle', selector: richesseGroupeFromRows, cellule2020: 2 }, // |Set<cd_ref>|
] as const

describe.each(CARTES)('ventilation annuelle « $chart » (story backlog-drill-annuelles-fiche-parite)', ({ chart, selector, cellule2020 }) => {
  const ventiler = (rang: TaxonRang, filters: FicheFilterState) =>
    ventilerAnnuelGroupe({
      rang,
      filters,
      chart,
      rows: ROWS,
      ascendance: ASCENDANCE,
      selector,
      grainOpts: grainOptsFor(rang),
    })

  // ── T1 — la carte lit le maillon SUIVANT, pas le maillon actif ───────────────────────────
  it('T1 — un ordre posé sur une fiche classe empile par FAMILLE (maillon suivant), pas par ordre', () => {
    const filters: FicheFilterState = { ...BASE, taxo: ['Sphaeriida'], taxoCol: 'ordre' }
    expect(resolveAnnuelVentilationPlan('classe', filters).groupeCol).toBe('famille')
    expect(ventiler('classe', filters).groupeCol).toBe('famille')
  })

  // ── T2 — VERROU DE R1 : les séries appartiennent toutes au nœud cliqué ───────────────────
  it('T2 (verrou R1) — les séries sont les familles de Sphaeriida ET ELLES SEULES', () => {
    const filters: FicheFilterState = { ...BASE, taxo: ['Sphaeriida'], taxoCol: 'ordre' }
    const { proj } = ventiler('classe', filters)
    expect(proj?.keys).toEqual(['Pisidiidae', 'Sphaeriidae'])
    // Contre-preuve explicite : aucune famille d'un autre ordre de Bivalvia ne fuit.
    expect(proj?.keys).not.toContain('Unionidae')
    expect(proj?.keys).not.toContain('Veneridae')
  })

  // ── AC2 — la fratrie reste visible au terminal (la carte ne devient pas monochrome) ──────
  it('AC2 — au terminal (famille posée), la fratrie du parent est conservée (≥ 2 séries)', () => {
    const filters: FicheFilterState = { ...BASE, taxo: ['Sphaeriidae'], taxoCol: 'famille' }
    const { proj, groupeCol } = ventiler('classe', filters)
    expect(groupeCol).toBe('famille')
    expect(proj?.keys).toEqual(['Pisidiidae', 'Sphaeriidae'])
    expect(proj!.keys.length).toBeGreaterThan(1)
  })

  // ── Non-régression : l'état de DÉPART est inchangé (`nextCol = floor` au plancher) ───────
  it('plancher (aucun drill) — empile au niveau de DÉPART de la fiche (ordre pour une classe)', () => {
    const { groupeCol, proj, ventilated } = ventiler('classe', BASE)
    expect(ventilated).toBe(true)
    expect(groupeCol).toBe('ordre')
    expect(proj?.keys).toEqual(['Myida', 'Sphaeriida', 'Unionida', 'Venerida'])
  })

  it('rang feuille (fiche famille) — aucune descendance ⇒ pas de ventilation (repli mono-série)', () => {
    const out = ventiler('famille', BASE)
    expect(out.ventilated).toBe(false)
    expect(out.groupeCol).toBeNull()
    expect(out.proj).toBeNull()
  })

  // ── ADR-18D-07 — le sélecteur de la carte est bien LE SIEN ────────────────────────────────
  it('Σ nb_obs ≠ COUNT DISTINCT : la cellule porte la métrique de CETTE carte (ADR-18D-07)', () => {
    // Sans cette assertion, les deux passes du `describe.each` assertent strictement la même chose
    // (`groupeCol` + `proj.keys`, tous deux indépendants du sélecteur) et les deux cartes
    // deviennent interchangeables — alors que c'est précisément cette distinction qui fait
    // qu'elles restent DEUX cartes. Elle porte sur ce que le visiteur lit dans la barre.
    const filters: FicheFilterState = { ...BASE, taxo: ['Sphaeriida'], taxoCol: 'ordre' }
    const { proj } = ventiler('classe', filters)
    const cellule = proj!.data.find((d) => String(d.year) === '2020')!
    expect(cellule.Sphaeriidae).toBe(cellule2020)
  })

  it('group2 posé (axe `groupe`) — descend sur l\'ordre ET reste scopé au group2 cliqué', () => {
    const filters: FicheFilterState = { ...BASE, groupe: 'Mollusques' }
    const { groupeCol, proj } = ventiler('classe', filters)
    expect(groupeCol).toBe('ordre')
    expect(proj?.keys).toEqual(['Sphaeriida', 'Unionida', 'Venerida'])
    expect(proj?.keys).not.toContain('Myida') // porté par le group2 « Autres »
  })
})

// ── Le plan de ventilation, isolé (les 3 états et leur `excludeAxis`) ──────────────────────
describe('resolveAnnuelVentilationPlan — les 3 états de la règle', () => {
  it('plancher : auto-exclusion de l\'axe (statu quo — toute la cohorte de départ reste visible)', () => {
    expect(resolveAnnuelVentilationPlan('classe', BASE)).toEqual({
      groupeCol: 'ordre',
      seriesAxis: 'taxo',
      excludeAxis: 'taxo',
      scopedToParent: false,
      restrictToSiblings: false,
    })
  })

  it('descente : AUCUNE exclusion — le filtre porté par l\'axe unique EST le filtre PARENT (R1)', () => {
    expect(
      resolveAnnuelVentilationPlan('classe', { ...BASE, taxo: ['Sphaeriida'], taxoCol: 'ordre' }),
    ).toEqual({
      groupeCol: 'famille',
      seriesAxis: 'taxo',
      excludeAxis: undefined,
      scopedToParent: true,
      restrictToSiblings: false,
    })
  })

  it('terminal : auto-exclusion + restriction à la fratrie (sinon toutes les familles de la fiche)', () => {
    expect(
      resolveAnnuelVentilationPlan('classe', { ...BASE, taxo: ['Sphaeriidae'], taxoCol: 'famille' }),
    ).toEqual({
      groupeCol: 'famille',
      seriesAxis: 'taxo',
      excludeAxis: 'taxo',
      scopedToParent: false,
      restrictToSiblings: true,
    })
  })

  it('un group2 posé descend sur `ordre` — l\'axe porteur est `groupe`, jamais `taxo`', () => {
    const plan = resolveAnnuelVentilationPlan('classe', { ...BASE, groupe: 'Mollusques' })
    expect(plan.groupeCol).toBe('ordre')
    expect(plan.scopedToParent).toBe(true)
    expect(plan.excludeAxis).toBeUndefined()
  })

  it('une fiche phylum au plancher part de `classe`, et un `classe` posé descend sur `group2`', () => {
    expect(resolveAnnuelVentilationPlan('phylum', BASE).groupeCol).toBe('classe')
    const plan = resolveAnnuelVentilationPlan('phylum', { ...BASE, taxo: ['Bivalvia'], taxoCol: 'classe' })
    expect(plan.groupeCol).toBe('group2')
    expect(plan.seriesAxis).toBe('groupe')
  })
})

// ── AC6/AC7 — le plancher ne promet plus rien, et les DEUX jumelles le disent pareil ──────────
// La règle d'affordance vit forcément DUPLIQUÉE dans les deux composants de présentation
// (invariant props-only 16-5/16-6 : aucune logique du binding n'y descend). C'est exactement la
// figure qui a produit le défaut d'origine — 18-67 puis 18-68, la même omission deux fois, sans
// un test rouge. La règle des 3 états, elle, a été extraite dans un module pur ; celle-ci ne
// pouvait pas l'être, donc on la garde par grep sur les DEUX fichiers à la fois : si un seul des
// jumeaux perd sa prop, sa condition ou son message, la garde rougit.
//
// ⚠️ Garde de CÂBLAGE, pas de rendu : elle prouve que la règle est présente et identique des deux
// côtés, jamais ce que Nivo peint. Le rendu reste couvert par la revue navigateur (T2bis).
const PRESENTATIONS = ['ObservationsAnnuellesBarPresentation', 'RichesseAnnuelleBarPresentation'] as const

describe.each(PRESENTATIONS)('AC6/AC7 — affordance de légende au plancher : %s', (fichier) => {
  const SRC = readFileSync(
    join(__dirname, '../../../components/dashboards/presentation', `${fichier}.tsx`),
    'utf8',
  )

  it('déclare la prop `legendTerminal` (le plancher est une INFORMATION reçue, pas devinée)', () => {
    expect(SRC).toMatch(/legendTerminal\?:\s*boolean/)
  })

  it('AC6 — le clic de légende est gaté par `legendTerminal` (pas de clic mort au plancher)', () => {
    // `legendClickable` doit conjoindre les trois conditions ; c'est LUI qui pilote `onClick`.
    expect(SRC).toMatch(/const legendClickable\s*=[^\n]*legendDim[^\n]*onSelect[^\n]*!legendTerminal/)
    expect(SRC).toMatch(/onClick:\s*legendClickable/)
    // Verrou dirigé : plus aucun `onClick` ne doit se rebrancher directement sur `legendDim &&
    // onSelect` — c'est la forme d'AVANT le correctif, celle qui laissait la légende vivante.
    expect(SRC).not.toMatch(/onClick:\s*legendDim && onSelect/)
  })

  it('AC7 — au plancher le tooltip ANNONCE le cul-de-sac, hors ventilation il se TAIT', () => {
    // Trois branches distinctes, et l'ordre compte : promesse si cliquable, mention si terminal,
    // silence sinon (repli mono-série — pas un plancher, ne pas y écrire « dernier niveau »).
    expect(SRC).toContain('Dernier niveau détaillé disponible')
    expect(SRC).toMatch(/legendClickable[\s\S]{0,120}Cliquez sur la légende[\s\S]{0,160}legendTerminal[\s\S]{0,120}Dernier niveau détaillé disponible/)
  })
})
