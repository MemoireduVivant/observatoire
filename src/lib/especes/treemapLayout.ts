// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { hierarchy, treemap, type HierarchyRectangularNode } from 'd3-hierarchy'
import type { SupraCoord } from '@/components/dashboards/representations/types'
// ⚠️ Plus de `UNKNOWN_BUCKET` : ce module lit le drapeau `isUnknown` ÉMIS par `buildTaxoTree`,
// il ne compare plus au jeton (D3).
import { valeurPropre, type TaxonDatum } from './buildTaxoTree'
import { buildAncres, buildSiblingIndex, champsAncre, champsEpingle, champsLignee, nodeCoordOf, tableLignee } from './partitionLayout'
import { REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from './reglagesArbre'
import { fratrieMixte } from './rangVisible'

/**
 * Story 26-9 (ADR-26-10 volet B) — **layout PUR de la Mosaïque** : `d3.treemap` maison, sans React,
 * sans DOM, sans `@nivo/treemap`. Jumeau de `buildPartition` (`partitionLayout.ts`) pour l'identité
 * des données, jumeau de `radialTreeLayout` pour le fait d'être **paramétré en PIXELS**.
 *
 * ⭐ **Ce que ce module achète, et pourquoi il n'y avait pas d'autre porte.** Sous le
 * `transform: scale()` du `PanZoomViewport`, un `ResponsiveTreeMap` fait l'une de deux choses,
 * toutes deux mauvaises : son `ResizeObserver` remesure le conteneur transformé et **relayoute**
 * (les carreaux bougent pendant le zoom), ou il ne remesure pas et le rendu est flou. Et le
 * contre-scale `PanZoomScaleContext` **n'atteint pas** les labels Nivo, posés par son layout
 * interne. Le clivage n'est donc pas « Nivo vs SVG maison » mais **« layout remesuré vs layout
 * calculé une fois sur une boîte FIXE »** : c'est parce que l'Empilement, le Rayonnement et la
 * Couronne calculent leur géométrie **une fois** à partir de la boîte du cadre, puis la laissent
 * transformer en CSS, qu'ils sont zoomables gratuitement. La Mosaïque rejoint cette famille et
 * devient le 5ᵉ consommateur d'un viewport déjà écrit et testé, **sans y toucher une ligne**.
 *
 * ⚠️⚠️ **`size([width, height])` EN PIXELS — surtout PAS `size([1,1])`, malgré la lettre de
 * l'ADR.** L'ADR écrit `d3.treemap().size([1,1])` par analogie avec `partition().size([1,1])` ;
 * **l'analogie ne tient pas**. `d3.treemap` pave par défaut en `treemapSquarify`, qui optimise le
 * **rapport d'aspect** des carreaux *dans les unités du layout*. Sur `d3.partition`, `x` et `y` ont
 * des sémantiques indépendantes (fratrie / profondeur) : normaliser est neutre. Ici, normaliser au
 * carré unité puis rendre dans une boîte de 1600 × 500 étire **chaque** carreau d'un facteur 3,2 —
 * squarify croit fabriquer des carrés et produit des lamelles, et la Mosaïque cesse d'être une
 * mosaïque. Mesuré et capturé au spike T0 de la story.
 *
 * ⚠️ **L'invariance au zoom ne vient PAS de la normalisation, elle vient de la boîte FIXE.** Le SVG
 * est rendu à `size`, puis le viewport le scale en CSS ; le layout n'est recalculé qu'au **resize
 * du cadre**, jamais au zoom. C'est exactement la propriété que Nivo n'avait pas.
 *
 * ⛔ **Pas de `rootId`, pas d'option de re-root** : le drill de la Mosaïque est hors périmètre
 * (§6 backlog de l'Epic 26, `deferred-work.md` l.2238). Un paramètre mort serait un dead-export.
 *
 * ⛔ **`computeAggregates` n'est PAS appelé** — le `.sum()` de d3 fait le travail, et la Mosaïque
 * évite délibérément de muter un arbre partagé. Ce choix, hérité du wrapper Nivo, survit au portage.
 */

/**
 * Hauteur (px) du **bandeau de tête** réservé à chaque nœud interne rendu — l'équivalent maison de
 * `enableParentLabel` de Nivo.
 *
 * ⭐ **Structurel, pas cosmétique.** Un treemap est imbriqué : les enfants recouvrent leur parent,
 * donc un label de parent centré dans son rectangle serait écrit **sous** ses enfants. Or le LOD de
 * 26-8 n'autorise au fit que les nœuds de `depth ≤ 3` (Règne, Phylum, Classe) — c'est-à-dire
 * **exactement les parents**. Sans bandeau, le premier écran de la Mosaïque n'aurait **aucun
 * label**. Le bandeau et le LOD ne sont pas deux sujets : l'un est la condition de l'autre.
 *
 * ⚠️ **Nombre de GÉOMÉTRIE, pas de typographie** — c'est le seul nombre neuf de la story, et il ne
 * relève donc pas de l'interdit d'AC-9e sur les seuils de label en littéral (`labelSkipSize`,
 * `parentLabel`, 42, 80), qui portent tous sur la décision « ce texte a-t-il le droit de s'écrire ».
 * Cette décision-là reste entièrement dans `labelFit.ts`, intouché.
 *
 * ⏳ **Valeur tranchée DEVANT L'ÉCRAN (méthode Q8), pas au calcul.** Trois valeurs instrumentées et
 * capturées sur le catalogue d'une base réelle (1600 × 1000, clair + sombre, au fit et à ×2,4) :
 *
 *   14 → bandeaux CRAMPÉS (le nom touche les deux bords), 18 labels au fit, **508** au zoom
 *   **18 → bandeaux lisibles, 17 labels au fit, 516 au zoom** ← retenu
 *   22 → bandeaux confortables mais **6 % de labels en moins au zoom (487)**, pour aucun gain de
 *        lisibilité visible à la capture : la place prise au bandeau est prise AUX ENFANTS
 *
 * ⇒ 18 est le point où le bandeau devient lisible sans que les enfants commencent à le payer.
 * ⚠️ **Le compte de débordements n'a PAS servi d'arbitre** : il est non monotone sur les trois
 * valeurs (0 / 1 / 1 au fit ; 3 / 0 / 0 au zoom), parce qu'il mesure le bruit d'estimation de
 * `CHAR_RATIO` (0,58) et non une propriété du bandeau. S'en servir aurait été surajuster à une
 * chaîne (« Mammifères »).
 */
export const TREEMAP_HEADER_PX = 18

/**
 * Fraction MAXIMALE de la hauteur d'un carreau que son bandeau a le droit de prendre.
 *
 * ⚠️ **Correctif de revue de code 26-9 — sans ce plafond, un parent plus bas que `headerPx` fait
 * DISPARAÎTRE tout son sous-arbre, hors de sa propre boîte.** Ce n'est pas une précaution
 * théorique, c'est le comportement documenté de `d3-hierarchy` : dans `treemap/index.js`, après
 * `y0 += paddingTop(node)`, si `y1 < y0` alors `y0 = y1 = (y0 + y1) / 2` — la bande de tuilage
 * devient de hauteur NULLE **et son ordonnée tombe sous le bas du parent**. Les enfants héritent
 * donc d'une hauteur 0 à une position hors du parent, récursivement sur tout le sous-arbre.
 *
 * Mesuré sur une fixture à queue longue (884 nœuds), part des carreaux d'aire nulle avant le
 * plafond : 3,5 % à 1600 × 1000, **22,5 %** à 1200 × 500, **40,7 %** à 900 × 400 et **64,5 %** à
 * 900 × 320 — soit exactement `TREEMAP_MIN_HEIGHT`, la boîte d'un cadre effondré. Et le zoom ne
 * les ramène JAMAIS : le layout n'est recalculé qu'au resize (c'est toute la propriété de D2).
 *
 * ⭐ **Le plafond n'invente aucun seuil visuel** (interdit de la story) : il rend seulement
 * exécutable la phrase de D3 — *« la place prise au bandeau est prise AUX ENFANTS »*. À 1/2, un
 * carreau garde toujours au moins la moitié de sa hauteur pour ses enfants ; au-dessus de
 * `2 × headerPx` (36 px, la quasi-totalité des nœuds nommés au fit) le bandeau vaut `headerPx`
 * **exactement**, donc le dessin capturé en T7 est inchangé là où il a été arbitré. En dessous, le
 * bandeau rétrécit, son label passe sous le plancher de `fitOrientedLabel` et se tait — un parent
 * perd son nom au lieu que ses enfants perdent leur existence.
 */
const HEADER_MAX_FRACTION = 0.5

/**
 * Hauteur EFFECTIVE du bandeau d'un carreau de hauteur `nodeHeight` — **point de vérité unique**,
 * consommé par le layout (`paddingTop`) ET reporté sur chaque `TreemapRect` (`headerH`) pour que le
 * rendu n'ait rien à recalculer. C'est ce qui rend la désynchronisation « label écrit hors de sa
 * bande réservée » structurellement impossible plutôt que seulement improbable.
 */
export function headerHeightFor(nodeHeight: number, headerPx: number): number {
  if (!(nodeHeight > 0) || !(headerPx > 0)) return 0
  return Math.min(headerPx, nodeHeight * HEADER_MAX_FRACTION)
}

/**
 * Un carreau de la Mosaïque, en **PIXELS de la boîte de contenu** (jamais des coordonnées
 * normalisées, cf. le ⚠️⚠️ ci-dessus). Le rendu ne fait plus que peindre et espacer.
 */
export interface TreemapRect {
  /** Coordonnée du socle (`{kind:'supra', rang, lbNom}`) — monnaie du cross-filter. */
  coord: SupraCoord
  name: string
  /** Niveau taxonomique (`1=Règne … 5=Famille`). La racine `Vivant` (level 0) est EXCLUE. */
  level: number
  /** Profondeur d3 dans la vue (la Mosaïque n'ayant pas de drill, elle égale `level`) — c'est ELLE
   *  que lit la garde de parenté des labels (`appliquerParente`, 26-13), par parité stricte avec
   *  l'Empilement. ⚠️ Le LOD par rang qui la lisait avant (26-8) a été SUPPRIMÉ en 26-13 : la
   *  profondeur ne décide plus d'un droit d'écrire, seulement d'une cohérence parent↔enfant. */
  depth: number
  /** Richesse spécifique agrégée = `COUNT(DISTINCT cd_ref_sp)` (ADR-20-04, INV-F). */
  value: number
  x: number
  y: number
  w: number
  h: number
  /** Feuille de l'arbre (famille) → label centré dans le carreau ; sinon label dans le bandeau. */
  isLeaf: boolean
  /** Hauteur EFFECTIVE (px) du bandeau de tête réservé par le layout — `0` sur une feuille (rien ne
   *  la recouvre, son label prend le carreau entier). Reportée ici plutôt que recalculée au rendu :
   *  le plafond `HEADER_MAX_FRACTION` rend la valeur DÉPENDANTE de la hauteur du carreau, donc deux
   *  calculs séparés divergeraient au premier carreau bas — en silence, et hors de sa bande. */
  headerH: number
  /** Bucket « Inconnu » (taxonomie absente) → **non filtrable** (miroir strict de la table). */
  isUnknown: boolean
  /** Index DFS de la classe ancêtre, `-1` au-dessus de la classe. Entrée de `colorForNode`. */
  classeIndex: number
  /** Index dans la fratrie, en ordre d'INSERTION. Entrée de `colorForNode`. */
  siblingIndex: number
  /** Story `backlog-arbre-couleurs-2` (D2-3) : `level` de l'ancre quand ce n'est pas une classe. */
  niveauAncre?: number
  /** Story `backlog-arbre-couleurs-2` (D2-5) : la fratrie affichée mélange les rangs. */
  fratrieMixte?: true
  /** Story `backlog-arbre-couleurs-3` : lignée de couleur (`champsLignee`), en mode lignée seulement. */
  lignee?: { j: number; demiLargeur: number }
  /** Story `backlog-arbre-couleurs-6` : `cd_ref` de l'ancre épinglée (`champsEpingle`), sous épingle seulement. */
  cdRefAncre?: number
  /** Story `backlog-filtres-especes-10` : espèces retenues par les filtres et total du catalogue,
   *  recopiés de `TaxonDatum`. Absents sans filtre ; `retenues: 0` = éteint (`etatNoeud`). */
  retenues?: number
  total?: number
}

export interface BuildTreemapOptions {
  /** Largeur (px) de la boîte de contenu, mesurée **hors transform** (`el.clientWidth`). */
  width: number
  /** Hauteur (px) de la boîte de contenu, mesurée **hors transform** (`el.clientHeight`). */
  height: number
  /** Bandeau de tête des nœuds internes. Défaut `TREEMAP_HEADER_PX`. */
  headerPx?: number
  /** Story `backlog-arbre-couleurs-3` : réglages de l'arbre (`useReglagesArbre`). Absent : le défaut. */
  reglages?: ReglagesArbre
}

/**
 * Construit la liste plate ordonnée des carreaux depuis la hiérarchie `buildTaxoTree`.
 *
 * Les **quatre gestes qui font l'identité des données** sont recopiés de `buildPartition` **sans
 * rien y changer** — c'est ce qui garantit que la Mosaïque raconte la même histoire que la table,
 * l'Empilement, le Rayonnement et la Couronne :
 *
 *  1. `.sum(feuille → value)` — **feuilles uniquement** (`children ? 0 : value`) : une `value`
 *     d'interne serait double-comptée (additivité §D-1) ;
 *  2. `.sort(richesse ↓, puis nom `localeCompare 'fr'`)` — même ordre, donc même déterminisme de
 *     golden que `buildPartition` (le test l'asserte **contre** `buildPartition`, pas contre une
 *     liste recopiée à la main) ;
 *  3. `classeIndex` / `siblingIndex` par les helpers **partagés** `buildClasseIndex` /
 *     `buildSiblingIndex`. ⛔ Les recalculer ici donnerait deux couleurs pour `Aves` sur la même
 *     page sans qu'aucun test ne rougisse — la faute exacte que 26-11 a fermée en exportant ces
 *     deux fonctions ;
 *  4. DFS pré-ordre manuel sur les enfants triés — l'ordre de la liste EST la clé du golden **et**
 *     l'ordre de peinture (les parents avant leurs enfants, qui les recouvrent : c'est le z-order
 *     d'un treemap, et il rend le hit-test correct gratuitement). Racine `Vivant` (`depth 0`)
 *     **EXCLUE**, comme dans `buildPartition`.
 *
 * `root` nul (catalogue vide) ou boîte non mesurée (`width`/`height ≤ 0`) → `[]`.
 */
export function buildTreemap(
  root: TaxonDatum | null,
  { width, height, headerPx = TREEMAP_HEADER_PX, reglages = REGLAGES_ARBRE_DEFAUT }: BuildTreemapOptions,
): TreemapRect[] {
  if (!root) return []
  if (!(width > 0) || !(height > 0)) return []

  const ancres = buildAncres(root)
  const { classeOf, niveauAncreOf } = ancres
  const demi = tableLignee(ancres.nbAncres, reglages)
  const siblingOf = buildSiblingIndex(root)

  const h = hierarchy<TaxonDatum>(root)
    .sum(valeurPropre)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || a.data.name.localeCompare(b.data.name, 'fr'))

  const rootRect = treemap<TaxonDatum>()
    .size([width, height])
    // ⚠️ **Bandeau à 0 SUR LA RACINE.** `Vivant` est exclu du rendu (comme dans `buildPartition`) :
    // lui réserver un bandeau créerait une bande morte de `headerPx` en haut du cadre, sous
    // laquelle aucun label ne serait jamais écrit. Nivo, lui, RENDAIT un label « Vivant » —
    // c'est la seule chose que le portage retire volontairement à l'écran.
    //
    // ⚠️ **Et PLAFONNÉ à la moitié de la hauteur du carreau** (`headerHeightFor`, correctif de
    // revue) : un `paddingTop` supérieur à la hauteur disponible ne « déborde » pas, il effondre
    // le sous-arbre ENTIER à une ordonnée située SOUS le parent (cf. le bloc de doc de
    // `HEADER_MAX_FRACTION`). `node.y0`/`node.y1` sont déjà posés quand d3 appelle ce callback —
    // le clamp voit donc la vraie hauteur du carreau, pas une estimation.
    .paddingTop((node) => (node.depth === 0 ? 0 : headerHeightFor(node.y1 - node.y0, headerPx)))
    // ⛔ `paddingInner`/`paddingOuter` restent à **0** : l'espacement entre frères se fait à la
    // PROJECTION, par le pad scalaire du modèle icicle (`PARTITION_PAD`). Un padding en unités de
    // layout donnerait une gouttière anisotrope et ferait diverger la Mosaïque des trois autres.
    (h)

  const out: TreemapRect[] = []
  const visit = (node: HierarchyRectangularNode<TaxonDatum>) => {
    const data = node.data
    const level = data.level ?? node.depth
    // Nœud RACINE (depth 0, `Vivant`) EXCLU — il occupe toute la boîte et n'est pas filtrable.
    if (node.depth >= 1) {
      const coord = nodeCoordOf(data.name, level)
      // Défensif : un nœud sans coord supra (hors 1..5) n'a pas sa place dans la Mosaïque.
      if (coord) {
        const hauteur = Math.max(node.y1 - node.y0, 0)
        const isLeaf = !node.children || node.children.length === 0
        out.push({
          coord,
          name: data.name,
          level,
          depth: node.depth,
          value: node.value ?? 0,
          x: node.x0,
          y: node.y0,
          w: Math.max(node.x1 - node.x0, 0),
          h: hauteur,
          isLeaf,
          // MÊME fonction, MÊME entrée que celle que d3 a consommée en `paddingTop` ci-dessus.
          headerH: isLeaf ? 0 : headerHeightFor(hauteur, headerPx),
          // Drapeau ÉMIS par `buildTaxoTree`, jamais redéduit du nom (D3).
          isUnknown: data.isUnknown === true,
          classeIndex: classeOf.get(data) ?? -1,
          siblingIndex: siblingOf.get(data) ?? 0,
          ...champsAncre(niveauAncreOf, data),
          ...champsLignee(ancres, demi, data),
          ...champsEpingle(ancres.cdRefAncreOf, reglages, data),
          ...(fratrieMixte(node.parent?.data) ? { fratrieMixte: true as const } : {}),
          ...(data.retenues !== undefined ? { retenues: data.retenues, total: data.total } : {}),
        })
      }
    }
    node.children?.forEach(visit)
  }
  visit(rootRect)
  return out
}

/**
 * Story `backlog-arbre-couleurs-1` (D1-2), **index, dans `nodes`, du parent DESSINÉ de chaque
 * carreau**, `-1` pour un carreau posé directement sur le fond (sous la racine `Vivant`, exclue).
 *
 * Lu sur la STRUCTURE, jamais sur la géométrie : la liste est un DFS pré-ordre (parents d'abord),
 * donc le parent d'un carreau est le dernier carreau qui le précède à une profondeur moindre. Un
 * nœud écarté par `buildTreemap` (sans coord supra) n'est pas dessiné : ses enfants retombent sur
 * l'ancêtre dessiné le plus proche, qui est bien la couleur que le navigateur voit sous eux.
 */
export function indexParentsDessines(nodes: ReadonlyArray<Pick<TreemapRect, 'depth'>>): number[] {
  const pile: number[] = []
  return nodes.map((n, i) => {
    while (pile.length && nodes[pile[pile.length - 1]].depth >= n.depth) pile.pop()
    const parent = pile.length ? pile[pile.length - 1] : -1
    pile.push(i)
    return parent
  })
}
