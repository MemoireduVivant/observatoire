// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useContext, useMemo } from 'react'
import type { PartitionNode } from '@/lib/especes/partitionLayout'
import type { SupraCoord } from './types'
import { colorForNode, isActive, isDrillableNode } from '@/lib/especes/partitionLayout'
import { REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from '@/lib/especes/reglagesArbre'
import { arcPath, labelTransform } from '@/lib/especes/arcPath'
import { appliquerParente, fitLabel } from '@/lib/especes/labelFit'
import { fitRangDessous, rangAEcrire } from '@/lib/especes/rangVisible'
import LibelleEtRang, { type RangDecide } from './LibelleEtRang'
import { darkenHex } from '@/utils/colors'
import { SEGMENT_STROKE_WIDTH, SEGMENT_STROKE_DARKEN, strokeFadeForSize } from '@/lib/especes/segmentStroke'
import { DIMMED_OPACITY, ETEINT_COULEUR, ETEINT_OPACITY, PAGE_BACKGROUND, couleurLibelle, couleurPeinte, largeurTraitEcran } from '@/lib/especes/segmentPaint'
import { attributsNoeud, etatNoeud } from '@/lib/especes/arbreFiltre'
import { translateTaxonLabel } from '@/utils/formatters'
import { libelleNoeudTaxo } from '@/lib/especes/libelleTaxon'
import { PanZoomScaleContext, PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'
import { cursorForNode } from './gestureAffordance'
import { createLabelStatsAccu, noteLabel, useLabelStatsProbe } from './labelStatsProbe'

/**
 * Epic 23 (story 23-6) — couche de RENDU SVG privée du SUNBURST (secteurs annulaires concentriques :
 * règne au centre → famille au bord). **NON enregistrée** dans le registre : elle reçoit des props
 * internes (`PartitionNode[]` + géométrie), PAS `RepresentationProps` — c'est `SunburstRepresentation`
 * (contract-native) qui l'enveloppe et traduit store ↔ contrat.
 *
 * ⚠️ **2ᵉ projection de la famille `d3.partition`, socle RÉUTILISÉ VERBATIM** : lit les mêmes
 * `PartitionNode[]` (`[0,1]²` projection-agnostiques) que `PartitionChart`, mais projette `x`
 * (balayage) en ANGLE (`x·2π`) et `y` (profondeur) en RAYON — la dualité icicle↔sunburst promise
 * §P2. La géométrie d'arc est déléguée au module PUR `arcPath` (`d3-shape` interdit). `SunburstChart`
 * est un composant SÉPARÉ de `PartitionChart` (décision 23-5, l.18-20) : aucune branche `icicle`
 * morte ici, `PartitionChart` non touché.
 *
 * ⚠️ **Shell d'interaction : COPIE HONNÊTE de `PartitionChart`** (data-attrs + handlers). L'extraction
 * d'un `PartitionNodeGroup` partagé aurait imposé de MODIFIER `PartitionChart` (intouchable AC12 :
 * `git diff --stat` ne doit PAS le lister) → écartée exprès. **Source de vérité de la sémantique
 * clic/hover = `PartitionChart` ; à unifier si un jour l'intouchable saute.** La parité SÉMANTIQUE
 * (contrat SVG paramétrique, `representationContract.test.tsx`) prime sur la DRY-ness.
 *
 * ⚠️ **Drill (double-clic re-root radial) LIVRÉ** depuis `backlog-especes-repr-polish` (Commit 5) —
 * ce commentaire a dit « DIFFÉRÉ » bien après la livraison (corrigé par 26-7, D8). Le simple clic
 * FILTRE (toggle, parité stricte table, INSTANTANÉ — **pas de debounce** click/dblclick : décision
 * documentée, `deferred-work.md` l.2238). Le double-clic, sur les seuls nœuds `isDrillableNode`,
 * SÉLECTIONNE ET EXPLORE (story `backlog-especes-vue-derivee-du-filtre-1`, 2026-09-29) ; le second
 * `click` d'un double clic est ignoré, les deux toggles ne s'annulent plus. Depuis 26-7 le geste
 * est annoncé (curseur distinct + ligne de geste au tooltip).
 *
 * a11y : `aria-hidden="true"` (§P8) — le backbone `role="tree"` (table) porte toute l'a11y ; le
 * sunburst est une FAÇADE visuelle. Aucun focusable dedans.
 */

const TAU = Math.PI * 2
/** Marge radiale scalaire (px) — dérogation P2 : pas de `*_MARGINS`×4 (ni axe ni légende). */
const RADIAL_PADDING = 4
// ⭐ **Story 26-5 (AC11-D4) — `DIMMED_OPACITY` ne vit plus ici** : source unique dans
// `@/lib/especes/segmentPaint` (importée ci-dessus), partagée par les 4 SVG maison. Le Rayonnement
// n'a pas de `SEGMENT_PAD` : ses arcs sont séparés par `RADIAL_PADDING` (une marge RADIALE, pas une
// gouttière entre carreaux) — deux questions différentes, deux constantes différentes.

export interface SunburstChartProps {
  nodes: PartitionNode[]
  width: number
  height: number
  /** Sélection cross-filter courante (IN) — le secteur actif est mis en évidence, les autres estompés. */
  activeSelection: SupraCoord | null
  /** Clic simple sur un secteur → filtre TOGGLE. Bucket « Inconnu » non cliquable. `null` = clear.
   *  Story `backlog-arbre-couleurs-4` (D4-5) : `undefined` = aucun clic (aperçus de l'admin), et
   *  sans `onHoverNode` aucun écouteur de survol n'est posé non plus. */
  onFilterNode?: (coord: SupraCoord | null) => void
  /** Survol → le wrapper émet le contract `onHover` + positionne le tooltip overlay. */
  onHoverNode?: (node: PartitionNode | null, clientX: number, clientY: number) => void
  /** Double-clic sur un secteur FORABLE (`isDrillableNode` — seul point de vérité du seuil, 26-7)
   *  → le wrapper POSE le filtre ET la racine de zoom (story `backlog-especes-vue-derivee-du-filtre-1`).
   *  Le simple-clic reste le FILTRE toggle.
   *  `undefined` = pas de drill ⇒ le curseur ne le promet pas non plus. */
  onDrillNode?: (node: PartitionNode) => void
  /** Gate d'animation (transitions d'opacité) — `usePrefersReducedMotion()`. */
  reducedMotion: boolean
  /** Rampe de couleurs (admin) passée à `colorForNode` (palette catégorielle par classe). */
  ramp: string[]
  /** Story `backlog-arbre-couleurs-3` : réglages de couleur de l'arbre (`useReglagesArbre`), 4ᵉ argument de
   *  `colorForNode`. Absent : le défaut, une couleur par grand groupe. */
  reglages?: ReglagesArbre
}

function SunburstChart({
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
}: SunburstChartProps) {
  // Zoom courant (quantifié) du `PanZoomViewport` parent — 1 hors viewport (défaut du contexte). Rend
  // les LABELS scale-aware (fix zoom) : sous transform uniforme, arc ET police grandissent ensemble →
  // caractères qui tiennent INVARIANT. On contre-scale la police (taille écran fixe) + budget × scale.
  const scale = useContext(PanZoomScaleContext)
  // ⭐ Story 26-13 — **`z` n'a plus aucun consommateur de rendu ici** : la révélation par rang a été
  // retirée des 4 SVG. Il n'est plus lu que par la sonde de comptage, morte en production.
  // ⚠️ Ce composant est `React.memo` (bas de fichier) : le contexte est lu par `useContext`, donc il
  // TRAVERSE le mémo — surtout ne pas ajouter de prop pour le faire descendre.
  //
  // ⚠️ **Le Rayonnement fait partie des DEUX surfaces où le proxy de rang était SAIN** (D1) : son axe
  // d'écriture est l'épaisseur d'anneau, uniforme par rang. Le retrait y est donc gratuit en
  // justesse — il n'y répare rien. Il a été fait quand même, sur arbitrage du porteur (D2), pour
  // qu'une seule phrase gouverne les quatre surfaces : *un label s'écrit si et seulement si son nom
  // tient dans sa case*. ⛔ Ne pas y rétablir un gate « puisqu'il y était légitime » : la 8ᵉ repr
  // n'aurait alors plus de règle unique à hériter.
  const z = useContext(PanZoomZoomContext)
  // La racine « Vivant » (level 0) étant OMISE du layout, la bande `y ∈ [0, yMin]` est vide : on
  // rescale `y` en RAYON pour que les règnes forment l'anneau interne et les familles le bord
  // (miroir de la bande du haut rescalée dans `PartitionChart` l.78-97, ici radial).
  const yMin = useMemo(() => (nodes.length ? Math.min(...nodes.map((n) => n.y0)) : 0), [nodes])
  const ySpan = 1 - yMin || 1

  /**
   * ⭐ Story 26-13 — **pré-passage de décision, miroir strict des reprs à pavage.** Nécessaire à
   * `appliquerParente` (AC-7), qui a besoin du verdict de tous les nœuds avant d'en rendre un seul.
   *
   * ⚠️ **`length` = épaisseur d'anneau, `cross` = largeur d'arc — et pas l'inverse.** Le Rayonnement
   * écrit le long du RAYON (`labelTransform` + `rotate(rotateDeg)` avec flip), pas de l'arc. Le
   * raisonnement par analogie de coordonnées (« un sunburst est un icicle en polaire, donc l'axe est
   * l'arc ») a été posé puis réfuté deux fois ; ne pas le refaire.
   */
  const labels = useMemo(() => {
    const maxR = Math.max(Math.min(width, height) / 2 - RADIAL_PADDING, 0)
    const rayon = (y: number) => ((y - yMin) / ySpan) * maxR
    const boites = nodes.map((node) => {
      const inner = rayon(node.y0)
      const outer = rayon(node.y1)
      const labelRadius = (inner + outer) / 2
      return { length: outer - inner, cross: labelRadius * (node.x1 - node.x0) * TAU }
    })
    const fits = nodes.map((node, i) =>
      fitLabel(
        boites[i],
        // AC1/AC2 — source unique du libellé ; le bucket dit quel RANG manque.
        libelleNoeudTaxo(node.name, node.coord.rang, node.isUnknown),
        scale,
      ),
    )
    // Story `backlog-arbre-couleurs-2` (D2-4) : le rang sous le libellé, dans une fratrie mixte et
    // seulement si le secteur a la place. La seconde ligne se pose le long de l'ARC (l'épaisseur
    // perpendiculaire au rayon, où le texte court).
    const rangs = nodes.map((node, i): RangDecide | null => {
      const texte = rangAEcrire(node)
      if (!texte || !fits[i].visible) return null
      const fit = fitRangDessous(
        { longueur: boites[i].length * scale, epaisseur: boites[i].cross * scale },
        fits[i].fontScreen,
        texte,
      )
      return fit && { ...fit, texte }
    })
    return {
      fits,
      rangs,
      ecrits: appliquerParente(
        nodes.map((n) => n.depth),
        fits.map((f) => f.visible),
      ),
    }
  }, [nodes, scale, width, height, yMin, ySpan])

  // Couleurs pré-calculées (une par nœud) — indépendantes de `activeSelection`/hover. Filet anti-jank
  // interne (comme `PartitionChart`) : `colorForNode` n'est rappelé qu'au changement de
  // données/rampe. NB : `SunburstChart` est aussi enveloppé dans `React.memo`
  // (bas de fichier) — le `mousemove` du wrapper (état tooltip) ne le re-render donc PLUS tant que ses
  // props restent stables ⇒ les ~150 `arcPath` trigonométriques du `.map` ne sont pas reconstruits par
  // pixel. Le mémo `fills` reste utile pour un changement de sélection/reduced-motion (props qui, elles,
  // changent) sans re-calculer les couleurs.
  const fills = useMemo(() => nodes.map((n) => colorForNode(n, ramp, 'fill', reglages)), [nodes, ramp, reglages])
  // Contours de repos (story 26-2) — miroir strict de `PartitionChart` : ton plus foncé du fill
  // RENDU (donc estompage/dégradé/thème propagés sans code), mémoïsé pour ne pas allouer par nœud
  // à chaque re-render de survol. Même `darkenHex` que le modifier `['darker', 0.6]` de Nivo.
  const strokes = useMemo(() => fills.map((c) => darkenHex(c, SEGMENT_STROKE_DARKEN)), [fills])

  // Story 26-13 (S0) — sonde de comptage, morte en production. Voir `labelStatsProbe.ts`.
  const stats = createLabelStatsAccu()
  useLabelStatsProbe('sunburst', z, scale, stats)

  const hasSelection = !!activeSelection

  if (!nodes.length || width <= 0 || height <= 0) {
    return <svg width={Math.max(width, 0)} height={Math.max(height, 0)} aria-hidden="true" focusable="false" />
  }

  const cx = width / 2
  const cy = height / 2
  const maxRadius = Math.max(Math.min(width, height) / 2 - RADIAL_PADDING, 0)
  const radius = (y: number) => ((y - yMin) / ySpan) * maxRadius

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block' }}
    >
      <g transform={`translate(${cx},${cy})`}>
        {nodes.map((node, i) => {
          const startAngle = node.x0 * TAU
          const endAngle = node.x1 * TAU
          const innerRadius = radius(node.y0)
          const outerRadius = radius(node.y1)
          const d = arcPath({ innerRadius, outerRadius, startAngle, endAngle })
          if (!d) return null

          // Story `backlog-filtres-especes-10` (AC1, mode griser) : gris neutre, atténué, désactivé.

          const eteint = etatNoeud(node) === 'eteint'

          const active = isActive(node, activeSelection)
          const opacity = eteint ? ETEINT_OPACITY : hasSelection && !active ? DIMMED_OPACITY : 1
          // ⭐ Story `backlog-arbre-couleurs-1` (D1-1, D1-4), couleurs OPAQUES, pré-mélangées sur le
          // fond de page (une seule couche ici, les segments sont côte à côte) : aucune opacité de
          // remplissage, et le libellé lit ce qui est réellement peint.
          const peinte = couleurPeinte(eteint ? ETEINT_COULEUR : fills[i], opacity, PAGE_BACKGROUND)
          const trait = couleurPeinte(strokes[i], opacity, PAGE_BACKGROUND)
          const clickable = !node.isUnknown && !eteint && !!onFilterNode
          // Re-root autorisé sur un secteur cliquable NON-feuille — prédicat PARTAGÉ avec l'icicle
          // et les deux wrappers (`partitionLayout.ts`, 26-7/D2). Le `!!onDrillNode` reste LOCAL
          // (fait de câblage, pas propriété du nœud).
          const drillable = !eteint && isDrillableNode(node) && !!onDrillNode

          // Label RADIAL (le texte court le long du rayon) — UN seul, au centroïde du secteur,
          // dimensionné pour ÉCRIRE LE MOT ENTIER en remplissant le segment (fin des « grandes marges »
          // + fin de la sur-troncature au zoom) :
          //  · longueur dispo = épaisseur d'anneau `thickness` (× scale = espace écran) ;
          //  · hauteur (police) contrainte par la largeur d'arc `arcLen` (× scale).
          const sweep = endAngle - startAngle
          const thickness = outerRadius - innerRadius
          const labelRadius = (innerRadius + outerRadius) / 2
          const midAngle = (startAngle + endAngle) / 2
          const arcLen = labelRadius * sweep
          // Décidé dans le pré-passage `labels` (voir son bloc de doc) — le `.map` ne fait que peindre.
          const fit = labels.fits[i]
          // Fondu du contour (26-2) — miroir de `PartitionChart`, avec les grandeurs radiales DÉJÀ
          // calculées juste au-dessus pour le label : la « plus petite dimension écran » d'un secteur
          // est le min de son épaisseur d'anneau et de sa largeur d'arc. `× scale` ⇒ le zoom rend le
          // trait aux secteurs trop fins pour l'avoir à l'échelle 1.
          const fade = active ? 1 : strokeFadeForSize(Math.min(arcLen, thickness) * scale)

          // Story 26-13 (S0) — décision d'étiquetage extraite en variable, notée au point de
          // décision. ⚠️ L'axe d'écriture du Rayonnement est le RAYON (`thickness`), pas l'arc :
          // `labelTransform` + `rotate(rotateDeg)` couchent le texte le long du rayon. Un
          // histogramme bâti sur `arcLen` mesurerait l'axe perpendiculaire — l'erreur que D1 nomme.
          const labelRendu = labels.ecrits[i]
          noteLabel(stats, node.depth, node.level >= 5, thickness * scale, labelRendu)

          return (
            <g
              key={`${node.level}:${node.name}:${node.x0.toFixed(4)}`}
              data-node-key={`${node.coord.rang}:${node.name}`}
              {...attributsNoeud(node)}
              data-active={active ? 'true' : undefined}
              // Story `backlog-especes-vue-derivee-du-filtre-1` (AC2), miroir de `PartitionChart` :
              // le second `click` d'un double clic (`detail === 2`) n'est plus un toggle.
              onClick={
                clickable
                  ? (e) => {
                      if (e.detail > 1) return
                      onFilterNode!(active ? null : node.coord)
                    }
                  : undefined
              }
              onDoubleClick={drillable ? () => onDrillNode!(node) : undefined}
              onMouseEnter={onHoverNode && ((e) => onHoverNode(node, e.clientX, e.clientY))}
              onMouseMove={onHoverNode && ((e) => onHoverNode(node, e.clientX, e.clientY))}
              onMouseLeave={onHoverNode && ((e) => onHoverNode(null, e.clientX, e.clientY))}
              // Story 26-7 (AC-7a) — miroir strict de `PartitionChart` : le curseur distingue le
              // forable du non-forable. Ne PAS toucher au `grab`/`grabbing` du `PanZoomViewport`
              // (affordance du pan ; l'élément le plus interne sous le pointeur gagne).
              style={{ cursor: cursorForNode(clickable, drillable) }}
            >
              <path
                d={d}
                fill={peinte}
                // `fade === 0` → aucun trait rendu (cf. `PartitionChart`), pas un trait transparent.
                stroke={active ? 'var(--color-primary, #2d5016)' : fade > 0 ? trait : 'none'}
                // Poids du trait en espace ÉCRAN, comme son fondu (cf. `PartitionChart` pour le
                // raisonnement complet) : sous le `scale()` du `PanZoomViewport`, un trait scalé
                // remonterait à pleine puissance exactement quand le fondu le croit large. Exprimé
                // en unités utilisateur, jamais par `vector-effect` (faux dans les trois moteurs).
                strokeWidth={active ? 2.5 : largeurTraitEcran(SEGMENT_STROKE_WIDTH, scale)}
                // Le contour de repos s'estompe AVEC son fill (cf. `PartitionChart`), par sa couleur
                // pré-mélangée (`trait`, D1-4) ; `strokeOpacity` ne porte plus que le fondu d'écran.
                strokeOpacity={active ? 1 : fade}
                // D1-7 : les COULEURS transitent ensemble, sans quoi le contour sauterait d'un frame.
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
              {/* ⭐ Story 26-13 — seule garde géométrique (`fit.visible`) + cohérence de parenté.
                  ⚠️ Celle-ci se lit sur `node.depth` (profondeur dans la VUE re-rootée), jamais sur
                  `node.level` (rang absolu) — miroir strict de `PartitionChart`, même motif : sinon
                  la chaîne de parenté est fausse sur l'écran d'après-drill. */}
              {labelRendu && (() => {
                const lt = labelTransform(midAngle, labelRadius)
                return (
                  <text
                    transform={`translate(${lt.x},${lt.y}) rotate(${lt.flip ? lt.rotateDeg + 180 : lt.rotateDeg})`}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={fit.fontScreen / scale}
                    fontWeight={node.level <= 2 ? 600 : 400}
                    // ⭐ Story 26-5 (AC-A11Y-2), reprise par `backlog-arbre-couleurs-1` (D1-3), le
                    // libellé lit la couleur PEINTE du secteur ; l'estompage du texte est un
                    // pré-mélange plafonné. Motif : en-tête de `couleurLibelle`.
                    fill={couleurLibelle(peinte, hasSelection && !active)}
                    pointerEvents="none"
                    style={{ userSelect: 'none' }}
                  >
                    <LibelleEtRang texte={fit.text} rang={labels.rangs[i]} x={0} y={0} scale={scale} />
                  </text>
                )
              })()}
            </g>
          )
        })}
      </g>
    </svg>
  )
}

// `React.memo` : le wrapper `SunburstRepresentation` porte l'état tooltip (`useOverlayTooltip`) qui
// se met à jour à CHAQUE `mousemove` → sans mémo, ce composant se re-render par pixel de survol et
// reconstruit tous les `arcPath` (trigonométrie + concat de chaîne, ~150 secteurs §P2). Les props
// passées par le wrapper sont référentiellement stables pendant le hover (`nodes`/`ramp` mémoïsés,
// `onFilterNode`/`onHoverNode` en `useCallback`), donc la comparaison superficielle par défaut suffit
// à couper le re-render. Optimisation locale au nouveau code (l'icicle `PartitionChart` reste
// intouchable, AC12) — transparente au contrat SVG (`representationContract.test.tsx`).
export default React.memo(SunburstChart)
