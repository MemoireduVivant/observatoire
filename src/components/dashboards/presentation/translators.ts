// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Traducteurs du geste neutre {@link ChartSelection} vers l'événement de chaque
 * contexte consommateur (story 16-5, T0). **Un seul point par contexte**, réutilisé
 * par les 7 présentations de charts légers.
 *
 * - Territoire : deux chemins préservés à l'identique (cf. Dev Notes 16-5) —
 *    - {@link chartSelectionToFilterEvent} pour les charts qui appelaient
 *      `applyFilterEvent` directement (waffle / richesse / radialBar / observations) ;
 *    - {@link chartSelectionToInteraction} pour les charts qui passaient par
 *      `useChartInteractions().handleChartClick` (listesRouges / treemap statuts /
 *      phéno). L'indirection `useChartInteractions` est CONSERVÉE (ne pas simplifier —
 *      hors-scope, risque de régression).
 * - Fiche : {@link chartSelectionToFicheFilterEvent} → `FicheFilterEvent` axe-taggé,
 *   JAMAIS le `FilterEvent` territoire.
 */

import type { ChartInteraction, FilterEvent, FilterState } from '@/types'
import type { FicheFilterEvent } from '@/types/fiche'
import { iucnLabelToCode, reglTreemapLabelToTag } from '@/lib/especeStatuts'
import { cleStatutFiltrable } from '@/lib/statutsNomenclature'
import { MULTI_FILTERS } from '@/store/reducers/filterReducer'
import { getAxisMode } from '@/lib/filterConfig'
import type { ChartSelection, ChartSelectionDim } from './types'
import type { TaxoNodeSelection } from './TreemapTaxonomiquePresentation'

/* ------------------------------------------------------------------ */
/* Territoire — chemin direct (applyFilterEvent)                       */
/* ------------------------------------------------------------------ */

/**
 * Mapping dimension neutre → `filterKey` territoire. `null` = dimension sans filtre
 * territoire correspondant (inerte côté territoire, ex. `freshnessPeriod` consommé
 * par 16-8 ; `date` consommé par le calendar de 16-6 via `selectedDate`).
 */
const DIM_TO_TERRITORY_FILTER_KEY: Record<ChartSelectionDim, keyof FilterState | null> = {
  mois: 'selectedMois',
  annee: 'selectedAnnee',
  redListCategory: 'selectedRedListCategory',
  statutReglementaire: 'selectedStatutReglementaire',
  ordre: 'selectedOrdre',
  famille: 'selectedFamille',
  // story 18-67 — inertes côté TERRITOIRE (le drill territoire est groupe→group2→ordre→famille, jamais
  // classe/phylum) : aucun `selectedClasse`/`selectedPhylum` n'existe → `null` (geste valide, sans effet).
  classe: null,
  phylum: null,
  groupe: 'selectedGroupe',
  group2: 'selectedGroup2',
  date: 'selectedDate',
  freshnessPeriod: null,
}

/**
 * Le filtre de cette dimension EMPILE-t-il ? (story backlog-smartphone-10, D5) Dérivé de
 * `MULTI_FILTERS`, la source du bascule territoire : sert au libellé du bouton de l'étiquette
 * tactile (« Ajouter … au filtre » contre « Filtrer sur … »).
 *
 * ⚠️ Vérité TERRITOIRE. En fiche, `group2` (axe `groupe`) et `mois` (axe `mois`) donnent le même
 * verdict (garde `etiquetteTactile.test.ts`) ; `ordre`/`famille`, eux, partent sur l'axe `taxo`,
 * `single`. Une présentation qui les émettrait en fiche doit recevoir `multiple` de son conteneur.
 */
export function dimensionEstMultiple(dim: ChartSelectionDim): boolean {
  const filterKey = DIM_TO_TERRITORY_FILTER_KEY[dim]
  return filterKey !== null && MULTI_FILTERS.includes(filterKey)
}

/**
 * L'axe du registre de la fiche que vise chaque dimension (`FICHE_FILTER_REGISTRY`), `null` quand
 * `chartSelectionToFicheFilterEvent` n'en produit aucun. Miroir de ce traducteur, gardé par un test
 * de COMPORTEMENT du réducteur (`etiquetteTactile.test.ts`), pas par cette table.
 */
const DIM_TO_FICHE_AXIS_KEY: Record<ChartSelectionDim, string | null> = {
  mois: 'mois',
  annee: 'annee',
  redListCategory: 'liste_rouge',
  statutReglementaire: 'statuts_regl',
  ordre: 'taxo',
  famille: 'taxo',
  classe: 'taxo',
  phylum: 'taxo',
  groupe: 'groupe',
  group2: 'groupe',
  date: null,
  freshnessPeriod: null,
}

