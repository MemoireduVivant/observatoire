// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { FilterState } from '../types'
import { resolveTaxoChain } from '@/lib/drill/taxoChain'

export type TaxonomicField = 'groupe' | 'group2' | 'ordre' | 'famille'

export type TaxonomicFilterKey =
  | 'selectedGroupe'
  | 'selectedGroup2'
  | 'selectedOrdre'
  | 'selectedFamille'

export interface TaxonomicDrillResult {
  field: TaxonomicField
  ownFilterKey: TaxonomicFilterKey
}

/**
 * Chaîne de drill TERRITOIRE — ordonnée du plus HAUT au plus PROFOND (4 niveaux fixes).
 * Tête `groupe` (Group1 INPN) divergente de la fiche (rangs linnéens) ; queue partagée
 * `group2→ordre→famille`. S6 : c'est la chaîne passée au réducteur commun `taxoChain`,
 * avec `root = null` (racine neutre) ⇒ **cas dégénéré** (aucune borne, chaîne complète).
 */
export const TERRITOIRE_CHAIN: readonly TaxonomicField[] = [
  'groupe',
  'group2',
  'ordre',
  'famille',
] as const

/** Clé de filtre propre à chaque niveau (reprojection du retour legacy `{field, ownFilterKey}`). */
const FIELD_FILTER_KEY: Record<TaxonomicField, TaxonomicFilterKey> = {
  groupe:  'selectedGroupe',
  group2:  'selectedGroup2',
  ordre:   'selectedOrdre',
  famille: 'selectedFamille',
}

/** Prédicat « ce niveau porte une valeur » (les 4 clés territoire SÉPARÉES). */
function isFieldActif(filters: FilterState, c: TaxonomicField): boolean {
  return !!filters[FIELD_FILTER_KEY[c]]
}

/**
 * Retourne le niveau taxonomique à afficher dans un graphique en drill-down,
 * un cran EN DESSOUS du filtre taxonomique le plus profond actif.
 *
 * Adaptateur mince (S6) : délègue l'algorithme de chaîne au réducteur PUR commun `taxoChain`
 * (chaîne `TERRITOIRE_CHAIN`, `root = null` ⇒ cas dégénéré sans borne), puis reprojette sur le
 * retour legacy `{field, ownFilterKey}`. `field` = niveau AFFICHÉ = un cran sous le maillon actif
 * le plus profond (`nextCol`), plafonné au plus profond quand la chaîne est épuisée
 * (`selectedFamille` posé ⇒ `nextCol` null ⇒ on reste à `famille`). `ownFilterKey` = clé de ce
 * niveau (filtre déclenché par un clic sur la légende au niveau retourné).
 */
export function getTaxonomicDrillLevel(filters: FilterState): TaxonomicDrillResult {
  const { currentCol, nextCol } = resolveTaxoChain<TaxonomicField>({
    chain: TERRITOIRE_CHAIN,
    root: null,
    isActive: (c) => isFieldActif(filters, c),
  })
  // Chaîne territoire jamais vide + `root=null` ⇒ `nextCol` (= floor au plancher) toujours posé
  // hors épuisement ; à l'épuisement (`selectedFamille`) on plafonne sur `currentCol`.
  const field: TaxonomicField = nextCol ?? currentCol ?? 'groupe'
  return { field, ownFilterKey: FIELD_FILTER_KEY[field] }
}

