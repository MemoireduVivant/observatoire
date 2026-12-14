// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * VENTILATION des deux cartes ANNUELLES de la fiche taxon — « Observations par année » (18-67) et
 * « Richesse par année » (18-68). Story `backlog-drill-annuelles-fiche-parite`.
 *
 * ## Pourquoi ce module existe
 * Les deux cartes ont été rendues ventilables l'une après l'autre, **après** la story 18-64 qui a
 * créé la pilule de drill, et aucune des deux n'y a été raccordée : elles lisaient le maillon
 * **ACTIF** (`currentCol ?? floor`) au lieu du maillon **SUIVANT**, donc un clic de légende posait
 * bien le filtre sans jamais faire descendre les barres. Le défaut est passé DEUX FOIS parce que la
 * règle vivait, dupliquée, dans deux `useMemo` d'un composant React — inatteignable par un test
 * unitaire. Elle vit ici, une seule fois, et les deux cartes n'en sont plus que des appelants.
 *
 * ## La règle : TROIS états, et leur `excludeAxis` diffère
 * La fiche n'a **qu'UN axe taxo** (poser `famille` REMPLACE `ordre`), là où le territoire a quatre
 * clés séparées et garde donc son parent gratuitement ([taxonomicDrilldown.ts] `PARENT_FILTER_KEY`).
 * Tout tient à ce que l'unique axe désigne, selon l'état :
 *
 * | État | `groupeCol` | ce que porte l'axe | `excludeAxis` |
 * |---|---|---|---|
 * | plancher (`currentCol = null`) | `floor` | rien de la chaîne | l'axe (statu quo) |
 * | **descente** (`nextCol` posé) | `nextCol` | le **PARENT** du niveau affiché | **aucun** |
 * | terminal (`nextCol = null`) | `currentCol` | le niveau **AFFICHÉ** lui-même | l'axe + fratrie |
 *
 * ⚠️ **La ligne du milieu est le correctif de R1, et elle est contre-intuitive.** Le réflexe est de
 * s'auto-exclure partout (« sinon la pile s'effondre sur une série unique ») — c'est ce que faisaient
 * les deux cartes, et c'est juste aux deux autres lignes. En descente, s'exclure jette le filtre
 * PARENT : après un clic sur l'ordre Sphaeriida, la carte affichait **toutes les familles de
 * Bivalvia** au lieu des seules familles de Sphaeriida. La pile ne s'effondre pas pour autant :
 * le niveau affiché (`nextCol`) est STRICTEMENT SOUS le niveau filtré, donc il garde plusieurs
 * valeurs. Ne pas « harmoniser » les trois lignes sur la même valeur.
 *
 * ⚠️ Au **terminal** en revanche, l'auto-exclusion est indispensable (le filtre porte sur la colonne
 * affichée ⇒ une seule série sinon) mais elle ne suffit pas : elle rend toute la cohorte du rang de
 * la fiche. On restreint alors à la **fratrie du parent immédiat**, re-dérivée des rows d'ascendance
 * (`resolveDrill`, S1) — patron repris VERBATIM d'`evolutionGroupesProj`, pas réinventé.
 *
 * Module **PUR** : zéro React, zéro store, zéro `pg`. Il ne fait que composer trois purs existants
 * (`getFicheDrillLevel`, `redriveSurface`, `resolveDrill`). Importable serveur ET client.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par les présentations des barres annuelles (`ObservationsAnnuellesBarPresentation`, `RichesseAnnuelleBarPresentation`).
import { getFicheDrillLevel, resolveDrill, type TaxoCol, type DrillAscendanceRow } from './ficheDrillLevel'
import { redriveSurface } from './redriveEngine'
import type { FicheFilterableRow, FicheGrainPredicateOpts } from './selectors'
import type { EvolutionGroupesProjection } from './crossFilterDerive'
import type { FicheFilterState } from './types'
import type { TaxonRang } from '@/components/fiche-taxon/FicheTaxon'

/** Axe store qui PORTE la colonne d'empilement courante (`group2` vit sur l'axe `groupe`). */
export type AnnuelSeriesAxis = 'groupe' | 'taxo'

/** Plan de ventilation d'une carte annuelle — la règle des 3 états, sous forme de données. */
export interface AnnuelVentilationPlan {
  /** Colonne d'empilement des barres. `null` ⇒ aucune descendance ⇒ repli mono-série. */
  groupeCol: TaxoCol | null
  /** Axe store porteur de `groupeCol` (`null` avec `groupeCol` null). */
  seriesAxis: AnnuelSeriesAxis | null
  /**
   * Axe à NEUTRALISER du redrive. `undefined` = **tous** les filtres s'appliquent, ce qui est
   * exactement ce qu'il faut en descente (l'axe porte alors le parent — cf. R1 en tête de module).
   */
  excludeAxis: AnnuelSeriesAxis | undefined
  /** `true` ⇒ on affiche l'ENFANT d'un maillon actif : le filtre parent doit s'appliquer. */
  scopedToParent: boolean
  /** `true` ⇒ terminal : restreindre les séries à la fratrie du parent (sinon toute la cohorte). */
  restrictToSiblings: boolean
}

