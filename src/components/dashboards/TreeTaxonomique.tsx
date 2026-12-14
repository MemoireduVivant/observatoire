// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

// etiquette-tactile-exempt: double-clic de drill et pan-zoom (D7 de la story backlog-smartphone-11), repris quand les gestes de l'accueil Espèce seront tranchés (story backlog-smartphone-9)
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ResponsiveTree, Tree, commonDefaultProps, useLabels, useNodeMouseEventHandlers } from '@nivo/tree'
import type { ComputedNode, IntermediateComputedNode, IntermediateComputedLink, LabelComponent, CustomSvgLayer, CustomSvgLayerProps, NodeComponent, NodeComponentProps } from '@nivo/tree'
import { animated, to } from '@react-spring/web'
import { useAppStore } from '../../store/useAppStore'
import { useDrillLock } from '../../hooks/useDrillLock'
import type { SpeciesData } from '../../utils/dataJoiner'
import { buildSpeciesRepresentatives } from '../../utils/dataJoiner'
import type { FilterState } from '../../types'
import type { TaxoLineageKey } from '../../store/slices/types'
import { filterObservations } from '../../utils/filterUtils'
import NoDataAnimation from '../NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { useChartRamp } from '../../hooks/useChartRamp'
import { generateCategoricalColors } from '../../utils/colors'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { formatNumberFull } from '@/utils/formatters'
import { libelleNoeudTaxo, infobulleNoeudTaxo } from '@/lib/especes/libelleTaxon'
import PanZoomViewport, { PanZoomScaleContext, PanZoomZoomContext, type PanZoomControls } from './PanZoomViewport'
import RepresentationZoomAffordance from './representations/RepresentationZoomAffordance'
import { useMaxZoom, useMinZoom } from './representations/ZoomBoundsContext'
// Story 26-8 — le barème ABSOLU de l'Arbre a déménagé dans le module unique `labelFit.ts` (D4).
// ⛔ Import SEUL : ni le barème (`LEVEL_MIN_ZOOM`) ni le comportement de l'Arbre ne bougent d'un
// pixel. ⚠️ **Le barème par rang des reprs `partition` a été SUPPRIMÉ en 26-13** ; celui de l'Arbre,
// lui, SURVIT — et la raison de la distinction est intacte : le `contentWidth` de l'Arbre est dérivé
// des DONNÉES, pas du viewport, donc son fit vaut 0,15 à ~0,5 selon le tenant, et son espacement de
// feuilles est un pas FIXE en unités de contenu. C'est la seule surface où la place est bien
// fonction de la profondeur (voir l'en-tête de `labelFit.ts`).
import { labelVisibleAtRelativeZoom, especeTreeLabelFontSize } from '@/lib/especes/labelFit'
import { applyColorRole } from '@/lib/especes/partitionLayout'
import { DIMMED_OPACITY, ETEINT_COULEUR, ETEINT_LABEL, LABEL_HALO, LABEL_HALO_OPACITY, haloStrokeWidth } from '@/lib/especes/segmentPaint'
import { ESPECE_MIN_NATURAL_H, especeTreeNaturalSize } from '@/lib/especes/treeNaturalSize'
import { computeFocusSet, findFocusPath, nodeUid } from '@/lib/treeFocus'
import { filteredTreeNodeKeys } from '@/lib/treeFilterMarks'
import { BASE_RENDER_DEPTH, MAX_RENDER_DEPTH } from '@/lib/treeLodDepth'
import { truncateFan } from '@/lib/treeFamilyFan'
import { computeFocusFraming } from '@/lib/treeReposition'
import { orderLinksByPaint } from '@/lib/treeLinkPaintOrder'
import type { FocusFraming } from '@/hooks/usePanZoom'
import type { TaxoSpecies, HierarchySource } from './representations/types'
import type { EtatVue } from '@/lib/statsRegistry/types'
import { construireArbreDuVivant } from '@/lib/charts/construire/treeTaxo'
import RepresentationFrame from './representations/RepresentationFrame'
import { useOverlayTooltip } from './representations/useRepresentationChrome'
// Story 23-2 — `buildTaxoTree` / `computeAggregates` / `TaxonDatum` (+ `LEVEL_TO_RANG` /
// `UNKNOWN_BUCKET`) sont DÉPLACÉS vers le DATA-ADAPTER pur `@/lib/especes/buildTaxoTree`
// (audit §D-2) : la représentation TABLE lit la même hiérarchie sans dépendre de ce
// composant Nivo (mocké dans plusieurs tests `/especes`). Pur déplacement (comportement
// inchangé) ; ré-exportés ci-dessous pour la rétro-compat.
// ⚠️ Plus de `UNKNOWN_BUCKET` : les trois sites de ce fichier (clic, tooltip, sélection) lisent
// le drapeau `isUnknown` ÉMIS par `buildTaxoTree`, ils ne comparent plus au jeton (D3).
import { buildTaxoTree, computeAggregates, LEVEL_TO_RANG, type TaxonDatum } from '@/lib/especes/buildTaxoTree'
import { NOEUD_ETEINT_TOOLTIP, arbreDeSource, attributsNoeud, etatNoeud, libelleComptesNoeud } from '@/lib/especes/arbreFiltre'
import { ATTR_RACINE_CURSEUR, surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'

// Story 23-1 — `TaxoSpecies` et `HierarchySource` (ex-`TreeSource`) sont DÉPLACÉS
// vers le socle `representations/types.ts` (contrat pur, couplage socle→repr interdit).
// On les ré-exporte ici pour la rétro-compat des consommateurs transitoires
// (`treeSourceAdapter`, `EspecesPageClient`, tests unitaires) tant que le container
// `/especes` n'a pas adopté `RepresentationProps` (23-2/23-4).
export type { TaxoSpecies, HierarchySource }
// Story 23-2 — ré-export rétro-compat du DATA-ADAPTER pur (les tests `treeTaxo-count` /
// `nodeDatumToSelection` importent depuis `../TreeTaxonomique`).
export { buildTaxoTree, computeAggregates }
export type { TaxonDatum }
/** @deprecated 23-1 : `TreeSource` débaptisé `HierarchySource` (audit 23-0 §C). Alias rétro-compat. */
export type TreeSource = HierarchySource

/**
 * Story 10-7 (AC4) — sélection exposée au clic en mode espèce, consommée par la
 * Story 10-8 (chip zone 6 + card mise en avant taxon → `/taxon/{rang}/{cd_ref}`).
 * `cdRef` peut être `null` (rang sans cd_ref → card sans bouton fiche, jamais de crash).
 */
export interface TreeNodeSelection {
  rang: TaxonRangSupra
  lbNom: string
  cdRef: number | null
}

interface TreeTaxonomiqueProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
  /**
   * Story `backlog-vue-tableau-6` (D6-5) : publie l'état de VUE que les filtres ne portent pas, le
   * chemin de drill local, pour que la Vue tableau montre les nœuds affichés. Mode territoire seul.
   */
  onEtatVue?: (etat: EtatVue) => void
  /** Story 10-7 — source globale (mode espèce). Absente ⇒ mode territoire (store). */
  treeSource?: TreeSource
  /** Story 10-7 (AC4) — callback clic nœud en mode espèce (interface pour 10-8). */
  onNodeSelect?: (selection: TreeNodeSelection) => void
  /**
   * Story prep-postepic10-12 — survol d'un nœud (mode espèce) → identité du taxon
   * survolé pour le panneau Description (preview). `null` au `mouseleave` d'un nœud
   * (retour à l'affichage du nœud actif côté parent). Ignoré en mode territoire.
   */
  onNodeHover?: (selection: TreeNodeSelection | null) => void
  /**
   * Story 10-3 (D-source) — clé du nœud focus (`${level}:${name}`), **dérivée du
   * filtre taxo actif** par le parent (source unique). `null` = état de base (tout
   * coloré). Pilote le focus-map (lignée colorée + reste grisé) et la reposition.
   * Ignorée en mode territoire.
   */
  focusKey?: string | null
}

// Story 23-2 — `TaxonDatum` (format @nivo/tree, identity="name") déplacé vers le
// DATA-ADAPTER pur `@/lib/especes/buildTaxoTree` (importé + ré-exporté ci-dessus).

// Mapping niveau taxonomique → clé de filtre Zustand. Restreint à `TaxoLineageKey`
// (5 niveaux hiérarchiques) : compatible à la fois avec `applyFilterEvent` (mode
// territoire) et la signature stricte de `setTaxoFocus` (mode espèce).
const LEVEL_TO_FILTER: Partial<Record<number, TaxoLineageKey>> = {
  1: 'selectedRegne',
  2: 'selectedPhylum',
  3: 'selectedClasse',
  4: 'selectedOrdre',
  5: 'selectedFamille',
}

// Story 23-2 — `LEVEL_TO_RANG` déplacé vers `@/lib/especes/buildTaxoTree` (importé
// ci-dessus). Distinct de LEVEL_TO_FILTER (clé store) et LEVEL_TO_LABEL (libellé tooltip).

const LEVEL_TO_LABEL: Partial<Record<number, string>> = {
  1: 'règne',
  2: 'phylum',
  3: 'classe',
  4: 'ordre',
  5: 'famille',
}

// Story prep-postepic10-12 — mappe un nœud d'arbre (mode espèce) vers l'identité
// `TreeNodeSelection` consommée par le panneau Description (hover preview). Renvoie
// `null` pour les nœuds non-taxon (racine « Vivant », bucket « Inconnu », agrégat
// « … +X autres »), pour lesquels aucune description n'a de sens. Pure (testable).
export function nodeDatumToSelection(data: TaxonDatum): TreeNodeSelection | null {
  if (data.level === undefined) return null
  // Drapeau ÉMIS par `buildTaxoTree`, jamais redéduit du nom (D3).
  if (data.isUnknown === true || data.isRest) return null
  const rang = LEVEL_TO_RANG[data.level]
  if (!rang) return null
  return { rang, lbNom: data.name, cdRef: data.cdRef ?? null }
}

// Story 23-2 — `buildTaxoTree` / `computeAggregates` déplacés vers le DATA-ADAPTER pur
// `@/lib/especes/buildTaxoTree` (importés ci-dessus ; seul `TaxonDatum` est ré-exporté).
// Le bucket de rang non renseigné : clic désactivé côté arbre, activation no-op côté TABLE
// (parité) — les deux gardes lisent désormais `isUnknown`, plus le nom du nœud.

// Story 10-3 (option C — éventail tronqué, 2026-06-05) — nombre max de familles
// (feuilles, niveau 5) rendues sous un même nœud. Au-delà, on garde les `cap` plus observées
// + un nœud agrégat « … +X autres » → l'éventail reste lisible et le DOM borné même pour une
// grosse ordre (Coleoptera ≈ 200 familles). La famille focalisée (lignée) est toujours gardée.
const FAMILY_FAN_CAP = 40