/* ────────────────────────────────────────────────────────────────────────────
 * Story S5 (correctif drill gestuel + grisage terminal, ADR-18Cx-01 D3/D4).
 *
 * Bloc 100 % ADDITIF posé À CÔTÉ de `getTaxonomicDrillLevel` (réutilisé tel quel,
 * jamais muté — ses 6 tests restent verts). Miroir TERRITOIRE de `FicheDrillModel`
 * (S1, `src/lib/fiches/ficheDrillLevel.ts`) : fournit aux 4 conteneurs « par groupe »
 * (`GroupBubble`/`HeatmapMoisGroupe`/`RichesseAnnuelleBar`/`ChordGroupesStatuts`) le
 * **modèle de drill terminal** — au niveau terminal d'un graphique, CONSERVER la fratrie
 * du parent (les frères du nœud cliqué) au lieu de s'effondrer sur un cercle/ligne/série
 * unique (D3), le nœud sélectionné gardant sa couleur d'origine (D4).
 *
 * ── Divergence ASSUMÉE vs `resolveDrill` (S1, fiche) ──────────────────────────
 * La fiche a UN seul axe taxo (`filters.taxo` + `taxoCol`) : poser `famille` REMPLACE
 * `ordre` ⇒ le parent est PERDU ⇒ `resolveDrill` doit le re-dériver depuis les **rows**
 * d'ascendance dénormalisées. Le TERRITOIRE a 4 clés de filtre SÉPARÉES
 * (`selectedGroupe`/`selectedGroup2`/`selectedOrdre`/`selectedFamille`) : poser
 * `selectedFamille` n'efface PAS `selectedOrdre` ⇒ le parent est RETENU dans l'état QUAND on
 * est arrivé par le drill. ⚠️ Une famille se pose aussi directement, sans son ordre : ce cas lit
 * le catalogue d'espèces, dans `filtresFratrie` (plus bas). Hors de ce cas, pas besoin de rows. La fratrie (`siblings`) est obtenue par le
 * conteneur en EXCLUANT le filtre propre du niveau affiché (`{ ...filters,
 * [ownFilterKey]: null }`) — le parent reste appliqué via sa propre clé, donc la cohorte
 * dérivée des observations est nativement scopée au parent (≥ 2 dès que la cohorte réelle
 * ≥ 2 ; jamais réduite au singleton artificiel). Le contrat `{ terminal, siblings }` du
 * cadrage est ainsi honoré au niveau du COMPORTEMENT OBSERVABLE, pas par copie de
 * l'implémentation rows-based. Le moteur commun (S6, `src/lib/drill/taxoChain.ts`)
 * réconciliera les deux : territoire = chaîne complète dans l'état ; fiche = single-axe borné.
 *
 * Garde-fou pureté : aucune importation supplémentaire (NI store, NI React, NI `pg`, NI
 * `ficheDrillLevel.ts` — modules miroirs séparés, AD1/CS4).
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Clé du filtre PARENT (cran au-dessus dans `groupe → group2 → ordre → famille`) du
 * niveau affiché. Exposée pour documentation/cohérence : la fratrie n'a PAS besoin d'être
 * recalculée ici (elle est dérivée des observations par le conteneur en excluant
 * `ownFilterKey` ; le parent reste appliqué via cette clé). `null` au niveau racine `groupe`.
 */
const PARENT_FILTER_KEY: Record<TaxonomicField, TaxonomicFilterKey | null> = {
  groupe:  null,
  group2:  'selectedGroupe',
  ordre:   'selectedGroup2',
  famille: 'selectedOrdre',
}

export interface TaxonomicDrillModel extends TaxonomicDrillResult {
  /** Clé du filtre parent du niveau affiché (`null` au niveau racine `groupe`). */
  parentFilterKey: TaxonomicFilterKey | null
  /**
   * `true` ssi le filtre propre du niveau AFFICHÉ est posé (`!!filters[ownFilterKey]`) —
   * le seul cas où la dérivation data du conteneur s'effondrerait sur 1 nœud (le filtre
   * propre restreint à une seule valeur du niveau affiché). Au plancher et aux niveaux
   * intermédiaires (aucun filtre propre du niveau affiché posé) ⇒ `false`.
   *
   * Côté territoire 4 niveaux, `getTaxonomicDrillLevel` plafonne l'affichage à `famille` :
   * `terminal` n'est donc vrai que lorsque `selectedFamille` est posé (drill complet
   * `groupe → group2 → ordre → famille`). Le conteneur exclut alors `ownFilterKey` de la
   * dérivation data ⇒ la fratrie « toutes les familles sous l'ordre retenu » est conservée.
   * Les conteneurs ne retirent pas ce filtre eux-mêmes : ils passent par `filtresFratrie`.
   */
  terminal: boolean
}

/**
 * MODÈLE de drill terminal territoire (PUR, déterministe — story S5, AC1/AC7).
 * Étend `getTaxonomicDrillLevel` (non muté) de `terminal` + `parentFilterKey`.
 * Sémantique `{ terminal, siblings }` IDENTIQUE à `FicheDrillModel` (S1), `siblings`
 * étant honoré au niveau observable par le conteneur (cf. divergence assumée ci-dessus).
 */