/**
 * Résout le plan de ventilation d'une carte annuelle (PUR, T1/T2 de la story).
 *
 * `nextCol ?? currentCol ?? floor` : `nextCol` couvre nativement le plancher (`nextCol = floor`
 * quand `currentCol === null`, [taxoChain.ts] étape 4) — l'état initial est donc INCHANGÉ — et vaut
 * `null` au terminal, d'où le repli sur `currentCol` qui ne descend jamais sous la feuille.
 */
export function resolveAnnuelVentilationPlan(
  rang: TaxonRang,
  filters: FicheFilterState,
): AnnuelVentilationPlan {
  const { currentCol, nextCol, floor } = getFicheDrillLevel(rang, filters)
  const groupeCol = nextCol ?? currentCol ?? floor
  if (groupeCol === null) {
    // Rang feuille (fiche `famille`/`espece`) : chaîne descendante vide ⇒ rien à ventiler.
    return {
      groupeCol: null,
      seriesAxis: null,
      excludeAxis: undefined,
      scopedToParent: false,
      restrictToSiblings: false,
    }
  }
  const seriesAxis: AnnuelSeriesAxis = groupeCol === 'group2' ? 'groupe' : 'taxo'
  // Descente = un maillon est actif ET il reste un cran sous lui. C'est le SEUL état où l'axe
  // porte le parent du niveau affiché — donc le seul où il ne faut pas s'en exclure.
  const scopedToParent = currentCol !== null && nextCol !== null
  return {
    groupeCol,
    seriesAxis,
    excludeAxis: scopedToParent ? undefined : seriesAxis,
    scopedToParent,
    restrictToSiblings: !scopedToParent && currentCol !== null,
  }
}

/** Sortie de la ventilation — forme conservée telle quelle par les deux call-sites du binding. */
export interface AnnuelVentilationResult {
  /** `false` ⇒ le call-site rend son repli mono-série VERBATIM (AC4/AC6 de 18-67/18-68). */
  ventilated: boolean
  proj: EvolutionGroupesProjection | null
  groupeCol: TaxoCol | null
}

/**
 * Projette une carte annuelle ventilée (PUR). `selector` est le réducteur propre à la carte
 * (`annuelGroupeFromRows` = Σ nb_obs / `richesseGroupeFromRows` = COUNT DISTINCT) — c'est la SEULE
 * chose qui distingue les deux cartes, distinction sémantique non négociable (ADR-18D-07).
 *
 * ⚠️ `selectedAnnees` est STRIPÉ avant le redrive : le SET d'années est un SURLIGNAGE possédé
 * (Décision C) — sans ce strip, cliquer une année réduirait la carte à une seule barre. La BORNE
 * `annee`, elle, est conservée (elle clippe légitimement l'axe X).
 */
export function ventilerAnnuelGroupe<R extends FicheFilterableRow>(params: {
  rang: TaxonRang
  filters: FicheFilterState
  /** Clé de carte — sert au `terminalRangFor` de `resolveDrill` (fratrie terminale). */
  chart: string
  rows: R[]
  /**
   * Matière DISTINCTE de la fiche (story comptage 3, D2) — `null` si absente. ⛔ Obligatoire : la
   * carte « observations annuelles ventilée » somme `nb_obs`, donc sa source décide de sa pente.
   */
  distinct: R[] | null
  /** Ascendance dénormalisée des rows (lecture seule) — matière de la fratrie terminale. */
  ascendance: readonly DrillAscendanceRow[]
  selector: (rows: R[], opts: { groupeCol: TaxoCol }) => EvolutionGroupesProjection
  grainOpts?: FicheGrainPredicateOpts<R>
  currentYear?: number
}): AnnuelVentilationResult {
  const { rang, filters, chart, rows, distinct, ascendance, selector, grainOpts, currentYear } = params
  const plan = resolveAnnuelVentilationPlan(rang, filters)
  const groupeCol = plan.groupeCol
  if (groupeCol === null) return { ventilated: false, proj: null, groupeCol: null }

  const proj = redriveSurface(
    rows,
    { ...filters, selectedAnnees: [] },
    (filtered) => selector(filtered, { groupeCol }),
    { grainOpts, currentYear, excludeAxis: plan.excludeAxis, distinct: distinct ?? null },
  )
  if (!plan.restrictToSiblings) return { ventilated: true, proj, groupeCol }

  // Terminal : l'auto-exclusion ci-dessus a rendu TOUTE la cohorte du rang de la fiche. On la
  // restreint à la fratrie du parent immédiat (patron `evolutionGroupesProj`, S1/D3). `resolveDrill`
  // retombe au plancher (modèle inerte, `terminal:false`) sur tout état incohérent ⇒ on sert alors
  // la projection non restreinte plutôt qu'une carte vide.
  const drill = resolveDrill(chart, rang, filters, ascendance)
  if (!drill.terminal) return { ventilated: true, proj, groupeCol }
  const sib = new Set(drill.siblings)
  const keys = proj.keys.filter((k) => sib.has(k))
  const data = proj.data.map((row) => {
    const kept: Record<string, number | string> = { year: row.year }
    keys.forEach((k) => { kept[k] = row[k] ?? 0 })
    return kept
  })
  return { ventilated: true, proj: { data, keys, years: proj.years }, groupeCol }
}