// Story 10-3 (T3, D-Q2) — élagage **focus-aware** à profondeur ABSOLUE (depuis le root) :
// - tout l'arbre reste à `baseDepth` (N=3) → vue d'ensemble stable, DOM borné ;
// - la **lignée** du focus (ancêtres → nœud focus) est TOUJOURS révélée, même si elle
//   descend plus bas que N=3 (pour qu'un focus profond, ex. une famille, soit visible) ;
// - les **sœurs** de chaque nœud de la lignée sont conservées (un cran de contexte par
//   palier) → on grise SANS supprimer (décision du 2026-06-05). Sans cette règle,
//   focus profond ⇒ l'arbre s'effondrait en ligne droite (sœurs prof. > base supprimées) ;
// - les **descendants** du focus suivent le LOD `lodDepth` (3→4→5 selon le zoom) : à zoom
//   de base (lodDepth=3) le focus ne fait que COLORER (pas de déprofondissement), et seul
//   le zoom révèle ordres puis familles. Le reste (gris) ne bouge pas.
// Sans focus (`focusSet` vide) ⇒ N=3 uniforme. Nœuds conservés restent cliquables.
// Exportée (additif, backlog-realign-tree-e2e T1) pour le verrou unitaire reveal-depth
// — l'E2E n'asserte JAMAIS « N+2 niveaux visibles » (re-couplage à la constante interdit, D6).
export function pruneFocusAware(
  node: TaxonDatum,
  focusSet: Set<string>,
  lineageSet: Set<string>,
  baseDepth: number,
  lodDepth: number,
  depth = 0,
  // Chemin de noms (racine → `node`, inclus) → uid path-unique (`nodeUid`). Indispensable :
  // `${level}:${name}` collisionne sur « Inconnu » présent sous plusieurs lignées sœurs.
  path: readonly string[] = [node.name]
): TaxonDatum {
  if (!node.children || node.children.length === 0) {
    const { children: _omit, ...rest } = node
    return rest
  }
  // Le parent (`node`) est-il sur la lignée du focus ? Si oui, on conserve TOUS ses enfants
  // (le nœud de lignée + ses sœurs) → contexte grisé présent à chaque palier (B+C). Borné :
  // les sœurs ne déprofondissent pas (leurs enfants suivent base/lignée/focus uniquement).
  const parentOnLineage = lineageSet.has(nodeUid(path))
  const kept: TaxonDatum[] = []
  for (const child of node.children) {
    const cd = depth + 1
    const childPath = [...path, child.name]
    const key = nodeUid(childPath)
    const keep =
      cd <= baseDepth || // base N=3 partout
      lineageSet.has(key) || // lignée du focus toujours révélée (focus profond visible)
      parentOnLineage || // sœurs des nœuds de la lignée : présentes (grisées), pas supprimées
      (focusSet.has(key) && cd <= lodDepth) // descendants du focus : LOD au zoom
    if (keep) {
      kept.push(pruneFocusAware(child, focusSet, lineageSet, baseDepth, lodDepth, cd, childPath))
    }
  }
  if (kept.length === 0) {
    const { children: _omit, ...rest } = node
    return rest
  }
  // Troncature du niveau FAMILLE (option C) : si les enfants conservés sont des familles
  // (niveau 5) et dépassent le plafond, on ne garde que les plus observées + un agrégat
  // « … +X autres ». La famille focalisée (∈ lignée) est forcément conservée (même rare).
  if (kept.length > FAMILY_FAN_CAP && kept[0]?.level === 5) {
    const { kept: top, restCount, restValue } = truncateFan(
      kept,
      FAMILY_FAN_CAP,
      (c) => lineageSet.has(nodeUid([...path, c.name]))
    )
    if (restCount > 0) {
      top.push({ name: `… +${restCount} autres`, level: 5, value: restValue, isRest: true })
    }
    return { ...node, children: top }
  }
  return { ...node, children: kept }
}

// Story 10-3 (T2 — focus-map color/grise) — map **pure** `key → couleur de catégorie`
// pour tous les nœuds RENDUS. Réplique le coloriage catégoriel (couleur fixée au nœud
// `colorDepth`, héritée par sa descendance) côté composant → on ne dépend plus de
// `fixNodeColorAtDepth` de Nivo (incompatible avec un `nodeColor` fonctionnel qui grise).
// Déterministe : ordre DFS = ordre de `generateCategoricalColors`.
function buildNodeColorMap(root: TaxonDatum, colorDepth: number, ramp: string[]): Map<string, string> {
  // Clé = uid path-unique (`nodeUid`) — même identité que `focusSet` et que `node.uid`
  // Nivo. `${level}:${name}` collisionnerait sur les homonymes (« Inconnu ») et leur
  // affecterait la couleur du dernier peint, toutes lignées confondues.
  const groups: { node: TaxonDatum; path: string[] }[] = []
  const collect = (n: TaxonDatum, d: number, path: string[]) => {
    if (d === colorDepth) { groups.push({ node: n, path }); return }
    n.children?.forEach((c) => collect(c, d + 1, [...path, c.name]))
  }
  collect(root, 0, [root.name])
  const colors = generateCategoricalColors(Math.max(groups.length, 1), ramp)
  const map = new Map<string, string>()
  groups.forEach((g, i) => {
    const col = colors[i] ?? ramp[0]
    const paint = (n: TaxonDatum, path: string[]) => {
      map.set(nodeUid(path), col)
      n.children?.forEach((c) => paint(c, [...path, c.name]))
    }
    paint(g.node, g.path)
  })
  // Nœuds au-dessus de `colorDepth` (Vivant/Règne…) : couleur d'amorce (colonne tronc).
  const fillSpine = (n: TaxonDatum, d: number, path: string[]) => {
    if (d >= colorDepth) return
    map.set(nodeUid(path), colors[0] ?? ramp[0])
    n.children?.forEach((c) => fillSpine(c, d + 1, [...path, c.name]))
  }
  fillSpine(root, 0, [root.name])
  return map
}

// Story 10-3 — gouttières de labels (R1) : largeurs réservées à droite/gauche dans la
// boîte de contenu pour que les labels de la colonne la plus profonde ne soient JAMAIS
// coupés ni inatteignables (option B : gouttière fixe, pas de mesure texte).
const LABEL_GUTTER_LEFT = 140
/**
 * ⚠️ **Dimensionnée sur le PLUS LONG libellé possible, pas sur le plus long nom de taxon.**
 *
 * Elle valait 200 px, taillée pour des noms scientifiques (`Sordariomycètes`, 15 car. ≈ 148 px).
 * Les libellés de rang non renseigné (`backlog-arbre-inconnu-libelle-honnete`) sont plus longs :
 * `Embranchement non renseigné` fait 27 car. ≈ 266 px à la police plafond. Résultat observé sur
 * `/especes?repr=tree` : « Classe non renseig », coupé **net et SANS ellipse** — le texte n'était
 * pas tronqué par le code, il sortait du SVG.
 *
 * ⚠️ Le calcul se fait à `especeTreeLabelFontSize` **au plafond** (`ESPECE_LEAF_PITCH × 0,82`
 * ≈ 19,7 px), pas à `MAX_FONT_SCREEN` (15 px) : c'est la valeur atteinte quand l'arbre est
 * dézoomé sous le fit, exactement la vue d'arrivée. Dimensionner sur 15 px laisserait le
 * rognage en place au premier chargement.
 *
 * ℹ️ La gouttière reste **fixe, sans mesure de texte** (option B de la story 10-3) — on élargit
 * la réserve, on ne bascule pas sur un calcul dynamique.
 */
const LABEL_GUTTER_RIGHT = 280

// Story 10-3 — révélation au focus : nombre de niveaux déprofondis SOUS le nœud focus
// (profondeur fixe, pas de LOD piloté par le zoom → zoom = pur CSS fluide). Ex. focus
// phylum (depth 2) → +2 = depth 4 (classes → ordres) ; borné `MAX_RENDER_DEPTH`.
export const FOCUS_REVEAL_DEPTH = 2

// Story 10-3 (AC2 v7 — cadrage par boîte englobante) — le cadrage (échelle ajustée à
// l'éventail, centrage Y, ancrage gauche pour la lignée) est délégué à `usePanZoom`
// (`computeFocusTransform`) via la `focusBox` calculée ici. Les réglages d'ancrage/padding
// (`focusLeftFraction`, `focusPadding`) vivent dans `usePanZoom`.

// Story 10-3 — coloriage focus-map : profondeur de groupe de couleur (stable) + gris
// franc pour le hors-focus (contraste net lignée colorée ↔ reste grisé).
const ESPECE_COLOR_GROUP_DEPTH = 2 // couleur par Phylum, héritée par la descendance
const FOCUS_GREY_NODE = '#cbced4' // gris franc — nœud hors lignée/descendance focus
const FOCUS_GREY_LINK = '#dee1e6' // gris clair — lien hors focus (nettement estompé)
const FOCUS_LINK_DEFAULT = '#9aa6a0' // gris-vert neutre — lien en base (aucun focus)

// Repli d'encre d'un label dont le nœud n'a pas de couleur de branche (`nodeColorMap` incomplète —
// ne se produit qu'au nœud agrégat « … +X autres »). Filet, pas régime nominal : même rôle que
// `LABEL_NEUTRAL` dans la Couronne.
const ESPECE_LABEL_NEUTRAL = '#1a1a1a'
// Rang au-delà duquel la graisse passe de titre (600) à fût épaissi (500) — parité avec
// `LABEL_BOLD_MAX_LEVEL` de la Couronne : 0=Vivant, 1=Règne, 2=Phylum forment le TRONC.
const ESPECE_LABEL_BOLD_MAX_LEVEL = 2

// Story prep-postEpic10-3 (fix peinture) — layer `links` custom (mode espèce). Remplace le
// layer natif de @nivo/tree pour rejouer les liens dans l'ordre `gris → colorés` : en SVG
// le dernier peint l'emporte (pas de z-index), donc les liens DU PARCOURS passent au-dessus
// des liens hors-parcours grisés au lieu d'être recouverts par eux. Coords déjà en repère
// interne (Nivo applique la translation de marge sur le wrapper). Pas d'animation/tooltip
// de lien dans ce mode → un `<path>` statique suffit (parité avec `animate={false}`).
function FocusOrderedLinksLayer({ links, linkGenerator }: CustomSvgLayerProps<TaxonDatum>) {
  const ordered = orderLinksByPaint(links, (l) => l.color === FOCUS_GREY_LINK)
  return (
    <g>
      {ordered.map((link) => (
        <path
          key={link.id}
          data-testid={`link.${link.id}`}
          d={linkGenerator({ source: [link.source.x, link.source.y], target: [link.target.x, link.target.y] }) ?? undefined}
          fill="none"
          strokeWidth={link.thickness}
          stroke={link.color}
        />
      ))}
    </g>
  )
}

// Story backlog-realign-tree-e2e (T0, D7) — rôle d'un nœud dans la lignée du focus-map
// courant : `ancestor` (sur le chemin racine→focus, focus exclu), `focus` (le nœud
// focalisé), `descendant` (sous le focus). DÉRIVÉ du même prédicat que le coloriage
// (`computeFocusSet`/`findFocusPath`) — aucun calcul nouveau, aucune voie d'action.
type TreeLineageRole = 'ancestor' | 'focus' | 'descendant'

