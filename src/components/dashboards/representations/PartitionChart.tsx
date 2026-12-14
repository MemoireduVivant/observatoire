// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useContext, useMemo } from 'react'
import type { PartitionNode } from '@/lib/especes/partitionLayout'
import type { SupraCoord } from './types'
import { colorForNode, isActive, isDrillableNode } from '@/lib/especes/partitionLayout'
import { REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from '@/lib/especes/reglagesArbre'
import { appliquerParente, fitOrientedLabel } from '@/lib/especes/labelFit'
import { fitRangDessous, rangAEcrire } from '@/lib/especes/rangVisible'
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
 * Epic 23 (story 23-5) — couche de RENDU SVG privée de l'icicle (rectangles empilés). **NON
 * enregistrée** dans le registre : elle reçoit des props internes (`PartitionNode[]` + géométrie),
 * PAS `RepresentationProps` — c'est `IcicleRepresentation` (contract-native) qui l'enveloppe et
 * traduit store ↔ contrat. Séparation P2 : le layout pur (`partitionLayout.ts`) ne connaît ni SVG
 * ni pixel ; CE composant projette les `[0,1]²` en pixels ; le sunburst (23-suivant) écrira sa
 * propre projection POLAIRE sur le MÊME layout.
 *
 * ⚠️ **Choix de scope documenté (audit §F anti dead-export)** : PAS de prop `layout: 'icicle' |
 * 'sunburst'` avec un seul bras vivant. Ce composant EST le rendu rectangulaire ; la projection
 * polaire sera un composant/branche SÉPARÉ ajouté par le sunburst, pas une branche morte ici.
 *
 * ⚠️ **Drill (double-clic) LIVRÉ** depuis `backlog-especes-repr-polish` (Commit 5), ce
 * commentaire a dit « DIFFÉRÉ … rejoindra en fast-follow » bien après la livraison, et c'est une des
 * raisons pour lesquelles le geste est resté introuvable (story 26-7, D8). Le simple clic FILTRE
 * (toggle, parité stricte table, INSTANTANÉ — **pas de debounce** click/dblclick, qui retarderait le
 * filtre : décision documentée, `deferred-work.md` l.2238, à ne pas rouvrir). Le double-clic, sur
 * les seuls nœuds `isDrillableNode`, SÉLECTIONNE ET EXPLORE : il pose le filtre et la racine de
 * zoom de la page (story `backlog-especes-vue-derivee-du-filtre-1`, 2026-09-29). Depuis 26-7 il le
 * DIT (curseur distinct + ligne de geste au tooltip, portée par le wrapper).
 *
 * ⛔ **Les deux toggles du double clic ne « s'annulent » plus** (ancienne décision de
 * `deferred-work.md` l.2298, retournée par la même story) : le second `click` (`detail === 2`) est
 * ignoré, donc la séquence réelle `click`, `click`, `dblclick` écrit une seule pose du filtre.
 *
 * a11y : `aria-hidden="true"` (§P8) — le backbone `role="tree"` (table, monté inconditionnellement
 * par le host) porte toute l'a11y ; l'icicle est une FAÇADE visuelle. Aucun focusable dedans.
 */

// ⭐ **Story 26-5 (AC11-D4) — `PARTITION_PAD` et `DIMMED_OPACITY` ne vivent PLUS ici.** Ils sont
// devenus `SEGMENT_PAD` et `DIMMED_OPACITY` dans `@/lib/especes/segmentPaint`, importés ci-dessus.
// Motif : ces deux valeurs existaient en 3 à 4 copies (Empilement, Rayonnement, Mosaïque, Couronne),
// dont une DIVERGENTE (`0.4` sur la Couronne) — la même page estompait à deux intensités selon la
// représentation, sans qu'aucun test ne rougisse. ⛔ Ne pas les réinscrire en littéral.

