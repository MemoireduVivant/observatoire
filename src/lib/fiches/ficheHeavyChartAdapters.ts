// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Adaptateurs FICHE des 6 charts « lourds » (story 16-6, T6) — fonctions PURES
 * `payload cube (16-1/16-2/16-3) → props` des présentations
 * (`src/components/dashboards/presentation/*`).
 *
 * Câblage n°2 (A.9) : prouver que chaque présentation extraite se branche sur la donnée
 * FICHE **sans store Zustand ni lecture des observations** : l'adaptateur consomme le payload des
 * hooks/routes fiche (A.12 « cube mutualisé »), via les transfos pures de
 * {@link heavyChartTransforms}. **Binding de données, PAS un composant graphique neuf**
 * (A.14 #1).
 *
 * Contextes (capability 16-4) : `calendar` = espèce + taxon ; sankey/bump/heatmap/
 * sunburst/treemap = **taxon-only**. La traduction du geste `onSelect` → `FicheFilterEvent`
 * passe par {@link heavyChartSelectionToFicheFilterEvent} (statuts/hiérarchie → axe
 * `none` → `null` ; le calendrier est en lecture seule depuis 17-4, plus de branche
 * `date`). Le **placement** sur la fiche rendue (registre, getColSpan, curation,
 * application des gates) est la story 16-7.
 *
 * ⚠️ Aucune dépendance React/store ici : modules purs, testables hors rendu.
 */

import type {
  TaxonStatutCubeEspece,
  TaxonStructureEspece,
  TaxonSaisonGroupePoint,
} from '@/types/fiche-taxon'
import type { CalendarDay } from '@/types'
import type { FicheFilterEvent } from '@/types/fiche'
import type { FicheAnneeRange } from './types'
import type { ChartSelection } from '@/components/dashboards/presentation/types'
import { chartSelectionToFicheFilterEvent } from '@/components/dashboards/presentation/translators'
import type { SankeyNode, SankeyLink } from '@/components/dashboards/presentation/SankeyPresentation'
import type { BumpLineSerie } from '@/components/dashboards/presentation/BumpStatutsLRPresentation'
import type { HeatmapRow } from '@/components/dashboards/presentation/HeatmapMoisGroupePresentation'
import type { SunburstNode } from '@/components/dashboards/presentation/SunburstTaxonomiquePresentation'
import type { TaxoNode, TaxoLevel } from '@/components/dashboards/presentation/TreemapTaxonomiquePresentation'
import {
  cubeStatutsToSankey,
  cubeStatutsToBumpSeries,
  saisonGroupeToHeatmap,
  journalierToCalendarDays,
  buildTaxoHierarchy,
  capTaxoHierarchy,
  type TaxoHierarchyNode,
} from './heavyChartTransforms'

export { chartSelectionToFicheFilterEvent } from '@/components/dashboards/presentation/translators'

/* ------------------------------------------------------------------ */
/* Statuts (socle 16-2, TAXON-ONLY) — sankey, bump                     */
/* ------------------------------------------------------------------ */

/**
 * Cube statuts (16-2) → props de `SankeyPresentation`.
 * story 18-61 — propage la BORNE année (`annee`) au comptage : le sankey filtre réellement ses
 * données sur la fenêtre (parité bump). `annee` nul ⇒ toutes années (comportement historique).
 */
export function ficheStatutsCubeToSankeyProps(
  especes: ReadonlyArray<TaxonStatutCubeEspece>,
  annee?: FicheAnneeRange | null,
): { nodes: SankeyNode[]; links: SankeyLink[] } {
  return cubeStatutsToSankey(especes, annee)
}

/** Cube statuts (16-2) → props de `BumpStatutsLRPresentation` (COUNT DISTINCT non-additif). */
export function ficheStatutsCubeToBumpProps(
  especes: ReadonlyArray<TaxonStatutCubeEspece>,
): { series: BumpLineSerie[]; yMax: number } {
  return cubeStatutsToBumpSeries(especes)
}

/* ------------------------------------------------------------------ */
/* Structure (socle 16-3, TAXON-ONLY) — heatmap, sunburst, treemap     */
/* ------------------------------------------------------------------ */

/** `saisonnaliteGroupe` (16-3) → props de `HeatmapMoisGroupePresentation`. */
export function ficheSaisonToHeatmapProps(
  saison: ReadonlyArray<TaxonSaisonGroupePoint>,
): { rows: HeatmapRow[] } {
  return { rows: saisonGroupeToHeatmap(saison) }
}

/**
 * Id path-based d'un nœud (`'Nom|Ascendant|…'`, miroir sunburst/treemap). Le nom de tête reste
 * en position 0 (la présentation affiche `split('|')[0]`). Pour les FEUILLES `espece`, on suffixe
 * `'|#<cd_ref>'` : deux `cd_ref` distincts de même `nom_valide` sous la MÊME ascendance (genre
 * partagé, ex. `Vertigo`/Vertiginidae) auraient sinon un id identique → collision de clé React.
 * Le suffixe est INVISIBLE (jamais en tête) : `split('|')[0]` reste le `nom_valide` propre, donc le
 * clic espèce du treemap (story 18-60 — feuilles désormais FILTRABLES sur `nom_valide`) filtre sur le
 * bon nom. Côté sunburst les feuilles `espece` restent inertes (divergence assumée, hors scope 18-60).
 */
function leafScopedId(node: TaxoHierarchyNode, ancestors: string[]): string {
  const base = [node.name, ...ancestors].join('|')
  return node.level === 'espece' && node.cdRef ? `${base}|#${node.cdRef}` : base
}

/**
 * Champs de la Vue tableau (story `backlog-vue-tableau-6`, D6-3), recopiés tels quels et ignorés du
 * rendu : nombre d'espèces sous le nœud, nom vernaculaire d'une espèce, feuille issue d'un repli.
 * Absents ⇒ absents (aucune clé `undefined` ajoutée).
 */
function champsTable(node: TaxoHierarchyNode): { nbEspeces?: number; nomVern?: string; regroupe?: boolean } {
  return {
    ...(node.nbEspeces !== undefined ? { nbEspeces: node.nbEspeces } : {}),
    ...(node.nomVern ? { nomVern: node.nomVern } : {}),
    ...(node.regroupe ? { regroupe: true } : {}),
  }
}

/** Projette l'arbre neutre `buildTaxoHierarchy` en `SunburstNode` (ids composés path-based). */
function hierarchyToSunburst(node: TaxoHierarchyNode, ancestors: string[]): SunburstNode {
  if (node.level === 'root') {
    return {
      id: 'root',
      level: 'root',
      ...champsTable(node),
      children: (node.children ?? []).map((c) => hierarchyToSunburst(c, [])),
    }
  }
  const id = leafScopedId(node, ancestors)
  if (!node.children || node.children.length === 0) {
    // Feuille : level transmis pour que le click handler de la présentation puisse
    // distinguer 'espece' des niveaux cliquables (ordre/famille) sans reposer sur depth.
    return { id, value: node.value ?? 0, level: node.level, ...champsTable(node) }
  }
  return {
    id,
    ...champsTable(node),
    // Level sémantique transmis : le click handler utilise `node.data.level` au lieu
    // de `node.depth` pour fonctionner correctement avec l'arbre 6-niveaux fiche
    // (root→règne→phylum→classe→ordre→famille), contrairement à l'arbre territoire
    // 4-niveaux sans phylum qui utilise depth comme repli.
    level: node.level,
    children: node.children.map((c) => hierarchyToSunburst(c, [node.name, ...ancestors])),
  }
}

/** Projette l'arbre neutre `buildTaxoHierarchy` en `TaxoNode` (`_level` Nivo treemap). */
function hierarchyToTreemap(node: TaxoHierarchyNode, ancestors: string[]): TaxoNode {
  const level: TaxoLevel =
    node.level === 'root' ? 'root'
    : node.level === 'regne' ? 'regne'
    : node.level === 'classe' ? 'classe'
    : node.level === 'ordre' ? 'ordre'
    : node.level === 'famille' ? 'famille'
    // phylum est maintenant un _level à part entière (TaxoFilterCol l'inclut) :
    // le mapping 'phylum'→'regne' était incorrect (col='regne' ne matchait jamais un nom
    // de phylum dans les VMs — bug silencieux KPI=0 au clic, story 18-11 code-review).
    : node.level === 'phylum' ? 'phylum'
    // espece → _level:'nom_valide' (story 18-60 : fin du repli sur 'famille'). La feuille
    // (espèce/sous-espèce) porte la colonne RÉELLE `nom_valide` (∈ TaxoFilterCol) → clic
    // espèce pose `{col:'nom_valide', value:<nom>}` valide (re-scope PAGE via ficheTaxoAccessor)
    // au lieu du `{col:'famille', value:<nom d'espèce>}` cassé qui ne matchait aucune ligne VM.
    : node.level === 'espece' ? 'nom_valide'
    : 'famille'
  const id = node.level === 'root' ? 'Toutes les observations' : leafScopedId(node, ancestors)
  if (!node.children || node.children.length === 0) {
    return { id, _level: level, value: node.value ?? 0, ...champsTable(node) }
  }
  return {
    id,
    _level: level,
    ...champsTable(node),
    children: node.children.map((c) => hierarchyToTreemap(c, node.level === 'root' ? [] : [node.name, ...ancestors])),
  }
}

/**
 * `especes[]` (16-3) → props de `SunburstTaxonomiquePresentation` (`null` si vide).
 *
 * ⚠️ Story S1 (lot `backlog-fiche-taxon-supra-gel-navigateur`) : `capTaxoHierarchy` s'insère
 * ENTRE le rollup et la projection — voir {@link ficheStructureToTreemapProps} pour le motif
 * du point d'insertion (il vaut pour les deux formes).
 */
export function ficheStructureToSunburstProps(
  especes: ReadonlyArray<TaxonStructureEspece>,
): { data: SunburstNode | null } {
  if (especes.length === 0) return { data: null }
  const root = capTaxoHierarchy(buildTaxoHierarchy(especes))
  if (!root.children || root.children.length === 0) return { data: null }
  return { data: hierarchyToSunburst(root, []) }
}

/**
 * `especes[]` (16-3) → props de `TreemapTaxonomiquePresentation` (`null` si vide).
 *
 * ⚠️ Story S1 (lot `backlog-fiche-taxon-supra-gel-navigateur`) : `capTaxoHierarchy` replie
 * l'arbre au rang le plus fin tenant dans `HIERARCHY_LEAF_BUDGET` (`src/lib/ficheThresholds.ts`)
 * nœuds, ENTRE le
 * rollup `buildTaxoHierarchy` et la projection Nivo.
 *
 * **Pourquoi ici et pas ailleurs** — c'est le seul endroit traversé par *les deux charts* ET
 * par *les deux chemins de données* (cube froid servi verbatim + re-dérivation grain-ligne
 * filtrée). Plus haut (dans `FicheTaxonCrossFilterBinding`) le repli serait dédoublé sur deux
 * `useMemo` ; plus bas (dans les `*Presentation`) il **fuirait sur le chemin territoire**, qui
 * partage ces mêmes présentations et n'a pas ce problème de volume.
 *
 * Le cube `/structure` reste servi ENTIER (D2) : la table « Espèces de ce taxon », le
 * cross-filter et la carte veulent le jeu complet, et un `LIMIT` serveur créerait deux vérités
 * entre ce que la fiche affiche et ce que l'export contient.
 */
export function ficheStructureToTreemapProps(
  especes: ReadonlyArray<TaxonStructureEspece>,
): { data: TaxoNode | null } {
  if (especes.length === 0) return { data: null }
  const root = capTaxoHierarchy(buildTaxoHierarchy(especes))
  if (!root.children || root.children.length === 0) return { data: null }
  return { data: hierarchyToTreemap(root, []) }
}

/* ------------------------------------------------------------------ */
/* Calendrier (socle 16-1, ESPÈCE + TAXON)                             */
/* ------------------------------------------------------------------ */

/**
 * Journalier (16-1, espèce OU taxon) → props jours de `CalendarObservationsPresentation`.
 * Les fenêtres annuelles (`years`) sont un concern de placement (16-7) ; l'adaptateur
 * 16-6 projette seulement les jours.
 */
export function ficheJournalierToCalendarProps(
  journalier: ReadonlyArray<{ date_iso: string; nb_obs: number }>,
): { data: CalendarDay[] } {
  return { data: journalierToCalendarDays(journalier) }
}

/* ------------------------------------------------------------------ */
/* Geste neutre → FicheFilterEvent (axe-taggé)                         */
/* ------------------------------------------------------------------ */

/**
 * Traduit le geste neutre des charts lourds en `FicheFilterEvent`.
 *
 * ⚠️ Story 17-4 : la branche `date` (calendar) → axe `temporal` a été RETIRÉE.
 * Le calendrier est passé en **lecture seule** (verdict spike 17-3 : pas de
 * cross-filter jour, le grain jour n'existe pas dans le moteur) — son case
 * `calendarObs` ne transmet plus `onSelect`, plus aucun appelant n'émet `dim:'date'`.
 * (Le clic était déjà un no-op : jour string → axe temporal numérique → `null`.)
 *
 * Délègue à {@link chartSelectionToFicheFilterEvent}. Story 18-9 : ce traducteur
 * mappe DÉSORMAIS `group2` → axe `groupe` (multi) et `ordre`/`famille` → axe `taxo`
 * drill-down (Option B, colonne ciblée). Les statuts (`redListCategory`/
 * `statutReglementaire`) et le niveau-0 `groupe` restent `null` (hors périmètre 18-9,
 * câblage des cubes statuts en 18-11). Le mapping est INERTE tant qu'aucun chart lourd
 * ne reçoit d'`onSelect` (séquence dure : moteur posé avant câblage — 18-10/18-11).
 */
export function heavyChartSelectionToFicheFilterEvent(
  sel: ChartSelection,
  source: string,
): FicheFilterEvent | null {
  return chartSelectionToFicheFilterEvent(sel, source)
}
