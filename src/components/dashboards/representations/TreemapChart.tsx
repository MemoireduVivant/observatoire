// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useContext, useMemo } from 'react'
import { indexParentsDessines, type TreemapRect } from '@/lib/especes/treemapLayout'
import type { SupraCoord } from './types'
import { colorForNode, isActive } from '@/lib/especes/partitionLayout'
import { REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from '@/lib/especes/reglagesArbre'
import { appliquerParente, fitOrientedLabel } from '@/lib/especes/labelFit'
import { fitRangEnLigne, rangAEcrire } from '@/lib/especes/rangVisible'
import LibelleEtRang, { type RangDecide } from './LibelleEtRang'
import { darkenHex } from '@/utils/colors'
import { SEGMENT_STROKE_WIDTH, SEGMENT_STROKE_DARKEN, strokeFadeForSize } from '@/lib/especes/segmentStroke'
import { DIMMED_OPACITY, ETEINT_COULEUR, ETEINT_OPACITY, SEGMENT_PAD, PAGE_BACKGROUND, couleurLibelle, couleurPeinte, largeurTraitEcran } from '@/lib/especes/segmentPaint'
import { attributsNoeud, etatNoeud } from '@/lib/especes/arbreFiltre'
import { translateTaxonLabel } from '@/utils/formatters'
import { libelleNoeudTaxo } from '@/lib/especes/libelleTaxon'
import { PanZoomScaleContext, PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'
import { cursorForNode } from './gestureAffordance'
import { createLabelStatsAccu, noteLabel, useLabelStatsProbe } from './labelStatsProbe'

/**
 * Story 26-9 (ADR-26-10 volet B) — couche de RENDU SVG privée de la **Mosaïque** (carreaux
 * imbriqués). **NON enregistrée** dans le registre : elle reçoit des props internes
 * (`TreemapRect[]` + géométrie), PAS `RepresentationProps` — c'est `TreemapRepresentation`
 * (contract-native) qui l'enveloppe. Modèle EXACT de `PartitionChart` / `RadialTreeChart`.
 *
 * ⛔ **Ce n'est PAS une prop `layout: 'icicle' | 'treemap'` de `PartitionChart`** : le projet a
 * écarté ce patron **nommément** (cf. l'en-tête de `PartitionChart`, audit §F anti dead-export), et
 * l'icicle porte une renormalisation `yMin`/`ySpan` qui n'a aucun sens ici. Deux composants,
 * **zéro règle dupliquée** — tout ce qui DÉCIDE (couleur, contour, orientation, LOD, troncature)
 * vit dans les modules purs partagés, aucun seuil n'est réinscrit ici.
 *
 * **Ce qui diffère de l'Empilement, et c'est tout :**
 *  1. **ordre de peinture = DFS pré-ordre** ⇒ les parents sont peints AVANT leurs enfants, qui les
 *     recouvrent. C'est le z-order d'un treemap, et il rend le hit-test correct **gratuitement** :
 *     l'élément le plus interne sous le pointeur gagne (un clic dans un carreau de famille filtre
 *     la famille, un clic dans le bandeau filtre le parent).
 *  2. **boîte du label** — pour un PARENT, le **bandeau de tête** (`node.headerH`) ancré en haut, seule
 *     bande que ses enfants ne recouvrent pas ; pour une FEUILLE, le carreau entier, label centré.
 *  3. **`verticalAllowed = false` sur les bandeaux** : une bande est toujours plus large que haute,
 *     la branche 1 de `fitOrientedLabel` le trancherait de toute façon — le passer explicitement
 *     documente l'intention et évite un vertical accidentel si le bandeau devenait épais.
 *
 * a11y : `aria-hidden="true"` (§P8, INV-C) — le backbone `role="tree"` (table, montée
 * inconditionnellement par le host) porte toute l'a11y ; la Mosaïque est une FAÇADE visuelle. C'est
 * ce qui rend acceptable qu'un label soit masqué faute de place : le nom reste lisible au tooltip
 * et dans le Tableau.
 */

// ⭐ **Story 26-5 (AC11-D4) — la copie assumée de 26-9 est CLOSE.** `TREEMAP_PAD` et
// `DIMMED_OPACITY` étaient dupliqués depuis `PartitionChart` (constantes privées + AC-9i interdisant
// de faire apparaître l'Empilement dans le diff), en désignant nommément 26-5 comme la story qui
// aurait le droit d'extraire. C'est fait : `SEGMENT_PAD` et `DIMMED_OPACITY` vivent dans
// `@/lib/especes/segmentPaint`, importés ci-dessus, et un test compare les valeurs EFFECTIVEMENT
// peintes par les 4 SVG maison — pas seulement leur existence.

export interface TreemapChartProps {
  nodes: TreemapRect[]
  width: number
  height: number
  /** ⛔ **Pas de prop `headerPx` ici** (retirée en revue de code, §F anti dead-param) : la hauteur
   *  du bandeau est PLAFONNÉE par carreau (`headerHeightFor`), donc elle n'est plus une constante
   *  que le rendu pourrait ré-appliquer — elle voyage sur chaque `TreemapRect.headerH`, calculée
   *  par le layout qui l'a réellement consommée. Un seul producteur, aucun recalcul. */
  /** Sélection cross-filter courante (IN) — le carreau actif est mis en évidence, les autres estompés. */
  activeSelection: SupraCoord | null
  /** Clic sur un carreau → filtre TOGGLE (résolu ici avec `activeSelection`). Bucket « Inconnu »
   *  non cliquable (miroir table). `null` = clear. */
  onFilterNode: (coord: SupraCoord | null) => void
  /** Survol → le wrapper émet le contract `onHover` + positionne le tooltip overlay. */
  onHoverNode?: (node: TreemapRect | null, clientX: number, clientY: number) => void
  /** Gate d'animation (transitions d'opacité) — `usePrefersReducedMotion()`. */
  reducedMotion: boolean
  /** Rampe de couleurs (admin) passée à `colorForNode` (palette catégorielle par classe). */
  ramp: string[]
  /** Story `backlog-arbre-couleurs-3` : réglages de couleur de l'arbre (`useReglagesArbre`), 4ᵉ argument de
   *  `colorForNode`. Absent : le défaut, une couleur par grand groupe. */
  reglages?: ReglagesArbre
}

export default function TreemapChart({
  nodes,
  width,
  height,
  activeSelection,
  onFilterNode,
  onHoverNode,
  reducedMotion,
  ramp,
  reglages = REGLAGES_ARBRE_DEFAUT,
}: TreemapChartProps) {
  // Zoom courant (quantifié) du `PanZoomViewport` parent — 1 hors viewport (défaut du contexte).
  // Sous transform CSS uniforme, carreau ET police grandissent ensemble → le nombre de caractères
  // qui tiennent serait INVARIANT. On contre-scale donc la police (taille ÉCRAN constante) et on
  // élargit le budget de troncature × scale, pour que le zoom RÉVÈLE le texte tronqué.
  const scale = useContext(PanZoomScaleContext)
  // ⭐ Story 26-13 — **`z` n'a plus AUCUN consommateur de rendu ici** : la révélation par rang a été
  // retirée. Il n'est lu que par la sonde de comptage (morte en production). Le contexte, lui,
  // garde son consommateur réel — le badge « ×N » de `RepresentationZoomCluster`.
  const z = useContext(PanZoomZoomContext)

  /**
   * ⭐⭐ Story 26-13 — **la décision d'étiquetage se prend en UN pré-passage, pas dans le `.map`.**
   *
   * Deux raisons, et la seconde n'est pas un détail :
   *  1. `appliquerParente` (AC-7) a besoin du verdict géométrique de TOUS les nœuds avant de rendre
   *     le premier — un enfant ne peut pas savoir, au moment où on le peint, si son parent a écrit ;
   *  2. le fit ne dépend plus que de `(nodes, scale)` depuis que le gate de rang est parti : il est
   *     donc mémoïsable, là où il était recalculé à chaque changement de palier. Le pré-passage
   *     n'ajoute pas de travail, il en RETIRE.
   *
   * ⛔ **`verticalAllowed: true` littéral — piège n°1 de la story (D3).** `verticalAllowedAtDepth`
   * rendait `false` sur `depth === null` (« inverse assumé » de 26-4) : retirer le LOD faisait
   * disparaître `depth`, donc un retrait naïf aurait supprimé TOUS les labels verticaux, sans
   * erreur, sans test rouge, sans type qui proteste. Poser `true` n'ouvre pour autant aucune vanne —
   * la branche 3 de `fitOrientedLabel` exige déjà `h ≥ VERTICAL_RATIO × w` ET un fit vertical
   * visible (plancher de 8 caractères réels). ⚠️ Le `bandeau ? false :` RESTE : un bandeau de 18 px
   * n'écrit jamais couché.
   */
  const labels = useMemo(() => {
    const boites = nodes.map((node) => {
      const w = Math.max(node.w - SEGMENT_PAD, 0)
      const h = Math.max(node.h - SEGMENT_PAD, 0)
      return { w, h: node.isLeaf ? h : Math.min(node.headerH, h) }
    })
    const orientations = nodes.map((node, i) =>
      fitOrientedLabel(
        boites[i],
        // AC1/AC2 — source unique du libellé ; le bucket dit quel RANG manque.
        libelleNoeudTaxo(node.name, node.coord.rang, node.isUnknown),
        scale,
        { verticalAllowed: node.isLeaf },
      ),
    )
    // Story `backlog-arbre-couleurs-2` (D2-5) : le rang sur la MÊME ligne que le nom, à sa droite.
    // Le bandeau fait 18 px : une seconde ligne imposerait une autre mise en page. Écart assumé au
    // « sous le libellé » des deux autres surfaces, justifié par la hauteur.
    const rangs = nodes.map((node, i): RangDecide | null => {
      const texte = rangAEcrire(node)
      const o = orientations[i]
      if (!texte || o.orientation === 'none') return null
      const longueur = o.orientation === 'vertical' ? boites[i].h : boites[i].w
      const fit = fitRangEnLigne(longueur * scale, o.fit, texte)
      return fit && { ...fit, texte }
    })
    return {
      orientations,
      rangs,
      ecrits: appliquerParente(
        nodes.map((n) => n.depth),
        orientations.map((o) => o.orientation !== 'none'),
      ),
    }
  }, [nodes, scale])

  // Couleurs pré-calculées (une par nœud) — indépendantes de `activeSelection`/hover. Sans ce memo,
  // chaque `mousemove` (qui re-render le SVG via l'état tooltip du wrapper) rappellerait
  // `colorForNode` pour CHAQUE carreau, par pixel de déplacement souris.
  // ⛔ Ne PAS ajouter de cache de couleur « au cas où » : depuis 26-1 le coût de `colorForNode` est
  // borné et constant, et ce n'est PLUS lui qui tient le budget de rendu.
  const fills = useMemo(() => nodes.map((n) => colorForNode(n, ramp, 'fill', reglages)), [nodes, ramp, reglages])
  // Contours de repos (26-2) : le ton plus foncé du remplissage LUI-MÊME, jamais du blanc. Dérivés
  // de `fills` — donc de la couleur EFFECTIVEMENT peinte.
  const strokes = useMemo(() => fills.map((c) => darkenHex(c, SEGMENT_STROKE_DARKEN)), [fills])

  const hasSelection = !!activeSelection

  /**
   * ⭐ Story `backlog-arbre-couleurs-1` (D1-1, D1-2, D1-4), **la couleur PEINTE de chaque carreau,
   * opaque, calculée dans l'ordre du dessin.** La Mosaïque empile ses tuiles (parents d'abord) : un
   * carreau estompé était composé par le navigateur sur son parent déjà composé, quatre ou cinq
   * couches sous une famille de reptiles, alors que le libellé jugeait son contraste sur UNE couche
   * posée sur la page (mesuré sur herpéto le 2026-10-26 : Lacertidés supposé 5,70:1, réel 1,49:1).
   * Chaque carreau est donc peint sur `peintes[parent]` : le rendu est celui d'avant au pixel près,
   * mais il est opaque, donc mesurable, et le libellé lit cette couleur-là.
   *
   * Le survol ne change pas la peinture : ce memo ne dépend que des nœuds et de la sélection.
   */
  const parents = useMemo(() => indexParentsDessines(nodes), [nodes])
  const peinture = useMemo(() => {
    const peintes: string[] = new Array(nodes.length)
    const traits: string[] = new Array(nodes.length)
    nodes.forEach((node, i) => {
      const eteint = etatNoeud(node) === 'eteint'
      const opacite = eteint
        ? ETEINT_OPACITY
        : activeSelection && !isActive(node, activeSelection)
          ? DIMMED_OPACITY
          : 1
      const fondSous = parents[i] >= 0 ? (peintes[parents[i]] ?? PAGE_BACKGROUND) : PAGE_BACKGROUND
      peintes[i] = couleurPeinte(eteint ? ETEINT_COULEUR : fills[i], opacite, fondSous)
      // Le trait garde la teinte du TAXON, même éteint, pré-mélangée sur la même surface.
      traits[i] = couleurPeinte(strokes[i], opacite, fondSous)
    })
    return { peintes, traits }
  }, [nodes, fills, strokes, parents, activeSelection])

  // Story 26-13 (S0) — sonde de comptage, morte en production. Rempli PENDANT le `.map` ci-dessous,
  // publié après commit ; n'écrit rien dans le DOM. Voir `labelStatsProbe.ts`.
  const stats = createLabelStatsAccu()
  useLabelStatsProbe('treemap', z, scale, stats)

  if (!nodes.length || width <= 0 || height <= 0) {
    return <svg width={Math.max(width, 0)} height={Math.max(height, 0)} aria-hidden="true" focusable="false" />
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block' }}
    >
      {nodes.map((node, i) => {
        const x = node.x + SEGMENT_PAD / 2
        const y = node.y + SEGMENT_PAD / 2
        const w = Math.max(node.w - SEGMENT_PAD, 0)
        const h = Math.max(node.h - SEGMENT_PAD, 0)
        // Story `backlog-filtres-especes-10` (AC1, mode griser) : gris neutre, atténué, désactivé.
        const eteint = etatNoeud(node) === 'eteint'
        const active = isActive(node, activeSelection)
        const peinte = peinture.peintes[i]
        const clickable = !node.isUnknown && !eteint
        // ⛔ **Aucun drill sur la Mosaïque** (hors périmètre, §6 backlog) : pas de `onDrillNode`,
        // donc pas de curseur qui le promettrait. `cursorForNode(clickable, false)` — le second
        // argument est le CÂBLAGE, et il n'existe pas ici.
        const drillable = false

        // ⭐ **La boîte du label n'est pas le carreau pour un parent.** Ses enfants recouvrent tout
        // sauf le bandeau de tête réservé par `paddingTop` au layout : écrire ailleurs mettrait le
        // nom SOUS ses enfants. Pour une feuille, rien ne la recouvre ⇒ le carreau entier.
        const bandeau = !node.isLeaf
        // ⚠️ **`node.headerH`, pas `headerPx`** (correctif de revue) : depuis le plafonnement du
        // bandeau à la moitié de la hauteur du carreau (`headerHeightFor`), la bande réservée par
        // le layout DÉPEND du carreau. La relire ici plutôt que la recalculer est ce qui garantit
        // que le label ne sort jamais de la bande que ses enfants ne recouvrent pas.
        const boxH = bandeau ? Math.min(node.headerH, h) : h
        const boxY = y // le bandeau est ancré EN HAUT du carreau, la feuille occupe tout
        // Décidé dans le pré-passage `labels` (voir son bloc de doc) — le `.map` ne fait que peindre.
        const oriented = labels.orientations[i]
        const fit = oriented.fit
        const cx = x + w / 2
        const cy = boxY + boxH / 2
        // Fondu du contour (26-2) : plus le carreau est petit À L'ÉCRAN, plus son trait s'efface.
        // `× scale` : un carreau sans trait au fit le RETROUVE quand le zoom l'élargit.
        const fade = active ? 1 : strokeFadeForSize(Math.min(w, h) * scale)

        // Story 26-13 (S0) — `w * scale` = axe d'écriture HORIZONTAL offert (px écran) : c'est la
        // grandeur candidate au régulateur de repli (deferred-work), pas l'aire — `900×4` et `60×60`
        // ont la même aire et une seule écrit.
        const labelRendu = labels.ecrits[i]
        noteLabel(stats, node.depth, node.isLeaf, w * scale, labelRendu)

        return (
          <g
            key={`${node.level}:${node.name}:${node.x.toFixed(3)}:${node.y.toFixed(3)}`}
            data-node-key={`${node.coord.rang}:${node.name}`}
            {...attributsNoeud(node)}
            data-active={active ? 'true' : undefined}
            onClick={clickable ? () => onFilterNode(active ? null : node.coord) : undefined}
            onMouseEnter={(e) => onHoverNode?.(node, e.clientX, e.clientY)}
            onMouseMove={(e) => onHoverNode?.(node, e.clientX, e.clientY)}
            onMouseLeave={(e) => onHoverNode?.(null, e.clientX, e.clientY)}
            style={{ cursor: cursorForNode(clickable, drillable) }}
          >
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx={2}
              // ⭐ Story `backlog-arbre-couleurs-1` (D1-1), couleur OPAQUE, pré-mélangée sur le
              // parent peint (`peinture`) : aucune opacité de remplissage, le navigateur n'empile plus rien.
              fill={peinte}
              // `fade === 0` → pas de trait DU TOUT (et non un trait transparent) : sur ~913 nœuds,
              // ne pas payer le rendu d'un contour invisible.
              stroke={active ? 'var(--color-primary, #2d5016)' : fade > 0 ? peinture.traits[i] : 'none'}
              // ⚠️ **Poids du trait en espace ÉCRAN, comme son fondu — pas en espace SVG.** Ce
              // `<svg>` vit sous le `transform: scale()` du viewport : posé brut,
              // `SEGMENT_STROKE_WIDTH` grossirait AVEC le dessin pendant que le fondu, lui, verrait
              // un carreau « large » et remonterait à 1. Même discipline que `fontScreen / scale`.
              // Exprimé en unités utilisateur, jamais par `vector-effect` (faux dans les trois
              // moteurs, cf. `PartitionChart`).
              strokeWidth={active ? 2.5 : largeurTraitEcran(SEGMENT_STROKE_WIDTH, scale)}
              // D1-4 : le trait est déjà pré-mélangé, son opacité ne porte plus que le fondu d'écran.
              strokeOpacity={active ? 1 : fade}
              style={{
                // ⛔ **Pas de `stroke-width` dans cette transition** (revue de la story
                // `backlog-halo-labels-zoom-trois-moteurs`) : la largeur de repos dépend désormais du
                // `scale` (`largeurTraitEcran`), donc une transition de 150 ms repartirait sur chaque
                // segment à CHAQUE palier de zoom, en retard sur le transform (120 ms, et aucun sous
                // pincement) : le trait « pulserait » à l'écran.
                // D1-7 : la peinture étant opaque, c'est la COULEUR qui transite.
                transition: reducedMotion
                  ? 'none'
                  : 'fill 150ms ease, stroke 150ms ease, stroke-opacity 150ms ease',
              }}
            />
            {/* ⭐ Story 26-13 — **la condition de rendu est désormais la SEULE garde géométrique**
                (`orientation !== 'none'`), plus la cohérence de parenté. Aucun rang n'entre ici :
                un nom s'écrit si et seulement s'il tient dans sa case. ⚠️ La parenté se lit sur
                `node.depth` (profondeur DANS LA VUE), jamais sur `node.level` (rang ABSOLU) — les
                deux coïncident ici (la Mosaïque n'a pas de drill), mais écrire `level` figerait la
                règle du mauvais côté le jour où un drill arriverait. */}
            {labelRendu && (
              <text
                x={cx}
                y={cy}
                // ⚠️ `rotate(-90, cx, cy)`, et surtout PAS `writing-mode` (26-4/D8) : `writing-mode`
                // empile les glyphes DEBOUT et casse `textAnchor`/`dominantBaseline`. Un seul sens,
                // jamais `+90` — deux sens de couchage sur une même rangée sont ce qu'ADR-26-14
                // refuse.
                transform={oriented.orientation === 'vertical' ? `rotate(-90, ${cx}, ${cy})` : undefined}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={fit.fontScreen / scale}
                fontWeight={node.level <= 2 ? 600 : 400}
                // ⭐ Story `backlog-arbre-couleurs-1` (D1-3), le libellé lit la couleur PEINTE
                // (la pile réelle), et l'estompage est un pré-mélange plafonné par le seuil de
                // lisibilité, plus une opacité de texte. Motif : en-tête de `couleurLibelle`.
                fill={couleurLibelle(peinte, hasSelection && !active)}
                pointerEvents="none"
                style={{ userSelect: 'none' }}
              >
                <LibelleEtRang texte={fit.text} rang={labels.rangs[i]} x={cx} y={cy} scale={scale} />
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