export interface PartitionChartProps {
  nodes: PartitionNode[]
  width: number
  height: number
  /** Sélection cross-filter courante (IN) — le nœud actif est mis en évidence, les autres estompés. */
  activeSelection: SupraCoord | null
  /** Clic simple sur un rectangle → filtre TOGGLE (résolu ici avec `activeSelection`). Bucket
   *  « Inconnu » non cliquable (miroir table). `null` = clear. */
  onFilterNode: (coord: SupraCoord | null) => void
  /** Survol d'un rectangle → le wrapper émet le contract `onHover` + positionne le tooltip overlay. */
  onHoverNode?: (node: PartitionNode | null, clientX: number, clientY: number) => void
  /** Double-clic sur un rectangle FORABLE (`isDrillableNode` — seul point de vérité du seuil, 26-7)
   *  → le wrapper POSE le filtre ET la racine de zoom (story `backlog-especes-vue-derivee-du-filtre-1`).
   *  Le simple-clic reste le FILTRE toggle (parité table). `undefined` = pas de drill ⇒ le curseur
   *  ne le promet pas non plus. */
  onDrillNode?: (node: PartitionNode) => void
  /** Gate d'animation (transitions d'opacité) — `usePrefersReducedMotion()`. */
  reducedMotion: boolean
  /** Rampe de couleurs (admin) passée à `colorForNode` (palette catégorielle par classe). */
  ramp: string[]
  /** Story `backlog-arbre-couleurs-3` : réglages de couleur de l'arbre (`useReglagesArbre`), 4ᵉ argument de
   *  `colorForNode`. Absent : le défaut, une couleur par grand groupe. */
  reglages?: ReglagesArbre
}


