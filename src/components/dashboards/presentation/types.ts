// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Contrat NEUTRE des présentations de charts (Trajectoire 2, story 16-5).
 *
 * Une présentation de chart (`{Nom}Presentation.tsx`) est **props-in / events-out**
 * et a DEUX consommateurs : le contexte **territoire** (`useAppStore`) et le contexte
 * **fiche** (`useFicheEspeceData`/`useFicheTaxonData`). Elle ne peut donc émettre ni le
 * `FilterEvent` territoire (keyé `keyof FilterState`) ni le `FicheFilterEvent` (keyé sur
 * l'axe) — sinon elle importerait un type propre à un seul des deux mondes.
 *
 * Elle émet à la place un **geste neutre** `ChartSelection` (dimension cliquée + valeur).
 * La **traduction** geste → événement de contexte est faite par le CONTENEUR :
 *  - territoire : {@link chartSelectionToFilterEvent} / {@link chartSelectionToInteraction}
 *  - fiche : {@link chartSelectionToFicheFilterEvent}
 *
 * ⚠️ Décision C.3 (revue 2026-06-12) : l'union `ChartSelectionDim` est figée **en une
 * fois** ici (population complète dérivée d'A.5), AVANT 16-5/16-6/16-8. Les stories
 * suivantes la **consomment sans l'étendre** (plus de fusion d'union additive, plus de
 * conflit d'artefact sur ce fichier). Les dimensions non émises par les 7 charts légers
 * de 16-5 (`date`, `groupe`, `group2`, `freshnessPeriod`, et partiellement `ordre`/
 * `famille`) sont **déclarées mais inertes** ici — consommées par 16-6 (charts lourds :
 * calendar `date`, sunburst/treemap `groupe`/`group2`) et 16-8 (KPI fraîcheur
 * `freshnessPeriod`).
 */

/**
 * Dimension d'un geste de sélection sur un chart. Union COMPLÈTE et FIGÉE (C.3).
 *
 * Émises par les 7 charts légers (16-5) : `mois` (phéno), `annee` (barres annuelles),
 * `redListCategory` (waffle/listesRouges), `statutReglementaire` (treemap statuts),
 * `ordre`/`famille` (légendes drilldown richesse/observations).
 *
 * Déclarées mais inertes en 16-5 (consommées par 16-6/16-8) : `date`, `groupe`,
 * `group2`, `freshnessPeriod`.
 */
export type ChartSelectionDim =
  | 'mois'
  | 'annee'
  | 'redListCategory'
  | 'statutReglementaire'
  | 'ordre'
  | 'famille'
  // story 18-67 — extension ASSUMÉE de l'union « figée » (C.3) : la ventilation annuelle par groupe
  // peut empiler par `classe`/`phylum` (fiches taxon règne/phylum au plancher du drill 18-63). Ces deux
  // maillons sont des `TaxoFilterCol` valides (déjà drillés par treemap/sunburst via le geste STRUCTUREL
  // `taxoNodeSelectionToFicheFilterEvent`) — leur ajout ici ouvre le geste neutre `ChartSelection` à la
  // légende cliquable de l'annuel ventilé. Le blocage historique (conflit d'artefact sur les stories 16-x
  // parallèles) ne s'applique plus. Territoire : inerte (`null` dans `DIM_TO_TERRITORY_FILTER_KEY`).
  | 'classe'
  | 'phylum'
  | 'date'
  | 'groupe'
  | 'group2'
  | 'freshnessPeriod'

/**
 * Geste neutre émis par une présentation au clic. Décrit la **dimension** et la
 * **valeur** cliquées — JAMAIS un `filterKey` territoire ni un `axis` fiche.
 */
export interface ChartSelection {
  dim: ChartSelectionDim
  value: string | number | null
}

/**
 * Sélection active pilotant le surlignage (atténuation des éléments hors-sélection).
 * `value` peut être scalaire OU multi (les filtres territoire/fiche sont multi-sélection).
 * Le conteneur la dérive de ses filtres (`filters.selectedX` côté territoire,
 * `FicheFilterState` côté fiche) ; la présentation atténue les éléments dont la valeur
 * n'est pas dans `value` (via `isValueInFilter`).
 */
export interface ChartActiveSelection {
  dim: ChartSelectionDim
  value: string | number | Array<string | number> | null
}