// Story backlog-realign-tree-e2e (T0, AC4/D7) — `nodeComponent` custom du MODE ESPÈCE.
// Réplique À L'IDENTIQUE le `<circle data-testid="node.<uid>">` natif de @nivo/tree
// (mêmes handlers via `useNodeMouseEventHandlers`, mêmes coords/couleur/rayon animés)
// et AJOUTE un attribut `data-lineage` READ-ONLY quand le nœud appartient au `focusSet`
// (absent sinon → React omet l'attribut undefined). Miroir DOM d'un état DÉJÀ calculé
// (`lineageRoleByUid`) : comportementalement neutre (jamais une voie d'action, aucun
// changement de couleur/libellé), bonus a11y (l'état de lignée devient annonçable). Le
// mode territoire (`ResponsiveTree`) n'utilise PAS ce composant → strictement intouché.
//
// Story prep-postepic10-13 (T4 / V4 / D2=B) — MARQUAGE DU NŒUD FILTRÉ. `markedNodeKeys`
// (clés `${level}:${name}` dérivées du `filtersSlice` par `filteredTreeNodeKeys`) ajoute
// un ANNEAU dédié (forme, pas couleur-seule — a11y daltonisme) + `data-filtered` autour
// des nœuds qui posent un filtre actif. SÉMANTIQUE DISTINCTE de l'illumination du nœud
// actif (`data-lineage`/coloriage focus-map) : « ce qui filtre » vs « où je suis ». Mode
// espèce uniquement (le mode territoire `ResponsiveTree` n'utilise pas ce composant).
function makeEspeceNodeComponent(
  lineageRoleByUid: ReadonlyMap<string, TreeLineageRole>,
  markedNodeKeys: ReadonlySet<string>,
): NodeComponent<TaxonDatum> {
  function EspeceTreeNode({
    node,
    isInteractive,
    onMouseEnter,
    onMouseMove,
    onMouseLeave,
    onMouseDown,
    onMouseUp,
    onClick,
    onDoubleClick,
    setCurrentNode,
    tooltip,
    tooltipPosition,
    tooltipAnchor,
    margin,
    animatedProps,
  }: NodeComponentProps<TaxonDatum>) {
    // Handlers identiques au Node natif (clic/hover → tooltip/onNodeClick conservés).
    const handlers = useNodeMouseEventHandlers(node, {
      isInteractive,
      onMouseEnter,
      onMouseMove,
      onMouseLeave,
      onMouseDown,
      onMouseUp,
      onClick,
      onDoubleClick,
      setCurrentNode,
      tooltip,
      tooltipPosition,
      tooltipAnchor,
      margin,
    })
    // Marqué si (rang,nom) ∈ filtres actifs (V4). L'anneau est décoratif (pointer-events
    // none) → le cercle interactif (data-testid + handlers) reste la cible des clics.
    const isFiltered = node.data.level !== undefined && markedNodeKeys.has(`${node.data.level}:${node.data.name}`)
    return (
      <>
        {isFiltered && (
          <animated.circle
            aria-hidden="true"
            r={animatedProps.size.to((s: number) => s / 2 + 4)}
            cx={animatedProps.x}
            cy={animatedProps.y}
            fill="none"
            // theme-encre-exempt: anneau de sélection autour d'un nœud, repère graphique et non texte (story backlog-admin-24)
            stroke="var(--color-accent)"
            strokeWidth={2.5}
            style={{ pointerEvents: 'none' }}
          />
        )}
        <animated.circle
          data-testid={`node.${node.uid}`}
          {...attributsNoeud(node.data)}
          data-lineage={lineageRoleByUid.get(node.uid)}
          data-filtered={isFiltered ? 'true' : undefined}
          r={animatedProps.size.to((s: number) => s / 2)}
          fill={animatedProps.color}
          cx={animatedProps.x}
          cy={animatedProps.y}
          {...handlers}
        >
          {isFiltered && <title>Filtre actif</title>}
        </animated.circle>
      </>
    )
  }
  EspeceTreeNode.displayName = 'EspeceTreeNode'
  return EspeceTreeNode
}

// Traverse l'arbre selon un chemin de drill-down
function findSubTree(root: TaxonDatum, path: string[]): TaxonDatum | null {
  if (path.length === 0) return root
  const [head, ...rest] = path
  const child = root.children?.find(c => c.name === head)
  return child ? findSubTree(child, rest) : null
}

// Compte les feuilles d'un sous-arbre (pour la hauteur dynamique)
function countLeaves(node: TaxonDatum): number {
  if (!node.children || node.children.length === 0) return 1
  return node.children.reduce((sum, child) => sum + countLeaves(child), 0)
}

// Profondeur max d'un sous-arbre (0 = feuille)
function treeDepth(node: TaxonDatum): number {
  if (!node.children || node.children.length === 0) return 0
  return 1 + Math.max(...node.children.map(treeDepth))
}

// Compte les nœuds à une profondeur donnée
function countNodesAtDepth(node: TaxonDatum, target: number, current: number = 0): number {
  if (current === target) return 1
  if (!node.children) return 0
  return node.children.reduce((sum, c) => sum + countNodesAtDepth(c, target, current + 1), 0)
}

// Calcule le chemin complet depuis la racine jusqu'au nœud cible
// Permet le drill-down à toute profondeur (pas seulement les enfants directs de la racine)
function findNodePath(root: TaxonDatum, targetName: string): string[] | null {
  if (!root.children) return null
  for (const child of root.children) {
    if (child.name === targetName) return [child.name]
    const subPath = findNodePath(child, targetName)
    if (subPath !== null) return [child.name, ...subPath]
  }
  return null
}

// Label personnalisé : affiche les nœuds intermédiaires, masque les feuilles (tooltip suffit)
// Défini HORS composant — référence stable
const TreeTaxoLabel: LabelComponent<TaxonDatum> = ({ label, animatedProps }) => {
  if (label.node.isLeaf) return null
  return (
    <animated.g
      transform={to([animatedProps.x, animatedProps.y], (x, y) => `translate(${x},${y})`)}
    >
      <animated.g
        transform={animatedProps.rotation.to((r: number) => `rotate(${r})`)}
      >
        <text
          textAnchor={label.textAnchor}
          dominantBaseline={label.baseline}
          style={{ fontSize: 11, fill: '#374151' }}
        >
          {label.label}
        </text>
      </animated.g>
    </animated.g>
  )
}

// Story prep-postEpic10-2 (D4) — label du mode ESPÈCE : visibilité pilotée par le zoom.
// Contrairement à `TreeTaxoLabel` (territoire, masque les feuilles), on rend TOUS les niveaux et on
// laisse le seuil décider — loin = Règne/Phylum seuls, près = familles.
//
// ⭐ **Le zoom lu ici est RELATIF AU FIT** (`PanZoomZoomContext`, 26-8 D3), plus le scale ABSOLU
// (`PanZoomScaleContext`) — revue navigateur du porteur, 2026-07-29. Motif chiffré dans `labelFit.ts`
// §2a : le fit de l'Arbre dépend du cadre et des données (0,15 à ~2,7), donc un seuil absolu
// signifiait « au cadrage initial » sur un écran et « bien après » sur un autre. Sur l'écran du
// porteur, la Classe manquait de 5 %.
//
// ⚠️ Le scale ABSOLU reste le bon index pour un usage GÉOMÉTRIQUE (contre-scaler une police, cf.
// `PartitionChart`/`SunburstChart`). Ici la question est « à quel point l'utilisateur a-t-il
// zoomé ? » — donc le ratio. Les deux contextes coexistent exprès, ne pas les confondre.
//
// ⚠️ **Fabriqué par une factory** (et non défini une fois pour toutes) parce qu'il lui faut le
// `focusSet` courant. La référence reste STABLE tant que le focus ne change pas (`useMemo` au site
// d'appel), ce qui préserve la propriété d'origine : Nivo ne re-render ces labels qu'au
// franchissement d'un pas de zoom, jamais pendant le pan (le `transform` CSS, lui, ne re-render rien).
//
// ⭐⭐ **Une COUCHE Nivo, et non plus un `labelComponent`, en deux passes : tous les halos, PUIS tous
// les textes** (story `backlog-halo-labels-zoom-trois-moteurs`, D4). Un `labelComponent` rend chaque
// label dans son propre `<g>`, halo puis texte, label APRÈS label : le halo du label N+1 recouvrait
// donc le texte du label N sur une colonne serrée (« Érinacéidés » lu « Érinaceio s » sur la capture
// du porteur, 2026-09-25). En deux passes, aucun halo ne peut plus passer DEVANT une lettre.
//
// ⚠️ **La position est calculée UNE fois** (`useLabels`, le hook même que la couche `labels` native de
// Nivo appelle, avec les défauts de `commonDefaultProps`) et lue par les deux passes : halo et texte
// ne peuvent pas se décaler l'un de l'autre. L'Arbre est rendu `animate={false}` (le zoom est un
// transform CSS), donc la couche native n'animait rien non plus : aucun ressort n'est perdu.
const ESPECE_TREE_LAYOUT = 'left-to-right' as const