/**
 * Vérité FICHE de {@link dimensionEstMultiple} (story backlog-smartphone-11) : `ordre`, `famille`,
 * `classe`, `phylum` y partent sur l'axe `taxo`, `single` (le clic remplace), là où le territoire
 * empile. Fournie aux présentations par `MultipliciteFiltreContext`, posé une fois dans
 * `FicheCrossFilterBindingBase` : une présentation partagée ne sait pas dans quel monde elle vit.
 */
export function dimensionEstMultipleFiche(dim: ChartSelectionDim): boolean {
  const axe = DIM_TO_FICHE_AXIS_KEY[dim]
  return axe !== null && getAxisMode(axe) === 'multi'
}

/**
 * Traduit un geste neutre en `FilterEvent` territoire (à dispatcher via
 * `applyFilterEvent`). `source` = nom du conteneur émetteur (préservé à l'identique).
 * Retourne `null` si la dimension n'a pas de filtre territoire.
 */
export function chartSelectionToFilterEvent(
  sel: ChartSelection,
  source: string,
): FilterEvent | null {
  const filterKey = DIM_TO_TERRITORY_FILTER_KEY[sel.dim]
  if (!filterKey) return null
  return { filterKey, value: sel.value, source }
}

/* ------------------------------------------------------------------ */
/* Territoire — chemin indirect (useChartInteractions.handleChartClick) */
/* ------------------------------------------------------------------ */

/**
 * Traduit un geste neutre en `ChartInteraction` pour les conteneurs qui conservent
 * l'indirection `useChartInteractions().handleChartClick` (listesRouges, treemap
 * statuts, phéno). Reproduit le `{chartType, dataKey}` historique de chaque chart.
 * Retourne `null` si la dimension n'est pas routée par cette indirection.
 */
export function chartSelectionToInteraction(sel: ChartSelection): ChartInteraction | null {
  switch (sel.dim) {
    case 'mois':
      return { chartType: 'line', dataKey: 'month', value: sel.value as number, action: 'click' }
    case 'redListCategory':
      return { chartType: 'bar', dataKey: 'status', value: sel.value as string, action: 'click' }
    case 'statutReglementaire':
      return { chartType: 'treemap', dataKey: 'status', value: sel.value as string, action: 'click' }
    default:
      return null
  }
}

/* ------------------------------------------------------------------ */
/* Fiche — FicheFilterEvent axe-taggé                                  */
/* ------------------------------------------------------------------ */

/**
 * Traduit un geste neutre en `FicheFilterEvent` (axe-taggé). `source` = composant
 * fiche émetteur.
 *
 * - `mois` → axe `temporal` (toggle discret) ;
 * - `annee` → axe `anneeSelect`, valeur = ANNÉE scalaire (toggle CUMULATIF du SET cliqué,
 *   prep-postepic16-10) — PLUS un POSE-plage de la borne `annee` : empiler 2018 + 2021
 *   non-contigus devient possible, un range `{min,max}` ne le pourrait pas. La BORNE
 *   `annee` n'est désormais écrite QUE par le slider barre / le défaut admin, jamais par
 *   un clic chart (écarts 1a/1b/2) ;
 * - `group2` → axe `groupe` (`group2_inpn`, toggle multi — story 18-9) ;
 * - `ordre`/`famille` → axe `taxo` drill-down, en portant la COLONNE ciblée (`col`, Option B
 *   18-9) → l'accesseur route sur cette colonne plutôt que sur le sous-niveau immédiat ;
 * - `redListCategory` → axe `listeRouge` (multi) — story 18-11. ⚠️ Les cubes (RedListBar/Waffle)
 *   émettent la CATÉGORIE AFFICHÉE (libellé, ex. `'Vulnérable'`) ; l'axe filtre le CODE (`'VU'`)
 *   → conversion via {@link iucnLabelToCode} (idempotent sur un code déjà brut : Sankey/Bump
 *   émettent le code) ;
 * - `statutReglementaire` → axe `statutReglementaire` (multi) — story 18-11. Le treemap émet le
 *   LIBELLÉ de nœud (`'Protégé'`/`'Déterminant ZNIEFF'`/`'Non réglementé'`) → conversion en TAG
 *   (`protege`/`znieff`) via {@link reglTreemapLabelToTag} ; `'Non réglementé'` (absence de tag)
 *   → `null` (clic inerte honnête) ;
 * - toute autre dimension (`groupe` niveau-0 hors périmètre — D-sankey 18-11 : `group1_inpn` ≠
 *   axe `groupe`=`group2_inpn`, remapper serait FAUX ; `date`, `freshnessPeriod`) → **`null`**.
 *   Le geste reste valide, il n'engendre simplement aucun événement.
 *
 * Le geste STRUCTUREL `onNodeSelect({level,id})` du `TreemapTaxonomiquePresentation` (≠
 * `ChartSelection`) est routé par {@link taxoNodeSelectionToFicheFilterEvent} (story 18-11).
 */