export default function PartitionChart({
  nodes,
  width,
  height,
  activeSelection,
  onFilterNode,
  onHoverNode,
  onDrillNode,
  reducedMotion,
  ramp,
  reglages = REGLAGES_ARBRE_DEFAUT,
}: PartitionChartProps) {
  // Zoom courant (quantifié) du `PanZoomViewport` parent — 1 hors viewport (défaut du contexte).
  // Rend les LABELS scale-aware (story repr-polish, fix zoom) : sous transform CSS uniforme, arc ET
  // police grandissent ensemble → le nombre de caractères qui tiennent est INVARIANT. On contre-scale
  // donc la police (taille ÉCRAN constante) et on élargit le budget de troncature × scale, pour que le
  // zoom RÉVÈLE le texte tronqué (« S… » → « Stylommatophores » quand la place est là).
  const scale = useContext(PanZoomScaleContext)
  // ⭐ Story 26-13 — **`z` n'a plus aucun consommateur de rendu ici** : la révélation par rang a été
  // retirée (le fit-to-segment suffit, et il révèle le CONTENU au zoom : « S… » →
  // « Stylommatophores »). Il n'est plus lu que par la sonde de comptage, morte en production.
  const z = useContext(PanZoomZoomContext)
  // La racine « Vivant » (level 0) étant OMISE du layout, la bande du haut (y ∈ [0, yMin]) est
  // vide : on rescale `y` pour que les règnes démarrent en haut et que les familles touchent le bas.
  const yMin = useMemo(() => (nodes.length ? Math.min(...nodes.map((n) => n.y0)) : 0), [nodes])
  const ySpan = 1 - yMin || 1

  /**
   * ⭐⭐ Story 26-13 — **pré-passage de décision, miroir strict de la Mosaïque.** Le `.map` de rendu
   * ne fait plus que peindre ce qui a été tranché ici. Deux raisons : `appliquerParente` (AC-7) a
   * besoin du verdict de tous les nœuds avant de rendre le premier, et le fit ne dépend plus que de
   * la géométrie et du `scale` depuis que le gate de rang est parti — il redevient mémoïsable.
   *
   * ⛔ **`verticalAllowed: true` littéral — piège n°1 (D3).** `verticalAllowedAtDepth(null)` valait
   * `false` : retirer le LOD aurait supprimé TOUS les labels couchés de l'Empilement, en silence.
   * `true` n'ouvre aucune vanne — la branche 3 de `fitOrientedLabel` exige toujours
   * `h ≥ VERTICAL_RATIO × w` et un fit vertical honorant son plancher de 8 caractères réels.
   */
  const labels = useMemo(() => {
    const px = (x: number) => x * width
    const py = (y: number) => ((y - yMin) / ySpan) * height
    const boites = nodes.map((node) => ({
      w: Math.max(px(node.x1) - px(node.x0) - SEGMENT_PAD, 0),
      h: Math.max(py(node.y1) - py(node.y0) - SEGMENT_PAD, 0),
    }))
    const orientations = nodes.map((node, i) =>
      fitOrientedLabel(
        boites[i],
        // AC1/AC2 — source unique du libellé ; le bucket dit quel RANG manque.
        libelleNoeudTaxo(node.name, node.coord.rang, node.isUnknown),
        scale,
        { verticalAllowed: true },
      ),
    )
    // Story `backlog-arbre-couleurs-2` (D2-4) : le rang sous le libellé, dans une fratrie mixte et
    // seulement si la case a la place. Couché, l'axe d'écriture est la hauteur : longueur et
    // épaisseur s'échangent.
    const rangs = nodes.map((node, i): RangDecide | null => {
      const texte = rangAEcrire(node)
      const o = orientations[i]
      if (!texte || o.orientation === 'none') return null
      const { w, h } = boites[i]
      const [longueur, epaisseur] = o.orientation === 'vertical' ? [h, w] : [w, h]
      const fit = fitRangDessous({ longueur: longueur * scale, epaisseur: epaisseur * scale }, o.fit.fontScreen, texte)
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
  }, [nodes, scale, width, height, yMin, ySpan])

  // Couleurs pré-calculées (une par nœud) — indépendantes de `activeSelection`/hover. Sans ce memo,
  // chaque `mousemove` (qui re-render le SVG via l'état tooltip du wrapper) rappellerait
  // `colorForNode` pour CHAQUE rectangle, par pixel de déplacement souris → jank sur un arbre riche.
  // Ici on ne recalcule qu'au changement de données ou de rampe. Le contraste de texte dérive du
  // fill mémoïsé (seuls les labels rendus).
  // ⚠️ Depuis 26-1 (ADR-26-22), `colorForNode` ne dépend plus du `classeIndex` pour son coût :
  // l'échantillonnage de la rampe (`sampleRamp(frac(i·φ))`) remplace l'allocation d'un tableau de
  // `classeIndex+2` couleurs par un `deriveAnchor` en O(|ramp|) + un clamp de gamut à 24 itérations
  // — borné et constant, là où l'ancien coût croissait avec l'arbre. Le memo reste utile, mais ce
  // n'est PLUS la couleur qui tient le budget de rendu. Ne pas ajouter de cache à ce prétexte.
  const fills = useMemo(() => nodes.map((n) => colorForNode(n, ramp, 'fill', reglages)), [nodes, ramp, reglages])
  // Contours de repos (story 26-2) : le ton plus foncé du remplissage LUI-MÊME, jamais du blanc.
  // Dérivés de `fills` — donc de la couleur EFFECTIVEMENT peinte : tout futur traitement du fill
  // (dégradé de profondeur de 26-1, thème tenant) se propage au contour sans code supplémentaire.
  // Mémoïsé sur les mêmes dépendances : `darkenHex` par nœud DANS le `.map` coûterait une
  // allocation par nœud et par pixel de survol (le `mousemove` du wrapper re-render ce SVG).
  const strokes = useMemo(() => fills.map((c) => darkenHex(c, SEGMENT_STROKE_DARKEN)), [fills])

  // Story 26-13 (S0) — sonde de comptage, morte en production. Voir `labelStatsProbe.ts`.
  const stats = createLabelStatsAccu()
  useLabelStatsProbe('icicle', z, scale, stats)

  const hasSelection = !!activeSelection

  if (!nodes.length || width <= 0 || height <= 0) {
    return <svg width={Math.max(width, 0)} height={Math.max(height, 0)} aria-hidden="true" focusable="false" />
  }

  const projX = (x: number) => x * width
  const projY = (y: number) => ((y - yMin) / ySpan) * height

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
        const x = projX(node.x0) + SEGMENT_PAD / 2
        const y = projY(node.y0) + SEGMENT_PAD / 2
        const w = Math.max(projX(node.x1) - projX(node.x0) - SEGMENT_PAD, 0)
        const h = Math.max(projY(node.y1) - projY(node.y0) - SEGMENT_PAD, 0)
        // Story `backlog-filtres-especes-10` (AC1, mode griser) : gris neutre, atténué, désactivé.
        const eteint = etatNoeud(node) === 'eteint'
        const active = isActive(node, activeSelection)
        const opacity = eteint ? ETEINT_OPACITY : hasSelection && !active ? DIMMED_OPACITY : 1
        // ⭐ Story `backlog-arbre-couleurs-1` (D1-1, D1-4), couleurs OPAQUES, pré-mélangées sur le
        // fond de page (une seule couche ici, les segments sont côte à côte) : aucune opacité de
        // remplissage, et le libellé lit ce qui est réellement peint.
        const peinte = couleurPeinte(eteint ? ETEINT_COULEUR : fills[i], opacity, PAGE_BACKGROUND)
        const trait = couleurPeinte(strokes[i], opacity, PAGE_BACKGROUND)
        const clickable = !node.isUnknown && !eteint
        // Re-root autorisé sur un nœud cliquable NON-feuille (familles = feuilles → no-op). Le
        // prédicat est PARTAGÉ (`partitionLayout.ts`, 26-7/D2) — même règle ici, dans le sunburst et
        // dans les deux wrappers qui décident de la ligne de geste du tooltip. Le `!!onDrillNode`
        // reste LOCAL : c'est un fait de câblage, pas une propriété du nœud.
        const drillable = !eteint && isDrillableNode(node) && !!onDrillNode
        // Label UNIQUE, centré, dimensionné pour ÉCRIRE LE MOT ENTIER en remplissant le rectangle
        // (fin des « grandes marges » + fin de la sur-troncature au zoom).
        //
        // ⚠️ **Story 26-4 — l'ORIENTATION n'est plus décidée ici : elle est dictée par la case, dans
        // la primitive pure.** Le composant ne connaît ni le ratio, ni les deux planchers (3
        // horizontal / 8 vertical), ni la réserve `LABEL_PAD` et l'axe auquel elle s'applique — un
        // `if (fit.text.length …)` posé ici serait le signe que la règle a atterri au mauvais
        // endroit (leçon 26-3 T2). Il ne reste qu'à peindre ce que la primitive a tranché.
        const oriented = labels.orientations[i]
        const fit = oriented.fit
        // Fondu du contour (26-2) : plus la lamelle est fine À L'ÉCRAN, plus son trait s'efface —
        // sinon la dernière rangée lit comme un code-barres. `× scale` (même usage que `fitOrientedLabel`
        // ci-dessus) : une lamelle sans trait à l'échelle 1 le RETROUVE quand le zoom l'élargit.
        // Ne s'applique pas à l'actif : une sélection reste visible même sur une lamelle fine.
        const fade = active ? 1 : strokeFadeForSize(Math.min(w, h) * scale)

        // Story 26-13 (S0) — `w * scale` = axe d'écriture HORIZONTAL offert (px écran). Feuille ⇔
        // famille (level 5) : `buildTaxoTree` arrête la hiérarchie là.
        const labelRendu = labels.ecrits[i]
        noteLabel(stats, node.depth, node.level >= 5, w * scale, labelRendu)

        return (
          <g
            key={`${node.level}:${node.name}:${node.x0.toFixed(4)}`}
            data-node-key={`${node.coord.rang}:${node.name}`}
            {...attributsNoeud(node)}
            data-active={active ? 'true' : undefined}
            // Story `backlog-especes-vue-derivee-du-filtre-1` (AC2) : le SECOND `click` d'un
            // double clic (`detail === 2`) n'est plus un toggle : il retirait le filtre que le
            // premier venait de poser, et le double clic laissait une vue zoomée sans filtre.
            // `detail` 0 (clavier, `fireEvent`) et 1 passent : le simple clic reste instantané.
            onClick={
              clickable
                ? (e) => {
                    if (e.detail > 1) return
                    onFilterNode(active ? null : node.coord)
                  }
                : undefined
            }
            onDoubleClick={drillable ? () => onDrillNode!(node) : undefined}
            onMouseEnter={(e) => onHoverNode?.(node, e.clientX, e.clientY)}
            onMouseMove={(e) => onHoverNode?.(node, e.clientX, e.clientY)}
            onMouseLeave={(e) => onHoverNode?.(null, e.clientX, e.clientY)}
            // Story 26-7 (AC-7a) — le curseur DISTINGUE le forable du non-forable. Avant, un règne
            // et une famille portaient le même `pointer` : le drill n'avait aucun affordage, et le
            // porteur — auteur du code — ne l'a pas trouvé deux fois dans la même séance.
            // ⚠️ Ne PAS toucher au curseur du `PanZoomViewport` (`grab`/`grabbing`) : c'est
            // l'affordance du PAN, et l'élément le plus interne sous le pointeur gagne.
            style={{ cursor: cursorForNode(clickable, drillable) }}
          >
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx={2}
              fill={peinte}
              // `fade === 0` → pas de trait DU TOUT (et non un trait transparent) : sur ~913 nœuds,
              // ne pas payer le rendu d'un contour invisible.
              stroke={active ? 'var(--color-primary, #2d5016)' : fade > 0 ? trait : 'none'}
              // ⚠️ **Le poids du trait est en espace ÉCRAN, comme son fondu — pas en espace SVG.**
              // Ce `<svg>` vit sous le `transform: scale()` du `PanZoomViewport` : un trait posé en
              // unités SVG brutes grossirait AVEC le dessin (8 px écran à ×8) pendant que le fondu,
              // lui, verrait un segment « large » et remonterait à 1 — le zoom rétablirait à pleine
              // puissance le code-barres qu'ADR-26-08 veut dissoudre, et l'unification de largeur
              // promise aux 4 reprs ne serait vraie qu'à `scale === 1`. Même discipline que
              // `fontSize={fit.fontScreen / scale}` ci-dessous. Posé sur le SEUL contour de repos :
              // la bordure de sélection (2.5) est hors périmètre (D6 de 26-2) et reste scalée.
              // ⛔ **`largeurTraitEcran`, JAMAIS `vector-effect: non-scaling-stroke`** : l'attribut
              // est faux dans les trois moteurs sous le `scale()` CSS d'un ancêtre HTML : Firefox
              // l'ignore, WebKit et Chromium le figent après un changement d'échelle (story
              // `backlog-halo-labels-zoom-trois-moteurs`, spike P1, mesuré en pixels).
              strokeWidth={active ? 2.5 : largeurTraitEcran(SEGMENT_STROKE_WIDTH, scale)}
              // Le contour de repos s'estompe AVEC son fill : un trait foncé laissé à pleine
              // puissance sur des segments délavés rendrait le dessin estompé plus bruyant que le
              // dessin normal. Depuis `backlog-arbre-couleurs-1` (D1-4), il l'est par sa COULEUR
              // (`trait`, pré-mélangé à la même opacité que le segment) ; `strokeOpacity` ne porte
              // plus que le fondu d'écran.
              strokeOpacity={active ? 1 : fade}
              // D1-7 : remplissage et trait étant opaques, ce sont leurs COULEURS qui transitent,
              // ensemble, pour que le contour ne saute pas d'un frame pendant que le segment fond.
              style={{
                // ⛔ **Pas de `stroke-width` dans cette transition** (revue de la story
                // `backlog-halo-labels-zoom-trois-moteurs`) : la largeur de repos dépend désormais du
                // `scale` (`largeurTraitEcran`), donc une transition de 150 ms repartirait sur chaque
                // segment à CHAQUE palier de zoom, en retard sur le transform (120 ms, et aucun sous
                // pincement) : le trait « pulserait » à l'écran.
                transition: reducedMotion
                  ? 'none'
                  : 'fill 150ms ease, stroke 150ms ease, stroke-opacity 150ms ease',
              }}
            />
            {/* ⭐ Story 26-13 — **seule garde géométrique + cohérence de parenté.** Aucun rang
                n'entre ici. ⚠️ La parenté se lit sur `node.depth` (profondeur DANS LA VUE COURANTE),
                jamais sur `node.level` (rang ABSOLU) : les deux coïncident en vue complète, mais le
                DRILL re-root renormalise la surface — après un drill sur un ordre, les familles
                restent `level 5` alors qu'elles sont `depth 1`. Lire `level` casserait la chaîne de
                parenté sur l'écran d'après-drill, précisément sur le geste que l'epic met en avant. */}
            {labelRendu && (
              <text
                x={x + w / 2}
                y={y + h / 2}
                // ⚠️ **Story 26-4 (D8) — `rotate(-90, cx, cy)`, et surtout PAS `writing-mode`.**
                // `writing-mode: vertical-rl` empile les glyphes DEBOUT les uns sous les autres :
                // ce n'est pas un texte couché mais un troisième style d'écriture, non demandé, et
                // il casse `textAnchor`/`dominantBaseline`. La rotation, elle, couche le mot — base
                // à droite, tête à gauche — et c'est EXACTEMENT ce que Nivo fait déjà sur la
                // Mosaïque (`labelRotation = orientLabel && height > width ? -90 : 0`), donc les
                // deux reprs à pavage lisent dans le même sens sans s'être coordonnées.
                //
                // ⚠️ **Un seul sens, jamais `+90`** (AC-4c) : deux sens de couchage sur une même
                // rangée transformeraient l'Empilement en étagère de livres en désordre — c'est le
                // point non négociable d'ADR-26-14. `x`/`y` restent le CENTRE de la case (la
                // rotation pivote autour du même point), `textAnchor`/`dominantBaseline` inchangés.
                transform={
                  oriented.orientation === 'vertical'
                    ? `rotate(-90, ${x + w / 2}, ${y + h / 2})`
                    : undefined
                }
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={fit.fontScreen / scale}
                fontWeight={node.level <= 2 ? 600 : 400}
                // ⭐ **Story 26-5 (AC-A11Y-2), reprise par `backlog-arbre-couleurs-1` (D1-3), le
                // libellé lit la couleur PEINTE, jamais la teinte pleine.** L'ancien
                // `getContrastTextColor(fill)` servait du blanc là où il fallait du noir (684 / 1 302
                // combinaisons sous 3:1). L'estompage du texte est un pré-mélange plafonné par le
                // seuil de lisibilité, plus une opacité : motif en tête de `couleurLibelle`.
                fill={couleurLibelle(peinte, hasSelection && !active)}
                pointerEvents="none"
                style={{ userSelect: 'none' }}
              >
                <LibelleEtRang texte={fit.text} rang={labels.rangs[i]} x={x + w / 2} y={y + h / 2} scale={scale} />
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