const makeEspeceTreeLabelsLayer = (
  focusSet: Set<string>,
  nodeColorMap: Map<string, string>
): CustomSvgLayer<TaxonDatum> => {
  const EspeceTreeLabels = ({ nodes }: CustomSvgLayerProps<TaxonDatum>) => {
    const labels = useLabels<TaxonDatum>({
      nodes,
      label: commonDefaultProps.label,
      layout: ESPECE_TREE_LAYOUT,
      labelsPosition: commonDefaultProps.labelsPosition,
      orientLabel: commonDefaultProps.orientLabel,
      labelOffset: commonDefaultProps.labelOffset,
    })
    const z = useContext(PanZoomZoomContext)
    // Scale ABSOLU : usage strictement GÉOMÉTRIQUE (contre-scale de la police ET du halo), le seul
    // pour lequel 26-8 D3 déclare l'absolu légitime. La DÉCISION de révélation, elle, lit `z`.
    const scale = useContext(PanZoomScaleContext)
    const fontSize = especeTreeLabelFontSize(scale)

    const ecrits = labels.flatMap((label) => {
      // Le nœud agrégat « … +X autres » (option C) reste TOUJOURS lisible — sinon il serait caché par
      // le seuil du niveau famille et l'utilisateur ne saurait pas qu'il manque des familles.
      // `dansFocus` : un nœud que `pruneFocusAware` a délibérément révélé porte son nom quel que soit
      // le zoom — le cadrage focus est à `scale` ABSOLU fixe (1,1), donc son `z` varie avec le fit et
      // peut passer sous les seuils. Voir `LabelZoomOptions.dansFocus` (`labelFit.ts`).
      if (
        !label.node.data.isRest &&
        !labelVisibleAtRelativeZoom(label.node.data.level, z, { dansFocus: focusSet.has(label.node.uid!) })
      ) {
        return []
      }
      // ⭐ **Style porté de la Couronne** (revue navigateur 2026-07-29, 2ᵉ passe) : teinte de branche,
      // police à taille d'écran bornée, halo blanc. Les trois valeurs viennent des MÊMES sources que
      // `RadialTreeChart` — `applyColorRole(…, 'link')`, `especeTreeLabelFontSize`, `LABEL_HALO*` —
      // jamais d'un second exemplaire recopié à l'œil.
      //
      // ⚠️ La teinte part de la couleur de branche que l'Arbre calcule DÉJÀ (`nodeColorMap`, groupe
      // Phylum) et non du rang Classe comme la Couronne : les deux surfaces n'ont pas la même
      // dimension de coloration, et c'est l'encodage propre à chaque repr qui prime sur la copie.
      // Le rôle `'link'` est ce qui rend la couleur LISIBLE EN TEXTE (clarté plafonnée à `LINK_L_MAX`) —
      // sans lui, une couleur de nœud claire passerait sous le seuil de contraste.
      const couleurBranche = nodeColorMap.get(label.node.uid!)
      const horsFocus = focusSet.size > 0 && !focusSet.has(label.node.uid!)
      return [
        {
          id: label.id,
          teinte:
            etatNoeud(label.node.data) === 'eteint'
              ? ETEINT_LABEL
              : couleurBranche
                ? applyColorRole(couleurBranche, 'link')
                : ESPECE_LABEL_NEUTRAL,
          opacite: horsFocus ? DIMMED_OPACITY : 1,
          // Ce qui est COMMUN aux deux passes (position, ancrage, police, graisse, libellé), écrit
          // une seule fois : c'est ce qui garantit que le halo reste exactement sous sa lettre.
          commun: {
            transform: `translate(${label.x},${label.y}) rotate(${label.rotation})`,
            textAnchor: label.textAnchor,
            dominantBaseline: label.baseline,
            fontSize,
            // Graisse par rang, à l'identique de la Couronne : le tronc (Vivant/Règne/Phylum) porte
            // une graisse de titre, les rangs profonds un fût épaissi qui tient sur fond bruité.
            fontWeight: (label.node.data.level ?? 0) <= ESPECE_LABEL_BOLD_MAX_LEVEL ? 600 : 500,
            style: { userSelect: 'none' as const },
          },
          // Story 18-43 — S1 : label de nœud en FRANÇAIS (fallback latin), mono-token pour la
          // lisibilité de l'arbre. Story `backlog-arbre-inconnu-libelle-honnete` (AC1/AC2) — source
          // unique du libellé : on lit `label.node.data` (le `TaxonDatum`) et non la seule chaîne
          // rendue, le drapeau et le rang voyagent avec le nœud.
          texte: libelleNoeudTaxo(
            String(label.label),
            LEVEL_TO_RANG[label.node.data.level ?? -1],
            label.node.data.isUnknown
          ),
        },
      ]
    })

    return (
      <g style={{ pointerEvents: 'none' }}>
        {/* Passe 1 : les HALOS, seuls (`fill="none"`). Masquée à l'accessibilité : c'est un doublon
            graphique du texte, pas un second libellé. */}
        <g data-passe="halo" aria-hidden="true">
          {ecrits.map((l) => (
            <text
              key={l.id}
              {...l.commun}
              fill="none"
              stroke={LABEL_HALO}
              // Halo en unités UTILISATEUR, proportionnel à la police écran (D1, D5), au MÊME `scale`
              // que la police : les deux grossissent ensemble pendant la transition CSS et atterrissent
              // justes. ⛔ Jamais `vector-effect: non-scaling-stroke` : faux dans les trois moteurs
              // sous le `scale()` CSS du viewport (spike P1, `segmentPaint.largeurTraitEcran`).
              strokeWidth={haloStrokeWidth(scale, fontSize * scale)}
              strokeOpacity={LABEL_HALO_OPACITY}
              // `round` : le `miter` par défaut fait des éperons sur les angles des glyphes (D3).
              strokeLinejoin="round"
              strokeLinecap="round"
            >
              {l.texte}
            </text>
          ))}
        </g>
        {/* Passe 2 : les TEXTES, par-dessus TOUS les halos. */}
        <g data-passe="texte">
          {ecrits.map((l) => (
            <text key={l.id} {...l.commun} fill={l.teinte} fillOpacity={l.opacite}>
              {l.texte}
            </text>
          ))}
        </g>
      </g>
    )
  }
  return EspeceTreeLabels
}

// Story prep-postEpic10-2 (T2, AC5) — taille NATURELLE non-chevauchante de l'arbre mode espèce,
// dérivée du nombre de nœuds (pas de constante par tenant) :
//   height ∝ leafCount (pas vertical par feuille rendue) ;
//   width  ∝ profondeur rendue (largeur de colonne par niveau taxonomique).
// L'arbre est ensuite rendu sous le viewport pan/zoom (fit-whole au montage).
//
// ⭐ **Le calcul a déménagé dans `@/lib/especes/treeNaturalSize` le 2026-07-29** (revue navigateur
// du porteur : *« l'arbre le plus collé au bord possible »*). La largeur de colonne n'est plus une
// constante mais la variable d'ajustement du RATIO D'ASPECT au cadre mesuré — voir l'en-tête du
// module pour le chiffrage du défaut (33 % de la largeur occupée) et pourquoi la HAUTEUR, elle,
// reste pilotée par les seules feuilles.

// Construit un map name → nb_especes (agrégé) en parcourant l'arbre.
// Note : si plusieurs niveaux ont le même `name` (cas du bucket "Inconnu" présent à
// regne/phylum/classe/ordre/famille), seul le niveau le plus profond rencontré en DFS
// est conservé. Trade-off accepté pour un pattern canonique simple <Map<name, value>> ;
// en pratique les noms taxonomiques sont uniques hors "Inconnu".
function buildNameValueMap(node: TaxonDatum): Map<string, number> {
  const map = new Map<string, number>()
  function traverse(n: TaxonDatum) {
    if (n.value !== undefined) map.set(n.name, n.value)
    n.children?.forEach(traverse)
  }
  traverse(node)
  return map
}

// Story prep-postEpic10-3 (fix débordement tooltip) — le viewport pan/zoom est
// `overflow-hidden` (PanZoomViewport), donc un tooltip ancré toujours en bas-droite du
// curseur (`translate(14px,14px)`) se fait ROGNER près des bords bas/droit (cf. capture
// « Amphibia »). On bascule alors le tooltip vers le haut/gauche. La bascule se fait en
// `translate(-100%)` (taille-agnostique) ; ces empreintes servent UNIQUEMENT à décider
// QUAND basculer (place restante < empreinte ⇒ flip), pas à dimensionner.
const TOOLTIP_CURSOR_OFFSET = 14 // px — décalage du tooltip par rapport au curseur
const TOOLTIP_EST_W = 260 // px — empreinte horizontale estimée (min-w 240 + marge)
const TOOLTIP_EST_H = 150 // px — empreinte verticale estimée (titre + valeur + hint + padding)

const TREE_TAXO_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 20, bottom: 20, left: 120 },
  'export-capture':    { top: 50, right: 20, bottom: 20, left: 120 },
  'export-fullscreen': { top: 30, right: 20, bottom: 20, left: 120 },
}