export function chartSelectionToFicheFilterEvent(
  sel: ChartSelection,
  source: string,
): FicheFilterEvent | null {
  if (sel.dim === 'mois') {
    return { axis: 'temporal', value: sel.value, source }
  }
  if (sel.dim === 'annee') {
    if (sel.value === null) return null
    const year = typeof sel.value === 'number' ? sel.value : Number(sel.value)
    if (!Number.isFinite(year) || year === 0) return null
    return { axis: 'anneeSelect', value: year, source }
  }
  if (sel.dim === 'group2') {
    if (sel.value === null) return null
    return { axis: 'groupe', value: String(sel.value), source }
  }
  if (sel.dim === 'groupe') {
    // story S7 (ADR-18Cx-01 D2) — le `SankeyPresentation` (partagé territoire) émet `{dim:'groupe'}`
    // CODÉ EN DUR pour ses nœuds de gauche. Côté TERRITOIRE, `groupe` = `group1_inpn` (`selectedGroupe`) ;
    // côté FICHE, l'axe `groupe` est MONO-NIVEAU = `group2_inpn` (le sankey ne pose QUE des `group2`).
    // On route donc `groupe` sur le MÊME axe que `group2` (parité chord `{dim:'group2'}`). N'affecte
    // QUE le sankey (seul émetteur de `{dim:'groupe'}` côté fiche) — `null` ⇒ reset axe.
    if (sel.value === null) return null
    return { axis: 'groupe', value: String(sel.value), source }
  }
  if (sel.dim === 'ordre' || sel.dim === 'famille' || sel.dim === 'classe' || sel.dim === 'phylum') {
    // Drill-down taxo (story 18-9, Option B ; étendu classe/phylum en 18-67) : la dimension cliquée EST
    // la colonne ciblée (tous ∈ `TaxoFilterCol`). `domain` (anti-zéro) est fourni par le binding au
    // câblage, pas par le geste neutre.
    if (sel.value === null) return null
    return { axis: 'taxo', value: String(sel.value), col: sel.dim, source }
  }
  if (sel.dim === 'redListCategory') {
    // Story 18-11 : libellé de catégorie LR (cube) → CODE de l'axe (`iucnLabelToCode`).
    // `'Non évalué'` → null (clic inerte — voir doc `iucnLabelToCode`).
    if (sel.value === null) return null
    const lrCode = iucnLabelToCode(String(sel.value))
    if (lrCode === null) return null
    // Story `backlog-statuts-s2` — l'axe porte une CLÉ D'IDENTITÉ, plus un code nu. Un cube
    // agrège des espèces de portées différentes sous une même catégorie : le clic ne PEUT donc
    // nommer aucune portée, et la clé produite est celle « toutes portées ». Sa forme canonique
    // courte la rend byte-identique au code émis avant cette story (no-op strict) — mais elle
    // passe désormais par le seul constructeur de clés, au lieu d'être une chaîne nue qu'un
    // consommateur pourrait interpréter autrement.
    const cle = cleStatutFiltrable({ cd_type_statut: null, cd_sig: null, categorie: lrCode })
    if (cle === null) return null
    return { axis: 'listeRouge', value: cle, source }
  }
  if (sel.dim === 'statutReglementaire') {
    // Story 18-11 : libellé de nœud treemap → TAG d'axe (`protege`/`znieff`). `'Non réglementé'`
    // (absence de tag) ⇒ tag null ⇒ clic inerte (pas de filtre positif exprimable).
    if (sel.value === null) return null
    const tag = reglTreemapLabelToTag(String(sel.value))
    if (tag === null) return null
    return { axis: 'statutReglementaire', value: tag, source }
  }
  return null
}

/**
 * Traduit le geste STRUCTUREL `onNodeSelect({level,id})` du `TreemapTaxonomiquePresentation`
 * (≠ `ChartSelection`) en `FicheFilterEvent` axe `taxo` (story 18-11, D-structurel).
 *
 * Le treemap pilote un drill HIÉRARCHIQUE : un nœud porte son NIVEAU (`level`) et son `id`
 * COMPOSÉ (`'Famille|Ordre|…'`, miroir sunburst). On pose `{axis:'taxo', col:level, value:<nom
 * de tête>}` (Option B 18-9 : la colonne ciblée EST le niveau du nœud). `level==='root'` ⇒
 * `null` (c'est le centre, aucun filtre). `TaxoLevel \ {root}` (`regne|classe|ordre|famille`)
 * ⊆ `TaxoFilterCol` (types.ts:150) → assignable à `col` sans cast après la garde `root`.
 * Pas de `domain` injecté (D-domain 18-11 : la valeur vient TOUJOURS de la donnée rendue du
 * cube ⊆ périmètre courant ⇒ jamais hors-domaine, l'anti-zéro ne se déclencherait pas).
 */
export function taxoNodeSelectionToFicheFilterEvent(
  sel: TaxoNodeSelection,
  source: string,
): FicheFilterEvent | null {
  if (sel.level === 'root') return null
  const value = String(sel.id).split('|')[0]
  if (!value) return null
  return { axis: 'taxo', value, col: sel.level, source }
}