export function resolveTaxonomicDrill(filters: FilterState): TaxonomicDrillModel {
  const base = getTaxonomicDrillLevel(filters)
  return {
    ...base,
    parentFilterKey: PARENT_FILTER_KEY[base.field],
    terminal: !!filters[base.ownFilterKey],
  }
}

/** Champ PARENT du niveau affiché, lu dans le catalogue d'espèces (miroir de `PARENT_FILTER_KEY`). */
const PARENT_FIELD: Record<TaxonomicField, TaxonomicField | null> = {
  groupe:  null,
  group2:  'groupe',
  ordre:   'group2',
  famille: 'ordre',
}

/** Ascendance territoire d'une espèce : les 4 champs de la chaîne (`SpeciesData` s'y conforme). */
export type AscendanceTerritoire = Readonly<Record<TaxonomicField, string>>

/**
 * Filtres de DÉRIVATION DATA des conteneurs « par groupe » (`RichesseAnnuelleBar`,
 * `HeatmapMoisGroupe`, `GroupBubble`) : la SEULE résolution de la fratrie terminale
 * (story `backlog-gel-fratrie-famille-sans-ordre`, AC2). Aucun conteneur ne recopie la règle.
 *
 * - Hors terminal : `filters` rendu tel quel (même référence).
 * - Terminal, parent posé (drill `… → ordre → famille`) : le comportement S5, filtre propre retiré,
 *   le parent reste appliqué par sa propre clé (AC3).
 * - Terminal, parent ABSENT de l'état : la prémisse S5 (« le parent est retenu dans l'état ») est
 *   fausse. Une famille se pose directement : champ « Groupe taxonomique », menu famille, clic
 *   `BumpFamilles`/`NetworkGalaxie`/…, lien `?selectedFamille=`. Retirer le seul filtre propre
 *   laissait alors passer TOUTES les familles du territoire (Abbeville + Corvidés : 272 séries ×
 *   27 années = 7 344 barres animées, gel de 15 à 35 s). Le parent est donc dérivé ici du
 *   catalogue : union des valeurs parentes des nœuds sélectionnés (AC1, AC4).
 * - Parent indérivable (nœud absent du catalogue, ou une de ses espèces sans valeur parente, trou
 *   TaxRef) : filtre propre CONSERVÉ. Pas de fratrie plutôt qu'une fratrie fausse : l'injecter
 *   partiellement ferait disparaître du graphique les espèces sans parent du nœud sélectionné.
 *
 * ⚠️ Le résultat est un jeu de filtres LOCAL à la dérivation : jamais écrit dans le store, ni chip,
 * ni URL, ni « Tout effacer » (AC6). Le grisage continue de lire `filters[ownFilterKey]`.
 */
export function filtresFratrie(
  filters: FilterState,
  speciesData: ReadonlyMap<string, AscendanceTerritoire>,
): FilterState {
  const drill = resolveTaxonomicDrill(filters)
  if (!drill.terminal) return filters
  const sansPropre: FilterState = { ...filters, [drill.ownFilterKey]: null }
  const parentField = PARENT_FIELD[drill.field]
  if (!drill.parentFilterKey || !parentField || filters[drill.parentFilterKey]) return sansPropre

  const selection = filters[drill.ownFilterKey] as string | string[]
  const selectionnes = new Set(Array.isArray(selection) ? selection : [selection])
  const parents = new Set<string>()
  for (const sp of speciesData.values()) {
    if (!selectionnes.has(sp[drill.field])) continue
    const parent = sp[parentField]
    if (!parent) return filters
    parents.add(parent)
  }
  if (parents.size === 0) return filters

  const valeurs = Array.from(parents)
  // Même forme que les filtres multiples du store : chaîne seule, tableau au-delà (runtime
  // `string | string[]`, cf. `filterHelpers.ts`).
  return {
    ...sansPropre,
    [drill.parentFilterKey]: (valeurs.length === 1 ? valeurs[0] : valeurs) as FilterState[TaxonomicFilterKey],
  }
}