export default function TreeTaxonomique({ codeZone, comparisonCode, currentTerritoireLabel, comparisonTerritoireLabel, onDrillChange, onEtatVue, treeSource, onNodeSelect, onNodeHover, focusKey = null }: TreeTaxonomiqueProps) {
  const { mode } = useChartRenderMode()
  // Story 26-15 — plafond de zoom du tenant (`representations_config.{repr}.max_zoom`), via le
  // Context dédié : décalque de `useRadialDepth`. Hors provider ⇒ défaut de la représentation.
  const maxZoom = useMaxZoom('tree')
  const minZoom = useMinZoom()
  const { communeData, speciesData, filters, applyFilterEvent, setTaxoFocus } = useAppStore()
  const isDrillLocked = useDrillLock()
  const chartRamp = useChartRamp()

  // Story 10-7 (AD3) — mode espèce activé dès qu'une source globale est injectée.
  const isEspeceMode = treeSource !== undefined

  // 1.4 — État de drill-down (mode territoire uniquement — l'espèce passe en focus-map).
  const [drillPath, setDrillPath] = useState<string[]>([])

  // Story 10-3 — état focus-map (mode espèce). `controlsRef` porte l'API impérative du
  // viewport (reposition/reset/rect) ; `tooltip` alimente l'overlay hors-transform (R5,
  // taille constante). La reposition est ANALYTIQUE (pas de capture de coords Nivo).
  const controlsRef = useRef<PanZoomControls | null>(null)
  // Conteneur de l'arbre espèce (wrapper du viewport pan/zoom).
  // ⚠️ **Callback ref, pas un `useRef` seul.** Le cadre n'est pas monté au premier rendu (états
  // no-data / structure pas encore dérivée) : un effet `[isEspeceMode]` courrait alors sur un
  // `ref.current === null` et ne serait JAMAIS relancé — la mesure resterait à `{0, 0}` pour
  // toujours, et l'arbre à sa taille historique, en silence. Le state est ce qui redéclenche
  // l'effet À L'ATTACHE du nœud, quel que soit le rendu qui le monte.
  const [especeContainerEl, setEspeceContainerEl] = useState<HTMLDivElement | null>(null)
  // Taille MESURÉE du cadre (revue navigateur 2026-07-29) — alimente le ratio d'aspect de la taille
  // naturelle, pour que l'arbre remplisse la largeur au lieu d'en laisser les deux tiers en vide.
  // `{0, 0}` = pas encore mesuré ⇒ le noyau retombe sur la taille historique.
  // Même patron de mesure que `RadialTreeRepresentation` / `SunburstRepresentation` : pas de
  // `ResponsiveWrapper` Nivo ici, et jsdom ne fournit ni `clientWidth` ni `ResizeObserver`.
  const [frameSize, setFrameSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 })
  // Story 23-1 — état/positionnement du tooltip overlay délégué au chrome de socle
  // (`useOverlayTooltip`, pur de store, générique sur le nœud @nivo). Empreintes de flip
  // = constantes historiques (parité exacte). `positionTooltip` reçoit le rect de la vue.
  const { tooltip, positionTooltip: positionOverlayTooltip, clearTooltip } = useOverlayTooltip<ComputedNode<TaxonDatum>>({
    cursorOffset: TOOLTIP_CURSOR_OFFSET,
    estWidth: TOOLTIP_EST_W,
    estHeight: TOOLTIP_EST_H,
  })

  // 1.9 — Reset drill-down quand le territoire change
  useEffect(() => {
    setDrillPath([])
  }, [codeZone])

  // Mesure du cadre (mode espèce uniquement — en territoire le conteneur n'est pas monté).
  // Un resize re-mesure ⇒ la taille naturelle se ré-accorde ⇒ `usePanZoom` re-fit sur resize :
  // l'arbre reste collé aux bords quand on redimensionne la fenêtre, il ne l'est pas qu'au montage.
  // ⛔⛔ **`useLayoutEffect` et NON `useEffect` — sinon le premier PAINT se fait au scale
  // d'amorçage** (mesure navigateur du porteur, 2026-08-03). Cette mesure alimente le
  // `contentWidth/Height` de `PanZoomViewport` ; tant qu'elle vaut 0, l'effet de cadrage de
  // `usePanZoom` sort en `return` anticipé (« pas de mesure ⇒ pas de décision ») et l'état reste
  // à `DEFAULT_MIN_SCALE = 0,15`. En phase passive, ce zéro survit au paint : le navigateur peint
  // un frame complet à `scale(0.15)`, où la police contre-scalée tombe à `19,68 × 0,15 ≈ 2,95 px`
  // sous un halo de 4 px d'écran OPAQUES : les noms disparaissaient sous des plaques blanches, à
  // chaque chargement et à chaque bascule de représentation. (Depuis la story
  // `backlog-halo-labels-zoom-trois-moteurs`, le halo suit la police (2 px au plancher) et n'est
  // plus posé en `non-scaling-stroke`, mesuré faux dans les trois moteurs sous le `scale()` CSS. Le
  // frame d'amorçage resterait faux pour le CADRAGE : la garde garde tout son objet.)
  //
  // ⚠️ Passer le cadrage de `usePanZoom` en layout-effect NE SUFFIT PAS : il n'a rien à cadrer
  // tant que cette mesure-ci n'est pas tombée. Les deux moitiés vont ensemble.
  // Verrou = `src/hooks/__tests__/usePanZoom.cadragePrePaint.test.tsx` (garde STATIQUE : aucun
  // test de rendu ne distingue les deux phases, jsdom ne peint pas).
  useLayoutEffect(() => {
    const el = especeContainerEl
    if (!isEspeceMode || !el) return
    const measure = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      // ⚠️ Repli sur l'objet PRÉCÉDENT à taille égale — même garde que `usePanZoom` sur la mesure du
      // viewport. Sans elle, chaque appel publie un objet NEUF : identité changée, donc re-render, donc
      // recalcul de la taille naturelle, pour une taille identique. Inoffensif tant que la mesure était
      // passive ; en phase de LAYOUT ce re-render devient synchrone et précède le paint — il a cassé
      // 8 tests de clic de `TreeTaxonomique` avant d'être posé. Le gaspillage préexistait, la phase
      // n'a fait que le rendre visible.
      setFrameSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [isEspeceMode, especeContainerEl])

  // Story `backlog-vue-tableau-6` (D6-5) : la Vue tableau suit le drill local. Mode territoire seul
  // (le mode espèce passe en focus-map, sans table).
  useEffect(() => {
    if (!onEtatVue || isEspeceMode) return
    onEtatVue({ chemin: drillPath })
  }, [drillPath, onEtatVue, isEspeceMode])

  // Story 10-7 (AC3 / C1) — mode espèce : arbre bâti sur le CATALOGUE COMPLET,
  // dépendant UNIQUEMENT de `treeSource` (jamais de `filters`). Référence STABLE
  // tant que la source ne change pas → un chip ne réduit jamais la structure ni
  // ne réinitialise le drill-down (sinon boucle de navigation bloquée).
  const especeTree = useMemo(() => {
    if (!treeSource) return null
    // Story `backlog-filtres-especes-10` : `arbreDeSource` (annoté sous filtre, élagué en mode
    // retirer). La structure reste indépendante des filtres de LIGNÉE (C1) : la sélection en est
    // exclue par la page (`filtresHorsLignee`).
    const root = arbreDeSource(treeSource)
    if (root) computeAggregates(root)
    return root
  }, [treeSource])

  // Mode territoire (INCHANGÉ) — arbre réactif aux observations filtrées du store.
  const territoireTree = useMemo(() => {
    if (treeSource) return null
    if (!communeData || !speciesData || !codeZone) return null
    const commune = communeData.get(codeZone)
    if (!commune) return null
    // Story `backlog-vue-tableau-6` : constructeur partagé avec la Vue tableau (déduplication par
    // espèce repliée, valeurs agrégées des nœuds internes).
    return construireArbreDuVivant(commune, speciesData, filters)
  }, [treeSource, communeData, speciesData, codeZone, filters])

  // Calcul de l'arbre complet — source injectée (espèce) OU store (territoire).
  const fullTree = isEspeceMode ? especeTree : territoireTree

  // Libellé du bouton retour : le nœud PARENT, nommé comme son libellé posé (série `backlog-noms-fr`,
  // story 4, D-N1 : « ← Cordés », plus « ← Chordata »). `drillPath` garde les noms LATINS (D-N2) :
  // seule la chaîne remise au parent change. Une chaîne, pas un objet : l'effet ne repart que si
  // le libellé change.
  const libelleRetour = useMemo(() => {
    if (drillPath.length === 0) return null
    if (drillPath.length === 1) return 'Vivant'
    const parent = fullTree ? findSubTree(fullTree, drillPath.slice(0, -1)) : null
    return parent
      ? libelleNoeudTaxo(parent.name, LEVEL_TO_RANG[parent.level ?? -1], parent.isUnknown)
      : libelleNoeudTaxo(drillPath[drillPath.length - 2], undefined, undefined)
  }, [fullTree, drillPath])

  // Notifie le parent du nouvel état de drill-down (label de la catégorie parente + handler retour)
  useEffect(() => {
    if (!onDrillChange) return
    if (libelleRetour === null) { onDrillChange(null, null); return }
    onDrillChange(libelleRetour, () => setDrillPath(p => p.slice(0, -1)))
  }, [libelleRetour, onDrillChange])

  // Map name → nb_especes du territoire comparé pour le miroir tooltip (lookup O(1))
  const comparisonValueMap = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compCommune = communeData.get(comparisonCode)
    if (!compCommune) return new Map()
    const filtered = filterObservations(compCommune.observations, speciesData, filters)
    if (filtered.length === 0) return new Map()
    // [20-3] miroir replié sur l'espèce (représentants) — cohérent avec territoireTree.
    const observedCdRefs = new Set(buildSpeciesRepresentatives(filtered, speciesData).values())
    const root = buildTaxoTree(speciesData, observedCdRefs)
    if (!root) return new Map()
    computeAggregates(root)
    return buildNameValueMap(root)
  }, [comparisonCode, communeData, speciesData, filters])

  // F3 — Réinitialise drillPath si le nœud drillé disparaît après un changement de filtres
  useEffect(() => {
    if (!fullTree || drillPath.length === 0) return
    const node = findSubTree(fullTree, drillPath)
    if (!node) setDrillPath([])
  }, [fullTree, drillPath])

  // Auto-drill : quand les filtres réduisent l'arbre à un chemin linéaire, zoomer automatiquement.
  // Story 10-3 — DÉSACTIVÉ en mode espèce : le focus-map remplace le drill-down (le clic
  // pose le focus, ne re-rootue plus l'arbre) → pas d'auto-drill. Territoire inchangé.
  useEffect(() => {
    if (isEspeceMode) return
    if (!fullTree) return
    const path: string[] = []
    let node = fullTree
    while (node.children && node.children.length === 1) {
      path.push(node.children[0].name)
      node = node.children[0]
    }
    setDrillPath(path)
  }, [fullTree, isEspeceMode])

  // Nœud courant affiché (drill-down ou racine)
  const displayNode = useMemo(() => {
    if (!fullTree) return null
    if (drillPath.length > 0) return findSubTree(fullTree, drillPath)
    return fullTree
  }, [fullTree, drillPath])

  // Story 10-3 (focus-map) — focusSet (lignée ∪ focus ∪ descendance) + lignée (root→focus).
  // Calculés sur `displayNode` (= fullTree complet en mode espèce). Sans focus → vides.
  const focusSet = useMemo(
    () => (isEspeceMode ? computeFocusSet(displayNode, focusKey) : new Set<string>()),
    [isEspeceMode, displayNode, focusKey]
  )
  const focusPath = useMemo(
    () => (isEspeceMode ? findFocusPath(displayNode, focusKey) : null),
    [isEspeceMode, displayNode, focusKey]
  )
  // Lignée (root → nœud focus) : toujours révélée par l'élagage (focus profond visible).
  // Clés = uids path-uniques (`nodeUid`, préfixes cumulés du chemin) — même identité que
  // `focusSet`/`node.uid` Nivo, pour ne pas re-révéler un homonyme « Inconnu » hors lignée.
  const lineageSet = useMemo(() => {
    const names = (focusPath ?? []).map((n) => n.name)
    const set = new Set<string>()
    for (let i = 0; i < names.length; i++) set.add(nodeUid(names.slice(0, i + 1)))
    return set
  }, [focusPath])
  // Story backlog-realign-tree-e2e (T0, AC4/D7) — rôle de lignée par uid, DÉRIVÉ des
  // ensembles déjà calculés (`focusSet` = ancêtres∪focus∪descendants, `lineageSet` =
  // racine→focus, `focusPath` = nœuds de la lignée). Aucun nouveau parcours d'arbre :
  // pour chaque uid du `focusSet`, on classe `focus` / `ancestor` / `descendant`. Vide
  // hors focus → le `nodeComponent` n'émet alors aucun `data-lineage`. Le `data-lineage`
  // est ainsi un pur miroir DOM du coloriage (même prédicat), jamais une voie d'action.
  const lineageRoleByUid = useMemo(() => {
    const map = new Map<string, TreeLineageRole>()
    if (!isEspeceMode || focusSet.size === 0) return map
    const focusUid =
      focusPath && focusPath.length > 0 ? nodeUid(focusPath.map((n) => n.name)) : null
    for (const uid of focusSet) {
      if (uid === focusUid) map.set(uid, 'focus')
      else if (lineageSet.has(uid)) map.set(uid, 'ancestor')
      else map.set(uid, 'descendant')
    }
    return map
  }, [isEspeceMode, focusSet, lineageSet, focusPath])
  // Story prep-postepic10-13 (T4 / V4) — nœuds MARQUÉS (filtre actif), dérivés du
  // `filtersSlice` (helper pur `filteredTreeNodeKeys`). Mode espèce uniquement
  // (gate `isEspeceMode` → le mode territoire ne marque rien). Distinct de `focusSet`
  // (illumination du nœud actif) : sémantiques séparées (D2=B).
  const markedNodeKeys = useMemo(
    () => (isEspeceMode ? filteredTreeNodeKeys(filters) : new Set<string>()),
    [isEspeceMode, filters],
  )
  // `nodeComponent` mémoïsé (identité stable hors changement de lignée/marquage) — porte
  // le `data-testid` natif + `data-lineage` additif (T0) + l'anneau/`data-filtered` (T4).
  // Mode espèce uniquement.
  const especeNodeComponent = useMemo(
    () => makeEspeceNodeComponent(lineageRoleByUid, markedNodeKeys),
    [lineageRoleByUid, markedNodeKeys],
  )
  // Story 10-3 (révélation focus — profondeur FIXE, plus de LOD piloté par le zoom en
  // continu) : au focus, on déprofondit le sous-arbre focus de `FOCUS_REVEAL_DEPTH`
  // niveaux SOUS le nœud focus (borné `MAX_RENDER_DEPTH`). Le zoom (molette) devient un
  // pur `transform` CSS fluide — la structure (`data` Nivo) ne change PAS au zoom, ce qui
  // supprime le « rebond » (re-layout/ressort react-spring) et l'explosion DOM. Le reste
  // (gris) reste à N=3.
  //
  // GARDE-FOU explosion famille (décision du 2026-06-05) : on ne déploie JAMAIS le
  // niveau FAMILLE (profondeur 5) pour un focus peu profond (règne/phylum/classe). Sinon
  // cliquer une grande classe (ex. Insecta ≈ milliers de familles) en révélerait TOUTES
  // d'un coup → des milliers de nœuds SVG → gel du navigateur (« casse l'interface »). Le
  // niveau famille n'est révélé qu'en focalisant un ORDRE (ou une famille). On descend donc
  // d'un cran par clic au niveau classe→ordre→famille, en gardant la richesse 2-niveaux du
  // phylum (phylum→classes→ordres, déjà borné car il s'arrête au niveau ordre).
  const focusDepthAbs = focusPath ? focusPath.length - 1 : 0
  const ORDRE_DEPTH = 4 // profondeur absolue du niveau Ordre — plafond pour un focus supra-ordre
  let focusRevealDepth = Math.max(BASE_RENDER_DEPTH, focusDepthAbs + FOCUS_REVEAL_DEPTH)
  if (focusDepthAbs < ORDRE_DEPTH) focusRevealDepth = Math.min(focusRevealDepth, ORDRE_DEPTH)
  focusRevealDepth = Math.min(MAX_RENDER_DEPTH, focusRevealDepth)

  // Nœud effectivement rendu : en mode espèce, élagage **focus-aware** (focus = colore +
  // révèle sa descendance à profondeur fixe ; reste à N=3). Mode territoire : INCHANGÉ.
  const renderNode = useMemo(() => {
    if (!displayNode) return null
    if (!isEspeceMode) return displayNode
    return pruneFocusAware(displayNode, focusSet, lineageSet, BASE_RENDER_DEPTH, focusRevealDepth)
  }, [displayNode, isEspeceMode, focusSet, lineageSet, focusRevealDepth])

  // Hauteur dynamique — si les labels feuilles tiennent (18px/feuille) dans 100vh, on étend et on les affiche
  const leafCount = useMemo(() => renderNode ? countLeaves(renderNode) : 0, [renderNode])
  const maxHeight = typeof window !== 'undefined' ? window.innerHeight : 800
  const idealHeight = leafCount * 18
  const showLeafLabels = idealHeight <= maxHeight
  const dynamicHeight = showLeafLabels ? Math.max(400, idealHeight) : maxHeight

  // Couleurs au niveau parent-des-feuilles (Ordres) pour différencier les paquets
  const colorDepth = useMemo(() => {
    if (!renderNode) return 1
    return Math.max(1, treeDepth(renderNode) - 1)
  }, [renderNode])

  const nodeColors = useMemo(() => {
    if (!renderNode) return chartRamp.slice(0, 1)
    const count = countNodesAtDepth(renderNode, colorDepth)
    return generateCategoricalColors(Math.max(count, 1), chartRamp)
  }, [renderNode, colorDepth, chartRamp])

  // Story 10-3 (T2 — focus-map color/grise) — map `key → couleur` stable (profondeur
  // de groupe FIXE, indépendante du LOD → pas de re-mélange au zoom). Sert au coloriage
  // fonctionnel des nœuds/liens : couleur si ∈ focusSet (ou base = pas de focus), gris
  // sinon. Mode espèce uniquement.
  const nodeColorMap = useMemo(
    () => (isEspeceMode && renderNode ? buildNodeColorMap(renderNode, ESPECE_COLOR_GROUP_DEPTH, chartRamp) : new Map<string, string>()),
    [isEspeceMode, renderNode, chartRamp]
  )
  // `nodeColor`/`linkColor` fonctionnels (mode espèce) — pris en compte par Nivo (le
  // type accepte une fonction). Base (focusSet vide) ⇒ tout coloré ; sinon hors-focus grisé.
  // Identité = `node.uid` Nivo (chemin de noms joint par `.`) — path-unique, donc un
  // homonyme « Inconnu » hors parcours n'hérite plus du focus d'un « Inconnu » sœur.
  const nodeColorFn = useCallback(
    (node: IntermediateComputedNode<TaxonDatum>) => {
      const k = node.uid
      // Story `backlog-filtres-especes-10` (AC1, mode griser) : le nœud éteint perd sa teinte.
      if (etatNoeud(node.data) === 'eteint') return ETEINT_COULEUR
      if (focusSet.size === 0 || focusSet.has(k)) return nodeColorMap.get(k) ?? chartRamp[0]
      return FOCUS_GREY_NODE
    },
    [focusSet, nodeColorMap, chartRamp]
  )
  const linkColorFn = useCallback(
    (link: IntermediateComputedLink<TaxonDatum>) => {
      const k = link.target.uid
      if (etatNoeud(link.target.data) === 'eteint') return ETEINT_COULEUR
      if (focusSet.size === 0 || focusSet.has(k)) return nodeColorMap.get(k) ?? FOCUS_LINK_DEFAULT
      return FOCUS_GREY_LINK
    },
    [focusSet, nodeColorMap]
  )

  // Label espèce — même patron de factory mémoïsée que le nœud plus haut : identité stable hors
  // changement de focus, donc pas de re-render des labels au pan ni au zoom continu.
  const especeLabelsLayer = useMemo(
    () => makeEspeceTreeLabelsLayer(focusSet, nodeColorMap),
    [focusSet, nodeColorMap]
  )

  // Story prep-postEpic10-2 (T2/AC5) — mode espèce : marges + taille naturelle de l'arbre.
  // Dérivée du nombre de nœuds RENDUS (leafCount/profondeur) → adaptatif petite base ↔ grosse base
  // sans branche par tenant. `Tree` à cette taille fixe est ensuite zoomé via le viewport.
  // Story 10-3 (R1) — marges = gouttières de labels (left/right) pour que la colonne la
  // plus profonde ne soit jamais coupée ni inatteignable.
  // ⚠️ Mémoïsé : cet objet est une DÉPENDANCE du calcul de taille naturelle ci-dessous. Recréé à
  // chaque rendu, il en ferait un `useMemo` décoratif qui recalcule tout à chaque frame de pan.
  const especeMargin: NivoMargin = useMemo(() => {
    const base = resolveMargin(TREE_TAXO_MARGINS, mode)
    return { top: base.top, bottom: base.bottom, left: LABEL_GUTTER_LEFT, right: LABEL_GUTTER_RIGHT }
  }, [mode])
  const renderedDepth = useMemo(() => (renderNode ? treeDepth(renderNode) : 1), [renderNode])
  // Taille naturelle — noyau PUR (`especeTreeNaturalSize`), qui porte aussi les coercitions
  // défensives : une marge ou une mesure absente ne doit jamais produire une largeur/hauteur NaN
  // sur le conteneur du viewport (style CSS invalide).
  //
  // ⚠️ `frameSize` vaut `{0, 0}` au premier rendu et sous jsdom (ni `clientWidth` ni
  // `ResizeObserver`) ⇒ le noyau rend alors EXACTEMENT la taille historique. Aucune décision de
  // forme ne se prend sur une absence de mesure.
  const { width: naturalWidth, height: naturalHeight } = useMemo(
    () =>
      especeTreeNaturalSize({
        depth: renderedDepth,
        leafCount,
        gutterLeft: especeMargin.left,
        gutterRight: especeMargin.right,
        marginTop: especeMargin.top,
        marginBottom: especeMargin.bottom,
        frameWidth: frameSize.width,
        frameHeight: frameSize.height,
      }),
    [renderedDepth, leafCount, especeMargin, frameSize]
  )

  // 1.7 — Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : un nœud au bout
  // duquel le clic fait quelque chose. Les gardes et leur pourquoi vivent ici.
  const noeudCliquable = useCallback((data: TaxonDatum): boolean => {
    // Vue figée (`?lock=1`) : le geste est INERTE. `applyFilterEvent`/`setTaxoFocus` étaient déjà
    // refusés par le store, mais `setDrillPath` plus bas ne l'était pas — le clic re-rootait
    // l'arbre sous le verrou, sans bouton retour pour remonter. La garde est ici, sur le geste :
    // les écritures DÉRIVÉES de `drillPath` (auto-drill sur chaîne linéaire, reset F3, reset au
    // changement de `codeZone`) restent actives, car ce sont elles qui rendent la vue figée.
    // Voir `useDrillLock` pour le pourquoi complet.
    //
    // ⚠️ `&& !isEspeceMode` n'est PAS une précaution décorative. La vue figée est territoire-only
    // (`setIsViewLocked` n'a qu'un call-site), mais `isViewLocked` est un SINGLETON de store :
    // faire reposer le mode espèce sur « le verrou ne sera jamais posé ailleurs » revient à
    // dépendre d'une hypothèse externe qu'aucun test ne tient. Or ce handler ne fait pas que
    // driller en mode espèce : il appelle `onNodeSelect`, qui promeut vers `/taxon/{rang}/{cd_ref}`
    // et n'a JAMAIS été filtré par le store. Une fuite de verrou rendrait donc l'arbre de
    // `/especes` (et de `/admin/arbre-vivant`) non navigable, en silence. On garde ce qu'on a
    // voulu garder : le drill du monde TERRITOIRE.
    if (isDrillLocked && !isEspeceMode) return false

    const level = data.level
    if (level === undefined || level === 0) return false // Ignore racine 'Vivant'

    // Story 7-23 AC2 — bucket de rang non renseigné : le filtre SQL ne matcherait pas
    // (chaîne vide côté DB vs jeton d'identité côté client), donc le clic est désactivé.
    // ⚠️ Raison plus forte, mesurée par `backlog-arbre-inconnu-libelle-honnete` : il n'y a
    // RIEN au bout que le dépliement ne donne déjà. Les 6 buckets survivants mènent tous à
    // une famille routable (0 cul-de-sac / 6). AC-N1 : ne pas « réactiver » ce clic.
    // Drapeau ÉMIS par `buildTaxoTree`, jamais redéduit du nom (D3).
    if (data.isUnknown === true) return false

    // Story 10-3 (option C) — nœud agrégat « … +X autres » : non cliquable (pas un vrai taxon).
    if (data.isRest) return false

    // Story `backlog-filtres-especes-10` (AC6) : un nœud éteint par les filtres ne fait rien. Garde
    // LOCALE : l'Arbre écrit au store lui-même (`setTaxoFocus`), la garde de page ne le voit pas.
    if (etatNoeud(data) === 'eteint') return false

    // Ce que fait le clic plus bas : un filtre de rang, une sélection (mode espèce) ou un drill
    // d'un nœud interne (mode territoire). Aucun des trois : le clic n'a rien au bout.
    if (LEVEL_TO_FILTER[level]) return true
    return isEspeceMode ? !!onNodeSelect && !!LEVEL_TO_RANG[level] : level <= 4 && !!fullTree
  }, [isDrillLocked, isEspeceMode, onNodeSelect, fullTree])

  // Gestion du clic : tout nœud non-racine → filtre croisé + drill-down pour les internes
  const handleNodeClick = (node: ComputedNode<TaxonDatum>) => {
    const level = node.data.level
    if (level === undefined || !noeudCliquable(node.data)) return

    // Filtre croisé basé sur le niveau taxonomique (chip zone 6 — pattern existant).
    // La structure de l'arbre (especeTree) n'en dépend pas → C1 préservé (pas de
    // réduction structurelle).
    const filterKey = LEVEL_TO_FILTER[level]
    if (filterKey) {
      if (isEspeceMode) {
        // Mode espèce (focus-map) : un clic de nœud est une NAVIGATION → parcours
        // taxonomique UNIQUE. `setTaxoFocus` vide les 5 niveaux hiérarchiques puis fixe
        // le nœud cliqué (toggle off au re-clic) → l'ancien parcours (ex. Isopoda) est
        // purgé et grisé, le nouveau (ex. Actinopterygii) devient le focus colorié. Sans
        // ça, `applyFilterEvent` cumulait les filtres et `deriveFocusKey` restait bloqué
        // sur l'ancien rang le plus profond.
        setTaxoFocus(filterKey, node.data.name)
      } else {
        // Mode territoire (INCHANGÉ) : multi-sélection cumulative (toggle intelligent).
        applyFilterEvent({ filterKey, value: node.data.name, source: 'TreeTaxonomique' })
      }
    }

    // Story 10-7 (AC4) — mode espèce : expose { rang, lbNom, cdRef } au parent
    // (10-8 promeut la card mise en avant taxon → /taxon/{rang}/{cd_ref}).
    if (isEspeceMode && onNodeSelect) {
      const rang = LEVEL_TO_RANG[level]
      if (rang) {
        onNodeSelect({ rang, lbNom: node.data.name, cdRef: node.data.cdRef ?? null })
      }
    }

    // Drill-down pour les nœuds internes — **mode TERRITOIRE uniquement** (navigation, AC3).
    // Story 10-3 (D-clic) : en mode espèce le clic ne re-rootue plus l'arbre (focus-map) ;
    // il pose le filtre (chip ci-dessus) qui dérive la `focusKey` côté parent (source unique)
    // → l'arbre illumine la lignée et repositionne. Pas de `setDrillPath` en espèce.
    if (!isEspeceMode) {
      const isInternal = node.data.level !== undefined && node.data.level >= 1 && node.data.level <= 4
      if (isInternal && fullTree) {
        const fullPath = findNodePath(fullTree, node.data.name)
        if (fullPath) setDrillPath(fullPath)
      }
    }
  }

  // 1.8 — Retour au niveau parent
  const handleBack = () => setDrillPath(prev => prev.slice(0, -1))

  // P11 (code review 2026-05-03) : tooltip stabilisé via useCallback (pattern « patch critique
  // 6-3 → 6-9 » restauré, mais en gardant l'accès aux closures comparison via deps explicites).
  const nodeTooltip = useCallback(({ node }: { node: ComputedNode<TaxonDatum> }) => {
    const isLeaf = node.isLeaf
    const isRoot = node.data.level === 0
    // Drapeau ÉMIS par `buildTaxoTree`, jamais redéduit du nom (D3).
    const isUnknown = node.data.isUnknown === true
    const isRest = node.data.isRest === true
    // Story `backlog-filtres-especes-10` (AC3) : « 4 sur 61 espèces » sous filtre, quand il apprend
    // quelque chose ; la ligne historique sinon.
    const filtre = libelleComptesNoeud(node.data) !== null
    const total = node.data.total ?? 0
    const value = filtre
      ? `${formatNumberFull(node.data.retenues ?? 0)} sur ${formatNumberFull(total)}`
      : node.data.value ?? 0
    const unit = `espèce${(filtre ? total : (node.data.value ?? 0)) > 1 ? 's' : ''}`
    const eteint = etatNoeud(node.data) === 'eteint'
    // ⚠️ Vue figée : aucun hint. Le geste est inerte (garde de `handleNodeClick`) — continuer à
    // afficher « Cliquez pour filtrer par classe et zoomer » ferait de l'infobulle une promesse
    // que le clic ne tient pas. On retire un signal mensonger ; on n'en ajoute aucun (pas de
    // `not-allowed`, pas de message d'indisponibilité — arbitrage du porteur).
    const hint = isDrillLocked && !isEspeceMode
      ? null
      : eteint
      ? NOEUD_ETEINT_TOOLTIP
      : isRoot
      ? null
      : isRest
        ? 'Familles supplémentaires — affinez via la liste de droite'
        : isUnknown
          // ⚠️ « Taxonomie manquante » disait la même contre-vérité que « Inconnu » : sous ce
          // nœud vivent l'Orvet et les six autres squamates du territoire, parfaitement
          // identifiés. Ce qui manque est le RANG, et il manque parce que *Reptilia* est
          // paraphylétique — pas parce que la donnée serait lacunaire (D4).
          ? 'Ce rang n’est pas renseigné pour ces taxons — dépliez pour atteindre les familles'
          : isLeaf
            ? `Cliquez pour filtrer par ${LEVEL_TO_LABEL[node.data.level ?? 5] ?? 'taxon'}`
            : `Cliquez pour filtrer par ${LEVEL_TO_LABEL[node.data.level ?? 1] ?? 'taxon'} et zoomer`
    const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel
    const comparison = hasComparison
      ? { value: comparisonValueMap.get(node.data.name) ?? null, territoireLabel: comparisonTerritoireLabel! }
      : undefined
    // Série `backlog-noms-fr` (D-N1, D2-1), DÉCIDÉ le 2026-10-21 : l'infobulle nomme le taxon en
    // FRANÇAIS, comme le libellé du nœud, et garde le latin sous les yeux en surtitre (« Aves ·
    // classe » au-dessus d'« Oiseaux »). Ne pas remettre le nom scientifique brut en titre.
    // Le bucket dit toujours quel RANG manque.
    const titre = infobulleNoeudTaxo(node.data.name, LEVEL_TO_RANG[node.data.level ?? -1], isUnknown)
    return (
      <ChartTooltipContent
        color={node.color}
        label={titre.label}
        surtitre={titre.surtitre}
        value={value}
        unit={unit}
        actions={hint ? [hint] : undefined}
        currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
        comparison={comparison}
      />
    )
    // `isDrillLocked`/`isEspeceMode` dans les deps : sans eux le hint resterait figé sur sa
    // valeur du premier rendu, et l'infobulle continuerait d'inviter au clic sous verrou.
  }, [comparisonCode, comparisonTerritoireLabel, currentTerritoireLabel, comparisonValueMap, isDrillLocked, isEspeceMode])

  // Marges (gouttières) du `Tree` espèce — servent à la géométrie analytique de reposition.
  // Coercition défensive : une marge absente (mode non résolu) ne doit jamais produire de
  // coordonnée NaN dans le `transform` du viewport (style CSS invalide, cadrage perdu).
  const finite = (n: number, fallback: number) => (Number.isFinite(n) ? n : fallback)
  const mLeft = finite(especeMargin.left, 0)
  const mTop = finite(especeMargin.top, 0)
  const mRight = finite(especeMargin.right, 0)
  const mBottom = finite(especeMargin.bottom, 0)

  // Story 10-3 (R5) — tooltip rendu HORS du `transform` (overlay sœur, taille constante).
  // On positionne au curseur via le rect du viewport (exposé par `controlsRef`).
  // Story 23-1 — délègue le calcul flip/position au chrome de socle ; ne reste ici que
  // l'adaptation du rect (source = `PanZoomViewport` via `controlsRef`, couplage NIVO-TREE).
  const positionTooltip = useCallback((node: ComputedNode<TaxonDatum>, e: { clientX: number; clientY: number }) => {
    positionOverlayTooltip(node, e.clientX, e.clientY, controlsRef.current?.getViewportRect() ?? null)
  }, [positionOverlayTooltip])
  // Story prep-postepic10-12 — l'entrée sur un nœud positionne le tooltip ET notifie
  // le parent de l'identité survolée (panneau Description, preview). Le débit/anti-flicker
  // (debounce) est géré côté parent (D2). `onNodeMouseMove` reste `positionTooltip` seul
  // (position du curseur) pour ne pas spammer `onNodeHover` à chaque pixel.
  const handleNodeMouseEnter = useCallback(
    (node: ComputedNode<TaxonDatum>, e: React.MouseEvent) => {
      surEntreeDatum(e, noeudCliquable(node.data))
      positionTooltip(node, e)
      onNodeHover?.(nodeDatumToSelection(node.data))
    },
    [positionTooltip, onNodeHover, noeudCliquable]
  )
  // Sous le mesh de `@nivo/tree`, passer d'un nœud à l'autre n'émet que le mouvement
  // (curseurGraphique.ts) : le curseur se relit là aussi.
  const handleNodeMouseMove = useCallback(
    (node: ComputedNode<TaxonDatum>, e: React.MouseEvent) => {
      surEntreeDatum(e, noeudCliquable(node.data))
      positionTooltip(node, e)
    },
    [positionTooltip, noeudCliquable]
  )
  const handleNodeMouseLeave = useCallback((_node: ComputedNode<TaxonDatum>, e: React.MouseEvent) => {
    surSortieDatum(e)
    clearTooltip()
    onNodeHover?.(null)
  }, [clearTooltip, onNodeHover])

  // Story 10-3 (AC2 v8 — cadrage HYBRIDE, décision du 2026-06-05) : on calcule le
  // cadrage du nœud focalisé (point + taille d'éventail) via le layout d3 (même moteur que
  // Nivo, sans DOM ni react-spring → déterministe, jamais d'échec silencieux). `usePanZoom`
  // applique une échelle min(échelle lisible, fit de l'éventail) : échelle fixe « parfaite »
  // pour les petits sous-arbres (classe/petite ordre), dézoom juste ce qu'il faut pour les
  // gros éventails (qui sinon débordaient). Nœud centré en Y, lignée visible à gauche.
  // Mémoïsé → stable hors changement de focus (ne combat pas le pan). `null` ⇒ fit-whole.
  const focusFraming = useMemo<FocusFraming | null>(() => {
    if (!isEspeceMode || !focusKey || !focusPath || !renderNode) return null
    const innerW = Math.max(1, naturalWidth - mLeft - mRight)
    const innerH = Math.max(1, naturalHeight - mTop - mBottom)
    return computeFocusFraming(renderNode, focusPath.map((n) => n.name), innerW, innerH, mLeft, mTop)
  }, [isEspeceMode, focusKey, focusPath, renderNode, naturalWidth, naturalHeight, mLeft, mTop, mRight, mBottom])

  // 1.10 — État no-data (message adapté au mode — Story 10-7 AC5)
  if (!fullTree || !displayNode || !renderNode) {
    return (
      <NoDataAnimation
        message={isEspeceMode ? 'Aucune espèce au catalogue' : 'Aucune donnée taxonomique disponible'}
        // B2 — la portée n'est territoriale QUE hors mode espèce : le catalogue d'espèces
        // n'appartient à aucun territoire, lui suffixer « pour ce territoire » (ou « pour ce
        // filtre ») désignerait un périmètre qui n'existe pas dans ce mode.
        portee={isEspeceMode ? undefined : 'territoire'}
      />
    )
  }

  // Story prep-postEpic10-2/10-3 (mode espèce UNIQUEMENT — FOCUS-MAP) — arbre rendu à
  // sa TAILLE NATURELLE non-chevauchante (`Tree` fixe) sous un viewport pan/zoom
  // (molette = zoom, glisser = pan). Le clic/filtre **illumine la lignée + descendance**
  // (couleur), **grise le reste** (présent), et amène le sous-arbre focus à gauche
  // (reposition). Le mode territoire (ci-dessous) reste sur `ResponsiveTree` *fit-to-card*
  // INCHANGÉ — toute cette branche est gardée par `isEspeceMode`. Le tooltip (R5) est
  // rendu hors `transform` (overlay sœur, taille constante). La révélation focus (10-3) est à
  // profondeur FIXE : le zoom est un pur `transform` CSS, la structure Nivo ne change PAS au zoom.
  if (isEspeceMode) {
    const tooltipOverlay = tooltip ? (
      <div
        style={{
          position: 'absolute',
          left: tooltip.x,
          top: tooltip.y,
          // Bascule taille-agnostique : `-100%` recule le tooltip de sa propre largeur/
          // hauteur quand il déborderait, sinon offset simple sous/à droite du curseur.
          transform: `translate(${tooltip.flipX ? `calc(-100% - ${TOOLTIP_CURSOR_OFFSET}px)` : `${TOOLTIP_CURSOR_OFFSET}px`}, ${tooltip.flipY ? `calc(-100% - ${TOOLTIP_CURSOR_OFFSET}px)` : `${TOOLTIP_CURSOR_OFFSET}px`})`,
          pointerEvents: 'none',
          zIndex: 30,
        }}
      >
        {nodeTooltip({ node: tooltip.node })}
      </div>
    ) : null
    return (
      // Story 23-1 — cadre présentationnel partagé (socle). L'overlay tooltip (hors transform)
      // est porté par le Frame ; `PanZoomViewport` (outil opt-in, audit §D-3) reste importé ici
      // et passé en `children`. Le Frame ne connaît ni @nivo/tree ni le pan/zoom.
      <RepresentationFrame
        minHeight={ESPECE_MIN_NATURAL_H}
        containerRef={setEspeceContainerEl}
        overlay={tooltipOverlay}
      >
        {/* Story `backlog-pilule-zoom-encre-et-parite-zoomables` (AC6) — **la pilule de zoom, et
            elle seule.** L'Arbre montait ce viewport depuis prep-postepic10-2 sans aucun retour au
            cadre : on pouvait s'enfoncer dans le dessin sans savoir comment en sortir.

            ⚠️ **Branche `isEspeceMode` UNIQUEMENT** — la branche territoire (plus bas) rend un
            `ResponsiveTree` fit-to-card sans viewport : elle est INATTEIGNABLE d'ici, et la pilule
            n'y aurait rien à recadrer.

            ⛔ **`recadrer` SEUL, sans `×N`** (`zoomIndicator: false` au catalogue) : c'est la seule
            repr dont `contentWidth/Height` est une taille DÉRIVÉE DU CONTENU (`especeTreeNaturalSize`
            depuis `renderedDepth`/`leafCount`/`frameSize`) et non une taille de boîte — donc dont le
            dénominateur du zoom relatif saute **sans geste de zoom** : à chaque clic de focus et à
            chaque resize. Ne pas « réparer » ça en rallumant l'indicateur ; le motif complet et le
            **critère de sortie vérifiable** vivent sur `REPRESENTATION_ZOOM` (`representationsCatalog.ts`),
            qui fait foi. Contrat verrouillé par `TreeTaxonomique.pilule.test.tsx`.

            ⚠️ **En COMPOSITION avec l'overlay tooltip**, pas à sa place : le tooltip garde le slot
            `overlay` du Frame (zIndex 30), la pilule est rendue hors transform juste après le
            viewport (zIndex 25). Deux chromes, deux coins, aucun conflit. */}
        <RepresentationZoomAffordance repr="tree" controlsRef={controlsRef}>
          {(zoomProbe) => (
            <PanZoomViewport
              contentWidth={naturalWidth}
              contentHeight={naturalHeight}
              // ⭐ **`resetKey` assis sur la MESURE DU CADRE — indispensable depuis que la taille
              // naturelle en dépend** (revue navigateur 2026-07-29, 2ᵉ passe). `usePanZoom` lit la
              // taille de contenu depuis une ref NON RÉACTIVE et ne re-fit que sur `resetKey` ou resize
              // du viewport : sans cette clé, la largeur passait de 910 à ~1620 au 2ᵉ rendu (arrivée de
              // la mesure) alors que le cadrage restait celui de 910 — l'arbre partait ~240 px à droite
              // et se faisait couper au bord.
              //
              // ⛔ **Ne PAS y mettre `naturalWidth`/`naturalHeight`.** Elles bougent à chaque changement
              // de focus (via `leafCount`) : la clé re-fitterait alors le viewport et ANNULERAIT la
              // reposition focus — exactement ce que la ref non réactive de `usePanZoom` existe pour
              // protéger. Le cadre, lui, ne change qu'au resize, qui doit bel et bien re-cadrer.
              resetKey={`${frameSize.width}x${frameSize.height}`}
              // ⭐ **Story 26-14 — plafond de zoom RELATIF au fit, et l'Arbre est le cas À PART.** Son
              // `contentWidth` dérive des DONNÉES (fit mesuré de 0,15 à ~0,5 selon tenant et filtre) et sa
              // police n'est PAS contre-scalée : sa lisibilité dépend du scale ABSOLU, contrairement aux
              // quatre SVG maison. D'où une entrée de table nettement plus généreuse — un plafond relatif
              // modeste y serait une régression MUETTE (à fit 0,15, « ×8 » ne donnerait que 1,2 de scale
              // absolu là où l'utilisateur atteignait 4, et le cadrage focus à échelle fixe 1,1 serait
              // rabattu sans un mot). Relation verrouillée par `zoomLimits.test.ts` (AC-8).
              maxZoom={maxZoom}
              minZoom={minZoom}
              controlsRef={controlsRef}
              focusFraming={focusFraming}
              ariaLabel="Zone de navigation de l’arbre taxonomique (molette pour zoomer, glisser pour déplacer)"
            >
              {/* Sonde du zoom RELATIF (rend `null`) : la pilule vit HORS du viewport, elle ne
                  peut donc pas lire `PanZoomZoomContext` elle-même. */}
              {zoomProbe}
              <Tree<TaxonDatum>
                width={naturalWidth}
                height={naturalHeight}
                data={renderNode}
                identity="name"
                layout={ESPECE_TREE_LAYOUT}
                mode="tree"
                // Story prep-postepic10-1 (AC2) — nom accessible sur le <svg role="img">.
                role="img"
                ariaLabel="Arbre taxonomique du catalogue d’espèces"
                nodeSize={(node) => {
                  if (node.isLeaf) {
                    const v = node.data.value ?? 1
                    return Math.max(6, Math.min(18, Math.sqrt(v) * 2))
                  }
                  return 8
                }}
                activeNodeSize={14}
                // Focus-map (T2) : coloriage fonctionnel — lignée/descendance colorées, reste grisé.
                nodeColor={nodeColorFn}
                linkColor={linkColorFn}
                // Story backlog-realign-tree-e2e (T0, AC4/D7) — nœud custom = circle natif
                // (data-testid + handlers) + `data-lineage` read-only dérivé du focusSet.
                nodeComponent={especeNodeComponent}
                // Fix peinture : layer `links` custom (gris peints sous les colorés) — le parcours
                // mis en valeur passe au-dessus des liens hors-parcours au lieu d'être recouvert.
                // Story `backlog-halo-labels-zoom-trois-moteurs` (D4) : la couche `labels` native est
                // REMPLACÉE par une couche à deux passes (tous les halos, puis tous les textes).
                layers={[FocusOrderedLinksLayer, 'nodes', especeLabelsLayer, 'mesh']}
                // Zoom = pur transform CSS : on désactive l'animation Nivo (react-spring) pour
                // qu'un changement de focus/structure n'entraîne PAS de re-layout « rebond ».
                animate={false}
                // R5 — tooltip natif désactivé ; rendu en overlay hors transform (taille constante).
                nodeTooltip={() => null}
                onNodeMouseEnter={handleNodeMouseEnter}
                onNodeMouseMove={handleNodeMouseMove}
                onNodeMouseLeave={handleNodeMouseLeave}
                isInteractive
                margin={especeMargin}
                onNodeClick={handleNodeClick}
              />
            </PanZoomViewport>
          )}
        </RepresentationZoomAffordance>
      </RepresentationFrame>
    )
  }

  return (
    // Racine du curseur des nœuds (backlog-cliquables-4) : le mesh de `@nivo/tree` reçoit le survol.
    <div style={{ position: 'relative', height: '100%', minHeight: dynamicHeight }} {...{ [ATTR_RACINE_CURSEUR]: '' }}>
      {/* 1.6/1.7 — Props validées par spike 6-9
          IMPORTANT : PAS de prop `value` ici — correction critique spike 6-9
          IMPORTANT : `nodeTooltip` (pas `tooltip`) — correction critique spike 6-9
          IMPORTANT : identity="name" (pas "id") — différent de @nivo/treemap */}
      <ResponsiveTree<TaxonDatum>
        data={renderNode}
        identity="name"
        layout="left-to-right"
        mode="tree"
        // Story prep-postepic10-1 (AC2) — nom accessible sur le <svg role="img">
        // que Nivo injecte (lève `svg-img-alt` sans changer le rendu). Additif :
        // profite aux deux modes (espèce sur /especes ET territoire, composant 10-7).
        role="img"
        ariaLabel={isEspeceMode ? 'Arbre taxonomique du catalogue d’espèces' : 'Arbre taxonomique du territoire'}
        nodeSize={(node) => {
          if (node.isLeaf) {
            const v = node.data.value ?? 1
            return Math.max(6, Math.min(18, Math.sqrt(v) * 2))
          }
          return 8
        }}
        activeNodeSize={14}
        nodeColor={nodeColors}
        fixNodeColorAtDepth={colorDepth}
        // Série `backlog-noms-fr` (story 4, D4-1) : le libellé POSÉ d'un nœud dit son nom français
        // (« Oiseaux »), latin sans traduction ; même source que le mode espèce. Le défaut Nivo
        // (`label: 'id'`) rendait le `lb_nom`. Lu par `TreeTaxoLabel` comme par le label Nivo par
        // défaut (`showLeafLabels`) ; `identity`, le clic et le drill gardent le nom latin (D-N2).
        label={(n) => libelleNoeudTaxo(n.data.name, LEVEL_TO_RANG[n.data.level ?? -1], n.data.isUnknown)}
        labelComponent={showLeafLabels ? undefined : TreeTaxoLabel}
        nodeTooltip={nodeTooltip}
        highlightAncestorNodes
        highlightDescendantNodes
        isInteractive
        margin={resolveMargin(TREE_TAXO_MARGINS, mode, { right: showLeafLabels ? 120 : 20 })}
        onNodeMouseEnter={(node, e) => surEntreeDatum(e, noeudCliquable(node.data))}
        onNodeMouseMove={(node, e) => surEntreeDatum(e, noeudCliquable(node.data))}
        onNodeMouseLeave={(_node, e) => surSortieDatum(e)}
        onNodeClick={handleNodeClick}
      />
    </div>
  )
}
