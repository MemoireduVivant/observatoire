// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RepresentationProps, SupraCoord } from './types'
import type { PartitionNode } from '@/lib/especes/partitionLayout'
import { computeAggregates } from '@/lib/especes/buildTaxoTree'
import { NOEUD_ETEINT_TOOLTIP, arbreDeSource, etatNoeud, idRacineImplicite, libelleComptesNoeud } from '@/lib/especes/arbreFiltre'
import {
  buildPartition,
  colorForNode,
  isDrillableNode,
  partitionNodeId,
} from '@/lib/especes/partitionLayout'
import { memeNoeud } from '@/lib/especes/vueArbre'
import PartitionChart from './PartitionChart'
import RepresentationFrame from './RepresentationFrame'
import RepresentationTooltip from './RepresentationTooltip'
import RepresentationGestureHint from './RepresentationGestureHint'
import RepresentationZoomAffordance from './RepresentationZoomAffordance'
import { GESTE_DRILL_TOOLTIP } from './gestureAffordance'
import PanZoomViewport, { type PanZoomControls } from '@/components/dashboards/PanZoomViewport'
import { useOverlayTooltip } from './useRepresentationChrome'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useReglagesArbre } from '@/components/ReglagesArbreProvider'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { useMaxZoom, useMinZoom } from './ZoomBoundsContext'
import { useTreeViewSignals } from './TreeViewSignalsContext'

/**
 * Epic 23 (story 23-5) — représentation ICICLE de l'arbre du vivant : rectangles empilés
 * (règne → famille) dont l'AIRE est ∝ à la richesse spécifique `COUNT(DISTINCT cd_ref_sp)`,
 * colorés par phylum, cross-filtrant au clic EXACTEMENT comme la table et le dendrogramme.
 *
 * **3ᵉ représentation = preuve de robustesse INV-A** (promise par 23-3) : elle se monte via
 * `REPRESENTATIONS_REGISTRY['icicle'].component` dans la branche `ContractNativeVisible` du host
 * SANS re-toucher `RepresentationHost`/`EspecesPageClient`/`buildTaxoTree`. Modèle EXACT =
 * `TaxoTreeTable` : consomme `RepresentationProps`, **n'importe JAMAIS `useAppStore`** (lint-guard
 * P1/INV-A) — tout entre/sort par les 4 props + `onHover?`. Le container traduit store ↔ contrat.
 *
 * Contract-native, **supra only** : `onNavigateSpecies` câblé mais NO-OP (feuilles = FAMILLES,
 * aucune espèce cliquable — invariant de type, comme la table). Métrique = `cd_ref_sp` (INV-F),
 * wording « espèces observées », JAMAIS « biodiversité » (§P7).
 *
 * a11y (§P8, INV-C) : le SVG est `aria-hidden` (dans `PartitionChart`), l'a11y est déléguée au
 * backbone `role="tree"` (table, montée inconditionnellement par le host) — l'icicle est une
 * FAÇADE visuelle. Rendu sous `<DashboardErrorBoundary>` : un crash d3 sur données limites ne
 * casse pas `/especes`. Animations gatées `usePrefersReducedMotion()`.
 */

/** Plancher de hauteur du cadre — anti-effondrement quand la vue est courte (miroir dendrogramme). */
const ICICLE_MIN_HEIGHT = 320

