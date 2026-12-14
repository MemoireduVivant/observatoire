// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RepresentationProps } from './types'
import { colorForNode, partitionNodeId } from '@/lib/especes/partitionLayout'
import { NOEUD_ETEINT_TOOLTIP, arbreDeSource, etatNoeud, libelleComptesNoeud, racineImplicite } from '@/lib/especes/arbreFiltre'
import { buildTreemap, TREEMAP_HEADER_PX, type TreemapRect } from '@/lib/especes/treemapLayout'
import TreemapChart from './TreemapChart'
import RepresentationFrame from './RepresentationFrame'
import RepresentationTooltip from './RepresentationTooltip'
import RepresentationZoomAffordance from './RepresentationZoomAffordance'
import PanZoomViewport, { type PanZoomControls } from '@/components/dashboards/PanZoomViewport'
import { useOverlayTooltip } from './useRepresentationChrome'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useReglagesArbre } from '@/components/ReglagesArbreProvider'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { useMaxZoom, useMinZoom } from './ZoomBoundsContext'

/**
 * Epic 23 (story 23-7) puis **story 26-9 (ADR-26-10 volet B) — représentation MOSAÏQUE** de l'arbre
 * du vivant : carreaux imbriqués (règne → famille) dont l'AIRE est ∝ à la richesse spécifique
 * `COUNT(DISTINCT cd_ref_sp)`, colorés par classe, cross-filtrant au clic EXACTEMENT comme la
 * table, l'Empilement, le Rayonnement et la Couronne.
 *
 * ⭐ **26-9 = CHANGEMENT DE MOTEUR, pas de calibrage.** La Mosaïque quitte `@nivo/treemap` pour un
 * layout `d3.treemap` maison (`treemapLayout.ts`) rendu par `TreemapChart`, et devient le
 * **5ᵉ consommateur** de `PanZoomViewport` — un moteur de zoom déjà écrit, testé et debuggé, **sans
 * y toucher une ligne**. Le clivage n'était pas « Nivo vs SVG maison » mais **« layout remesuré vs
 * layout calculé une fois sur une boîte FIXE »** : sous le `transform: scale()` du viewport, un
 * `ResponsiveTreeMap` relayoute (les carreaux bougent pendant le zoom) ou rend flou, et le
 * contre-scale `PanZoomScaleContext` n'atteint jamais ses labels (ADR-26-09, fait technique qui
 * survit à son annulation).
 *
 * Trois bénéfices tombent **par construction**, sans code dédié : les labels passent sous
 * `fitOrientedLabel` (ellipsis, plancher, orientation — l'ellipsis annoncée « avec 26-9 » par 26-3),
 * le LOD de 26-8 s'applique, et les trois seuils en dur de la prop Nivo (`labelSkipSize = 42`,
 * `parentLabel: node.width < 80`, la marge) **disparaissent**.
 *
 * ⛔ **Aucun drill** (§6 backlog de l'Epic 26, `deferred-work.md` l.2238) ⇒ ni fil d'Ariane (il
 * n'aurait rien à afficher), ni chip d'amorce des gestes (son texte promet le double-clic — un
 * MENSONGE ici, et il est one-shot par visiteur : le monter ferait qu'un visiteur atterrissant
 * d'abord sur la Mosaïque n'apprendrait JAMAIS le drill de l'Empilement).
 *
 * ✅ **Le cluster de zoom, lui, est monté** : une repr qu'on peut zoomer et paner **sans aucun
 * retour au cadre** est un piège — c'est le seul déclencheur utilisateur de `reset()`.
 *
 * Contract-native, **supra only** : `onNavigateSpecies` câblé mais NO-OP (feuilles = FAMILLES,
 * aucune espèce cliquable — invariant de type, comme table/Empilement/Rayonnement). Métrique =
 * `cd_ref_sp` (INV-F), wording « espèces observées », JAMAIS « biodiversité »/« observations » (§P7).
 *
 * a11y (§P8, INV-C) : le SVG est `aria-hidden` (dans `TreemapChart`), l'a11y est déléguée au
 * backbone `role="tree"` (table, montée inconditionnellement par le host) — la Mosaïque est une
 * FAÇADE visuelle. C'est ce qui rend acceptable qu'un label soit masqué par le LOD. La `description`
 * du registre est le seul canal ACCESSIBLE du geste de zoom (curseur, tooltip et cluster sont muets
 * pour l'AT). Rendu sous `<DashboardErrorBoundary>`. Animations gatées `usePrefersReducedMotion()`.
 *
 * ⚠️ **Plus de `*_MARGINS`** : la règle des marges Nivo (`docs/nivo-patterns.md`) ne s'applique qu'aux charts Nivo.
 * Portée, la Mosaïque rejoint la **dérogation** de l'Empilement/Rayonnement/Couronne (pad scalaire,
 * ni axe ni légende) — `ESPECES_TREEMAP_MARGINS` a donc été RETIRÉ de `chartMargins.ts` (le laisser
 * orphelin serait un dead-export, audit §F).
 */