export default function IcicleRepresentation({
  source,
  activeSelection,
  onFilterNode,
  onNavigateSpecies: _onNavigateSpecies, // câblé no-op : icicle = supra only (feuilles = familles)
  onHover,
}: RepresentationProps) {
  const prefersReducedMotion = usePrefersReducedMotion()
  // Story 26-15 — plafond de zoom du tenant (`representations_config.{repr}.max_zoom`), via le
  // Context dédié : décalque de `useRadialDepth`. Hors provider ⇒ défaut de la représentation.
  const maxZoom = useMaxZoom('icicle')
  const minZoom = useMinZoom()
  const ramp = useChartRamp()
  // Story `backlog-arbre-couleurs-3` (D3-8) : réglages de couleur de l'arbre, posés par le layout.
  const reglages = useReglagesArbre()
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 })
  // Story `backlog-especes-vue-derivee-du-filtre-1` (D1) : la racine de la vue n'est plus un
  // `useState` LOCAL : elle vit à la PAGE et arrive par le contexte, déjà contrainte par le filtre.
  // Un état local mourait à chaque bascule de représentation (le host remonte par `key={repr}`),
  // et il laissait le dessin zoomé sous un fil principal qui disait « Sélectionnez un taxon ».
  // Toujours pas de Zustand ici (lint-guard P1/INV-A) : le container traduit.
  const { racineVue, onZoomNode } = useTreeViewSignals()
  // Story `backlog-filtres-especes-10` (gate du 2026-10-02) : en mode retirer, faute de racine posée
  // par la page, la vue s'ouvre sur la RACINE IMPLICITE (premier nœud qui se ramifie), comme après
  // un double clic et sans poser de filtre. Calculée plus bas sur l'arbre élagué.
  const rootIdPage = racineVue ? partitionNodeId(racineVue) : null
  // Story 26-7 (volet B) — API impérative du viewport (`reset` = retour au cadre) + zoom RELATIF
  // au cadre remonté par la sonde. Les deux sont des surfaces DÉJÀ publiées par `PanZoomViewport` :
  // ce volet branche, il ne modifie ni ce composant ni `usePanZoom` (D9/D11).
  const controlsRef = useRef<PanZoomControls | null>(null)
  // ⚠️ `reset()` recadre la VUE, il ne remonte PAS d'un niveau — le retour de NIVEAU est le fil
  // d'Ariane PRINCIPAL de la page, et lui seul (plus de fil secondaire depuis
  // `backlog-especes-vue-derivee-du-filtre-1`, M7). Le câblage du bouton vit dans `RepresentationZoomAffordance` (D5) : cette
  // ref est tout ce que la repr a encore à fournir.

  // DATA-ADAPTER partagé (audit §D-2) : MÊME hiérarchie que le dendrogramme et la table. Import
  // depuis les modules PURS (jamais depuis TreeTaxonomique, mocké dans plusieurs tests /especes).
  const root = useMemo(() => {
    const r = arbreDeSource(source)
    if (r) computeAggregates(r)
    return r
  }, [source])
  // Re-root PUR-DATA (Commit 5) : `rootId` re-normalise la surface du sous-arbre. Id introuvable
  // (refresh du catalogue) → repli silencieux sur l'arbre complet (self-healing).
  const rootId = useMemo(
    () => rootIdPage ?? (source.filtrage?.mode === 'retirer' ? idRacineImplicite(root) : null),
    [rootIdPage, source.filtrage, root]
  )
  const nodes = useMemo(() => buildPartition(root, { rootId, reglages }), [root, rootId, reglages])
  /**
   * D3 : **la racine de la vue n'est pas estompée, et elle n'estompe rien.** Après un double clic
   * le taxon filtré EST la racine, omise du dessin : aucun nœud n'y est actif, donc tout le dessin
   * passait à `DIMMED_OPACITY`. Quand la sélection désigne la racine, le dessin la reçoit neutre.
   * ⛔ Ne pas élargir `isActive` aux descendants à la place : ça changerait `data-active` (contrat
   * de parité) et l'apparence de la vue non zoomée.
   */
  const selectionDessin = memeNoeud(activeSelection, racineVue) ? null : activeSelection
  /**
   * Revue du 2026-09-29 : en vue ZOOMÉE, retirer le filtre de l'actif (re-clic) le fait remonter
   * sur la racine de vue au lieu de le vider. ⛔ Le vider ramenait la vue globale ENTRE les deux
   * clics d'un double clic sur l'actif : le dessin changeait sous le pointeur et le `dblclick`
   * tombait sur un autre taxon. Remonter à la racine garde le dessin immobile (le filtre reste
   * dans le sous-arbre, donc la racine effective aussi) ; on sort de la vue par le fil principal
   * ou la corbeille (M4). Vue globale : `racineVue` vaut `null`, le toggle est inchangé (AC16).
   */
  const onFilterDessin = useCallback(
    (coord: SupraCoord | null) => onFilterNode(coord ?? racineVue),
    [onFilterNode, racineVue]
  )

  // Mesure du container (pas de ResponsiveWrapper Nivo : SVG hand-rollé qui se dimensionne à sa boîte).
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

  const { tooltip, positionTooltip, clearTooltip } = useOverlayTooltip<PartitionNode>()

  // Survol : (1) émet le contract `onHover(coord)` (highlight cross-repr), (2) positionne le tooltip
  // overlay local (FR·Latin + « X espèces observées »). `null` en sortie efface les deux.
  const handleHoverNode = useCallback(
    (node: PartitionNode | null, clientX: number, clientY: number) => {
      if (!node) {
        clearTooltip()
        onHover?.(null)
        return
      }
      const rect = containerRef.current?.getBoundingClientRect() ?? null
      positionTooltip(node, clientX, clientY, rect)
      onHover?.(node.coord)
    },
    [positionTooltip, clearTooltip, onHover]
  )

  // Double-clic → sélectionne ET explore ce nœud (le simple-clic reste le FILTRE toggle).
  // PartitionChart gate déjà les feuilles (familles) et le bucket Inconnu.
  // ⚠️ **Le tooltip est purgé AVEC le re-root** (code-review 26-7) : le nœud double-cliqué devient
  // la nouvelle racine et disparaît du dessin, donc son `<g>` est démonté SANS émettre `mouseleave`.
  // Sans cette purge, un visiteur qui ne bouge pas la souris gardait à l'écran le tooltip d'un taxon
  // absent de la vue — portant, depuis 26-7, une promesse « Double-clic pour explorer » qui y serait
  // désormais un no-op (la racine vaut déjà ce nœud).
  const handleDrill = useCallback(
    (node: PartitionNode) => {
      clearTooltip()
      // Story `backlog-especes-vue-derivee-du-filtre-1` (M3) : le double clic SÉLECTIONNE ET
      // EXPLORE : la page pose le filtre ET la racine de zoom. Plus de re-root local.
      onZoomNode(node.coord)
    },
    [clearTooltip, onZoomNode]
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
      <RepresentationTooltip
        name={tooltip.node.name}
        rang={tooltip.node.coord.rang}
        isUnknown={tooltip.node.isUnknown}
        count={tooltip.node.value}
        comptes={libelleComptesNoeud(tooltip.node)}
        groupe={source.groupeParNoeud?.get(partitionNodeId(tooltip.node.coord))}
        color={colorForNode(tooltip.node, ramp, 'fill', reglages)}
        // Story 26-7 (canal 2, AC-7b) — la ligne de geste n'apparaît QUE sur un nœud forable. Sur
        // une famille (feuille) ou sur le bucket « Inconnu » elle MENTIRAIT : le double-clic n'y
        // fait rien. Même prédicat pur que le gate du double-clic dans `PartitionChart` (D2) — la
        // promesse et le comportement ne peuvent donc pas diverger.
        hint={
          // Story `backlog-filtres-especes-10` (AC6) : un nœud éteint ne promet aucun geste.
          etatNoeud(tooltip.node) === 'eteint'
            ? NOEUD_ETEINT_TOOLTIP
            : isDrillableNode(tooltip.node)
              ? GESTE_DRILL_TOOLTIP
              : undefined
        }
      />
    </div>
  ) : null

  return (
    <DashboardErrorBoundary statKey="icicleEspece">
      <RepresentationFrame minHeight={ICICLE_MIN_HEIGHT} containerRef={containerRef} overlay={tooltipOverlay}>
        {/* Commit 6 — pan/zoom OPTIONNEL réutilisant le viewport de l'arbre (usePanZoom/panZoomMath,
            déjà testés). Contrat « 3 reprs consomment ce viewport » : arbre + icicle + sunburst
            (defork improve-once-benefit-both). Rendu FIXE (SVG à `size`) PUIS transformé — fit-whole
            initial = scale 1 (parité visuelle) ; le survol/clic/double-clic restent hit-testés sous
            scale (events SVG en coords écran ; overlay-tooltip HORS transform via le slot Frame). Pas
            d'export-capture ici (préflight) → aucun conflit capture-avant-transform.

            ⛔⛔ **DÉCISION INVERSÉE le 2026-09-29 (`backlog-especes-vue-derivee-du-filtre-1`, M6) :
            la racine de la vue est de RETOUR dans la `resetKey`.** Elle en avait été retirée le
            2026-08-04 (« je ne veux aucun mouvement ») parce qu'un visiteur zoomé sur une branche
            était ramené au cadrage plein à chaque ouverture de taxon. Ce n'est plus vrai : le
            simple clic ne change plus la racine (M1), il ne fait donc plus bouger le cadrage. Seuls
            le double clic, le clic sur un ancêtre du fil principal et le vidage du filtre changent
            la racine, et ce sont des gestes de NAVIGATION : le visiteur change de sujet, un cadrage
            hérité du sujet précédent (zoom ×6 sur une zone qui n'existe plus) le laisserait devant
            un fragment. ⛔ Ne pas « réparer » en retirant la racine sur la foi du commentaire
            d'avant : c'est la décision du 2026-09-24.

            ⚠️ La moitié du verrou d'août reste vraie et reste gardée : tant que la racine ne change
            pas (simple clic, changement de filtre sous la même racine), le cadrage ne bouge pas.
            `size` reste aussi dans la clé (un resize doit re-cadrer, ce n'est pas un geste
            d'exploration). La pilule « Recadrer » (`reset()`) demeure le retour volontaire au
            cadre. Garde-fou : `__tests__/cadrageImmobileDrill.test.tsx` (rendu + garde statique). */}
        {/* Story `backlog-pilule-zoom-encre-et-parite-zoomables` (D5) — la pilule de zoom est
            montée par le facteur commun : état, sonde et cluster ne sont plus câblés à la main ici.
            Il place la sonde DANS le viewport (elle lit `PanZoomZoomContext`) et rend le cluster
            APRÈS, donc hors transform. */}
        <RepresentationZoomAffordance repr="icicle" controlsRef={controlsRef}>
          {(zoomProbe) => (
            <PanZoomViewport
              contentWidth={size.width}
              contentHeight={size.height}
              resetKey={`${size.width}x${size.height}:${rootId ?? 'racine'}`}
              maxZoom={maxZoom}
              minZoom={minZoom}
              ariaLabel="Icicle de l'arbre du vivant — glisser pour déplacer, molette pour zoomer"
              controlsRef={controlsRef}
            >
              {zoomProbe}
              <PartitionChart
                nodes={nodes}
                width={size.width}
                height={size.height}
                activeSelection={selectionDessin}
                onFilterNode={onFilterDessin}
                onHoverNode={handleHoverNode}
                onDrillNode={handleDrill}
                reducedMotion={prefersReducedMotion}
                ramp={ramp}
                reglages={reglages}
              />
            </PanZoomViewport>
          )}
        </RepresentationZoomAffordance>
        {/* Story 26-7 : l'autre chrome, lui aussi HORS du `PanZoomViewport` (sinon il serait pané
            et zoomé avec le dessin) : amorce des gestes bas-gauche, le cluster de zoom (bas-droite)
            étant rendu par l'affordance ci-dessus. Le fil d'Ariane secondaire (haut-gauche) a été
            RETIRÉ par `backlog-especes-vue-derivee-du-filtre-1` (M7) : un seul fil, le principal. */}
        <RepresentationGestureHint suppressed={racineVue !== null} />
      </RepresentationFrame>
    </DashboardErrorBoundary>
  )
}