/** Plancher de hauteur du cadre — anti-effondrement (miroir `ICICLE_MIN_HEIGHT`/`SUNBURST_MIN_HEIGHT`). */
const TREEMAP_MIN_HEIGHT = 320

export default function TreemapRepresentation({
  source,
  activeSelection,
  onFilterNode,
  onNavigateSpecies: _onNavigateSpecies, // câblé no-op : Mosaïque = supra only (feuilles = familles)
  onHover,
}: RepresentationProps) {
  const prefersReducedMotion = usePrefersReducedMotion()
  // Story 26-15 — plafond de zoom du tenant (`representations_config.{repr}.max_zoom`), via le
  // Context dédié : décalque de `useRadialDepth`. Hors provider ⇒ défaut de la représentation.
  const maxZoom = useMaxZoom('treemap')
  const minZoom = useMinZoom()
  const ramp = useChartRamp()
  // Story `backlog-arbre-couleurs-3` (D3-8) : réglages de couleur de l'arbre, posés par le layout.
  const reglages = useReglagesArbre()
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 })
  const controlsRef = useRef<PanZoomControls | null>(null)
  // ⚠️ `reset()` recadre la VUE, il ne remonte PAS d'un niveau — le retour de NIVEAU est le fil
  // d'Ariane, et lui seul. Le câblage du bouton vit dans `RepresentationZoomAffordance` (D5) : cette
  // ref est tout ce que la repr a encore à fournir.

  // DATA-ADAPTER partagé (audit §D-2) : MÊME hiérarchie que la table/l'Empilement/la Couronne.
  // ⛔ `computeAggregates` n'est PAS appelé — le `.sum()` de d3 dans `buildTreemap` fait le travail,
  // et la Mosaïque évite délibérément de muter un arbre partagé. Ce choix survit au portage.
  const root = useMemo(
    () => arbreDeSource(source),
    [source],
  )
  /**
   * Story `backlog-filtres-especes-10` (gate du 2026-10-02) : en mode retirer, la Mosaïque dessine à
   * partir de la RACINE IMPLICITE (premier nœud qui se ramifie). `buildTreemap` exclut sa racine du
   * dessin : la chaîne Animaux › Cordés › Oiseaux ne coûte donc plus trois bandeaux vides. Les index
   * de teinte, figés sur l'arbre complet (`arbreDeSource`), gardent les couleurs.
   */
  const rootDessin = useMemo(
    () => (source.filtrage?.mode === 'retirer' ? racineImplicite(root)?.at(-1) ?? root : root),
    [root, source.filtrage]
  )
  // ⚠️ **Le layout est recalculé au RESIZE du cadre, jamais au zoom** — c'est toute la propriété que
  // le moteur Nivo n'avait pas, et la raison pour laquelle la Mosaïque est désormais zoomable.
  // `size` est mesuré HORS transform (`clientWidth`/`clientHeight` du conteneur du Frame).
  const nodes = useMemo(
    () => buildTreemap(rootDessin, { width: size.width, height: size.height, headerPx: TREEMAP_HEADER_PX, reglages }),
    [rootDessin, size.width, size.height, reglages],
  )

  // Mesure du container (pas de `ResponsiveWrapper` Nivo : SVG maison dimensionné à sa boîte).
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
    const el = containerRef.current
    if (!el) return
    const measure = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      // ⚠️ Repli sur l'objet PRÉCÉDENT à taille égale — même garde que `usePanZoom` sur la mesure du
      // viewport. Sans elle, chaque appel publie un objet NEUF : identité changée, donc re-render, donc
      // recalcul de la taille naturelle, pour une taille identique. Inoffensif tant que la mesure était
      // passive ; en phase de LAYOUT ce re-render devient synchrone et précède le paint — il a cassé
      // 8 tests de clic de `TreeTaxonomique` avant d'être posé. Le gaspillage préexistait, la phase
      // n'a fait que le rendre visible.
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const { tooltip, positionTooltip, clearTooltip } = useOverlayTooltip<TreemapRect>()

  // Survol : (1) émet le contract `onHover(coord)` (highlight cross-repr), (2) positionne le tooltip
  // overlay local (FR·Latin + « X espèces observées »). `null` en sortie efface les deux.
  const handleHoverNode = useCallback(
    (node: TreemapRect | null, clientX: number, clientY: number) => {
      if (!node) {
        clearTooltip()
        onHover?.(null)
        return
      }
      const rect = containerRef.current?.getBoundingClientRect() ?? null
      positionTooltip(node, clientX, clientY, rect)
      onHover?.(node.coord)
    },
    [positionTooltip, clearTooltip, onHover],
  )

  const tooltipOverlay = tooltip ? (
    <div
      style={{
        position: 'absolute',
        left: tooltip.x,
        top: tooltip.y,
        transform: `translate(${tooltip.flipX ? 'calc(-100% - 14px)' : '14px'}, ${tooltip.flipY ? 'calc(-100% - 14px)' : '14px'})`,
        pointerEvents: 'none',
        zIndex: 30,
      }}
    >
      {/* ⛔ **Pas de `hint`** : la ligne de geste du tooltip annonce le DOUBLE-CLIC (drill), qui
          n'existe pas sur la Mosaïque. L'y mettre serait exactement le mensonge que 26-7 a corrigé
          en sens inverse (une promesse sans comportement). */}
      <RepresentationTooltip
        name={tooltip.node.name}
        rang={tooltip.node.coord.rang}
        isUnknown={tooltip.node.isUnknown}
        count={tooltip.node.value}
        comptes={libelleComptesNoeud(tooltip.node)}
        groupe={source.groupeParNoeud?.get(partitionNodeId(tooltip.node.coord))}
        color={colorForNode(tooltip.node, ramp, 'fill', reglages)}
        // Story `backlog-filtres-especes-10` (AC6) : seule ligne de « geste » de la Mosaïque, et ce
        // n'en est pas un : elle dit pourquoi le clic ne fait rien.
        hint={etatNoeud(tooltip.node) === 'eteint' ? NOEUD_ETEINT_TOOLTIP : undefined}
      />
    </div>
  ) : null

  return (
    <DashboardErrorBoundary statKey="treemapEspece">
      <RepresentationFrame minHeight={TREEMAP_MIN_HEIGHT} containerRef={containerRef} overlay={tooltipOverlay}>
        {/* Rendu FIXE (SVG à `size`) PUIS transformé — fit-whole initial (26-0) ; le survol/clic
            restent hit-testés sous scale (events SVG en coords écran ; overlay-tooltip HORS
            transform via le slot du Frame). `resetKey` re-fit au resize. */}
        {/* Story `backlog-pilule-zoom-encre-et-parite-zoomables` (D5) — pilule de zoom montée par le
            facteur commun. Elle reste le SEUL chrome de la Mosaïque : ni fil d'Ariane ni chip
            d'amorce (cf. l'en-tête, D8). */}
        <RepresentationZoomAffordance repr="treemap" controlsRef={controlsRef}>
          {(zoomProbe) => (
            <PanZoomViewport
              contentWidth={size.width}
              contentHeight={size.height}
              resetKey={`${size.width}x${size.height}`}
              maxZoom={maxZoom}
              minZoom={minZoom}
              ariaLabel="Mosaïque de l'arbre du vivant — glisser pour déplacer, molette pour zoomer"
              controlsRef={controlsRef}
            >
              {zoomProbe}
              <TreemapChart
                nodes={nodes}
                width={size.width}
                height={size.height}
                activeSelection={activeSelection}
                onFilterNode={onFilterNode}
                onHoverNode={handleHoverNode}
                reducedMotion={prefersReducedMotion}
                ramp={ramp}
                reglages={reglages}
              />
            </PanZoomViewport>
          )}
        </RepresentationZoomAffordance>
      </RepresentationFrame>
    </DashboardErrorBoundary>
  )
}
