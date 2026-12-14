// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RepresentationProps, SupraCoord } from './types'
import type { RadialDatum, RadialViewSpec } from '@/lib/especes/radialTreeAdapter'
import { computeAggregates } from '@/lib/especes/buildTaxoTree'
import {
  NOEUD_ETEINT_TOOLTIP,
  arbreDeSource,
  etatNoeud,
  libelleComptesNoeud,
  racineImplicite,
} from '@/lib/especes/arbreFiltre'
import { PATH_SEPARATOR, buildRadialTree, cheminDepuisCoord } from '@/lib/especes/radialTreeAdapter'
import { replierChaines } from '@/lib/especes/radialChaines'
import { libelleNoeudTaxo } from '@/lib/especes/libelleTaxon'
import { estForableCouronne, seraTronque, vueZoomee } from '@/lib/especes/radialTreeExpansion'
import { memeNoeud } from '@/lib/especes/vueArbre'
import { radialTreeLayout } from '@/lib/especes/radialTreeLayout'
import {
  RADIAL_DEPTH_LEVEL,
  measureSkeletons,
  resolveRadialDepth,
} from '@/lib/especes/radialTreeDepth'
import { colorForNode, partitionNodeId } from '@/lib/especes/partitionLayout'
import { ESPECES_RADIAL_MARGINS, resolveMargin } from '@/lib/chartMargins'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import RadialTreeChart, { COURONNE_POLICE_ECRAN, LABEL_RUN } from './RadialTreeChart'
import { candidatsFrange, placeAuCadre, rayonSansCoupure } from '@/lib/especes/cadrageCouronne'
import { haloEcranPx } from '@/lib/especes/segmentPaint'
import RepresentationFrame from './RepresentationFrame'
import RepresentationTooltip from './RepresentationTooltip'
import RepresentationGestureHint from './RepresentationGestureHint'
import { GESTE_DRILL_TOOLTIP, GESTE_DRILL_TRONQUE_TOOLTIP } from './gestureAffordance'
import PanZoomViewport, { type PanZoomControls } from '@/components/dashboards/PanZoomViewport'
import RepresentationZoomAffordance from './RepresentationZoomAffordance'
import { useMaxZoom, useMinZoom } from './ZoomBoundsContext'
import { useOverlayTooltip } from './useRepresentationChrome'
import { useRadialDepth } from './RadialDepthContext'
import { useTreeViewSignals } from './TreeViewSignalsContext'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useReglagesArbre } from '@/components/ReglagesArbreProvider'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'

/**
 * Story 26-11 (T5, ADR-26-15) — **la COURONNE** : 7ᵉ représentation de l'arbre du vivant
 * (`?repr=radial`, verbe « Ramifier »). Un tidy tree `d3.tree()` projeté en polaire, rendu en JSX
 * SVG maison, où l'on lit une **silhouette** — des nœuds discrets dans du vide — là où le
 * Rayonnement donne des **parts** (anneaux pleins, aires proportionnelles).
 *
 * ⭐ **On AJOUTE une 7ᵉ représentation, on n'en remplace aucune** (ADR-26-19) : la Galaxie garde son
 * id, son libellé, son verbe « Contempler » et son moteur `@nivo/network` ; l'Arbre legacy reste le
 * `default` du catalogue. Aucun lien partagé ne casse.
 *
 * ⭐ **L'argument est le DÉTERMINISME, pas l'esthétique.** `d3.tree()` rend des `(angle, rayon)`
 * déterministes ⇒ `computeFitWhole`, `PanZoomViewport`, `usePanZoom` et la contre-scale de police
 * s'appliquent **tels quels**. À 7 représentations, le projet reste à **deux** mécaniques de cadrage
 * (le noyau déterministe + l'exception force-dirigée de la Galaxie), comme à 6 — *« le coût de
 * parité est proportionnel au nombre de MÉCANIQUES, pas au nombre de représentations »*.
 *
 * Contract-native, **supra** : `onFilterNode` sur les rangs Règne→Famille (`onNavigateSpecies`
 * reste no-op, les feuilles du catalogue sont les familles).
 *
 * ⭐ **Depuis `backlog-especes-vue-derivee-du-filtre-2`, la Couronne suit la vue de la PAGE**, comme
 * l'Empilement et le Rayonnement : le double clic sélectionne ET explore (`onZoomNode`), la racine
 * arrive déjà contrainte par le filtre (`racineVue`), et elle est dessinée seule sur les 360°
 * (l'option B d'ADR-26-15 est abrogée, voir `radialTreeExpansion.ts`). Plus d'état de vue local,
 * plus d'état de vue dans l'URL (`?open=` n'est plus que LU, une fois, par la page), plus de fil
 * d'Ariane secondaire (M7).
 * Métrique = `cd_ref_sp` (INV-F / ADR-20-04), wording « espèces observées », **jamais
 * « biodiversité »** (§P7).
 *
 * a11y (INV-C) : le SVG est `aria-hidden` (dans `RadialTreeChart`), l'a11y est déléguée au backbone
 * `role="tree"` (la table, montée inconditionnellement par le host). Aucun focusable dessous. Rendu
 * sous `<DashboardErrorBoundary>`, animations gatées `usePrefersReducedMotion()`.
 */

/** Plancher de hauteur du cadre — anti-effondrement (miroir `SUNBURST_MIN_HEIGHT`). */
const RADIAL_MIN_HEIGHT = 320

/**
 * ⭐ **Story 26-14 — l'ex-`RADIAL_MAX_SCALE = 8` a DÉMÉNAGÉ, il n'a pas été supprimé.** Sa valeur vit
 * désormais dans `DEFAULT_MAX_ZOOM_BY_REPR.radial` (`@/lib/especes/zoomLimits`), où 26-15 saura la
 * lire depuis `admin_config` — un plafond nommé localement était par construction hors de portée d'un
 * réglage admin. Le changement est **iso-comportement pour cette surface, et c'est vérifiable** : la
 * Couronne règle `fitPadding = 0`, donc son fit vaut **exactement 1**, donc `×8` relatif ≡ `8` absolu.
 *
 * ⭐ **Le chiffre vient d'une mesure, pas d'un doigt mouillé** — raison conservée ici parce que c'est
 * ici qu'elle est vérifiable : ce qui bloquait était le **plancher physique de `fitRadialLabel`**, qui
 * exige `angleGap × radius × scale ≥ 8,54`, soit — avec ~752 familles feuilles et l'ancien rayon —
 * `scale ≥ 3,09`. Sous un plafond de 4, la fenêtre où un nom de famille est physiquement affichable ne
 * faisait que **30 %** : l'utilisateur entrevoyait les familles juste avant que la molette refuse. À 8,
 * elle passe à ~65 %, et la réduction des marges (`ESPECES_RADIAL_MARGINS`, 90 à l'époque, 10 px
 * depuis 26-11bis) abaisse encore le seuil puisque `angleGap × radius` est linéaire en rayon.
 * ⚠️ Depuis `backlog-couronne-labels-4`, le rayon de base laisse la place des noms de frange au
 * cadre (`cadrageCouronne.ts`) : il est plus petit que `min(innerW, innerH) / 2` quand des noms
 * peints la réclament, et le seuil de zoom remonte d'autant. ⚠️ Mesure faite sous la politique
 * RÉTRÉCISSANTE d'alors : depuis `backlog-couronne-labels-2`, une famille s'écrit à 11 px imposés,
 * donc le plancher d'épaisseur monte à `11 / 0,82 ≈ 13,41` px écran et le seuil de zoom avec lui
 * (×1,57). Le plafond de 8 n'en a que plus d'objet.
 *
 * ⚠️ **Le palier LOD n'existe plus (26-13) — la valeur reste juste, son argument a changé.** Ce n'est
 * plus « le plancher physique plutôt que le palier », c'est « le plancher physique, seul ». Ne pas
 * réécrire ce raisonnement comme une comparaison entre deux gardes : il n'y en a qu'une.
 *
 * ⛔ **Ne pas la monter « pour la marge »** : au-delà, on paie du rendu SVG sur 913+ nœuds sans rien
 * révéler de plus — il n'y a rien sous la famille à aller chercher sur cette surface.
 */

/**
 * ⭐ **Gouttière de fit à ZÉRO — la Couronne s'ouvre COLLÉE aux bords haut et bas** (2ᵉ passe de
 * revue navigateur). Elle est la seule représentation à le demander, et elle a la seule géométrie
 * qui le justifie : son contenu est un **disque inscrit** dans une boîte rectangulaire, donc déjà
 * entouré de vide par construction sur l'axe long. Les 6 % de `DEFAULT_FIT_PADDING` s'ajoutaient à
 * ce vide-là, sur l'axe court — celui qui limite le rayon.
 *
 * ⛔ **Ne pas généraliser aux 6 autres reprs.** Un pavage rectangulaire remplit déjà sa boîte : lui
 * retirer sa gouttière le rendrait oppressant, collé au cadre sur les quatre côtés. Le défaut du
 * noyau reste 6 %, c'est ici l'exception qui est motivée.
 *
 * ⚠️ Sans ce zéro, la consigne est **hors d'atteinte** : `computeFitWhole` plafonne le fit à
 * `1 − padding`, donc même `ESPECES_RADIAL_MARGINS` à 0 laisserait 3 % de vide en haut et en bas.
 */
const RADIAL_FIT_PADDING = 0

export default function RadialTreeRepresentation({
  source,
  activeSelection,
  onFilterNode,
  onNavigateSpecies: _onNavigateSpecies, // câblé no-op : les espèces sont des points terminaux, pas des liens
  onHover,
}: RepresentationProps) {
  const prefersReducedMotion = usePrefersReducedMotion()
  // Story 26-15 — plafond de zoom du tenant (`representations_config.{repr}.max_zoom`), via le
  // Context dédié : décalque de `useRadialDepth`. Hors provider ⇒ défaut de la représentation.
  const maxZoom = useMaxZoom('radial')
  const minZoom = useMinZoom()
  const ramp = useChartRamp()
  // Story `backlog-arbre-couleurs-3` (D3-8) : réglages de couleur de l'arbre, posés par le layout.
  const reglages = useReglagesArbre()
  // `useChartRenderMode()` rend `{ mode }` (défaut `'dashboard'` hors Provider), jamais la chaîne nue.
  const { mode } = useChartRenderMode()
  const margin = useMemo(() => resolveMargin(ESPECES_RADIAL_MARGINS, mode), [mode])
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 })
  /**
   * Story `backlog-pilule-zoom-encre-et-parite-zoomables` (AC5) — **API impérative du viewport, la
   * pièce qui manquait à la Couronne.**
   *
   * ⚠️ Elle montait un `PanZoomViewport` depuis 26-11 **sans `controlsRef`** : on pouvait donc zoomer
   * et paner jusqu'à se perdre, sans aucun retour au cadre. Une repr qu'on peut zoomer sans pouvoir
   * la recadrer est un piège — et l'absence ne faisait aucun bruit.
   *
   * ⚠️ **`reset()` recadre la VUE et ne touche PAS la racine** : le retour de NIVEAU est le fil
   * d'Ariane PRINCIPAL de la page, la pilule ne défait jamais un re-root.
   */
  const controlsRef = useRef<PanZoomControls | null>(null)

  /**
   * Rang SOUHAITÉ par le tenant, via le Context dédié (D4) — pas une prop du contrat, pas une
   * lecture DB côté client. Le CLAMP, lui, se fait ici : seul le rendu connaît la taille réelle du
   * catalogue de cette instance, et *« la base grossit APRÈS le réglage »*.
   */
  const depthSouhaitee = useRadialDepth()

  // DATA-ADAPTER partagé : MÊME hiérarchie que l'Arbre, la table, l'Empilement et le Rayonnement.
  const root = useMemo(() => {
    // Story `backlog-filtres-especes-10` : `arbreDeSource`, seule porte vers l'arbre (annoté sous
    // filtre, élagué en mode retirer). Jamais `buildTaxoTree(source…)` en direct : le filtrage
    // n'y entrerait pas, sans erreur.
    const r = arbreDeSource(source)
    if (r) computeAggregates(r)
    return r
  }, [source])

  const baseLevel = useMemo(
    () => RADIAL_DEPTH_LEVEL[resolveRadialDepth(depthSouhaitee, measureSkeletons(root))],
    [depthSouhaitee, root]
  )

  /**
   * Story `backlog-especes-vue-derivee-du-filtre-2` (C1) : la racine de la vue vit à la PAGE et
   * arrive par le contexte, déjà contrainte par le filtre (`racineEffective`). La Couronne n'a rien
   * à re-dériver, elle l'applique. Toujours pas de Zustand ici (lint-guard P1/INV-A).
   *
   * ⛔ Plus de `useOpenPathUrl` : la Couronne était la seule représentation à écrire son état de vue
   * dans l'URL (`?open=`, 26-11), et c'est ce qui la faisait vivre sous une autre règle que les
   * deux autres. La page LIT encore un ancien `?open=`, une fois, pour les liens déjà partagés.
   */
  const { racineVue, onZoomNode } = useTreeViewSignals()

  /**
   * La vue montée. Deux régimes :
   *  · **globale** (`racineVue` nulle) : la profondeur TENANT, clampée (913 nœuds sur une base réelle) ;
   *  · **zoomée** : le sous-arbre de la racine, seul, à la profondeur décidée par le budget (C2).
   *
   * ⚠️ Chemin introuvable ou racine sans enfant ⇒ `vueZoomee` rend `racine: null` et l'on retombe
   * sur la vue globale, sans erreur ni écran vide.
   */
  /**
   * Story `backlog-filtres-especes-10` (gate visuel du 2026-10-02) : en mode retirer, faute de
   * racine posée par la page, la vue s'ouvre sur la **racine implicite** (premier nœud qui se
   * ramifie sous la sélection), exactement comme après un double clic, sans poser de filtre. Une
   * racine posée (double clic, panneau) l'emporte toujours.
   */
  const cheminImplicite = useMemo(() => {
    const chaine = source.filtrage?.mode === 'retirer' ? racineImplicite(root) : null
    return chaine ? chaine.map((n) => n.name).join(PATH_SEPARATOR) : null
  }, [root, source.filtrage])
  const zoom = useMemo(
    () => vueZoomee(root, cheminDepuisCoord(root, racineVue) ?? cheminImplicite),
    [root, racineVue, cheminImplicite]
  )
  /** Chemin de la racine EFFECTIVEMENT dessinée (`null` = vue globale). */
  const chemin = zoom.racine?.path ?? null
  const vue = useMemo<RadialViewSpec>(() => ({ baseLevel, racine: zoom.racine }), [baseLevel, zoom])

  // Story `backlog-couronne-labels-1` : les chaînes d'enfants uniques se replient sur la vue MONTÉE,
  // jamais avant (le montage, la profondeur tenant et les couleurs se décident sur l'arbre complet).
  const tree = useMemo(() => replierChaines(buildRadialTree(root, vue, reglages)), [root, vue, reglages])

  /**
   * D3 : **la racine de la vue n'est pas estompée, et elle n'estompe rien.** Recopié de
   * `SunburstRepresentation.tsx` (même raison, même garde) : après un double clic le taxon filtré
   * EST la racine ; actif, il laisserait tout le reste du dessin à `DIMMED_OPACITY`.
   */
  const selectionDessin = memeNoeud(activeSelection, racineVue) ? null : activeSelection
  /**
   * Revue du 2026-09-29 (story 1, AC5 amendé), recopié de `SunburstRepresentation.tsx` : en vue
   * ZOOMÉE, retirer le filtre de l'actif le fait remonter sur la racine de vue au lieu de le vider,
   * sinon le dessin change sous le pointeur entre les deux clics d'un double clic. Vue globale :
   * `racineVue` vaut `null`, le toggle est inchangé.
   */
  const onFilterDessin = useCallback(
    (coord: SupraCoord | null) => onFilterNode(coord ?? racineVue),
    [onFilterNode, racineVue]
  )

  // Mesure du container (pas de `ResponsiveWrapper` Nivo : SVG hand-rollé qui se dimensionne à sa
  // boîte). Identique à `SunburstRepresentation` — jsdom ne fournit ni `clientWidth` ni `ResizeObserver`.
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

  /**
   * Story `backlog-couronne-labels-4` (D4-1, D4-2) : **le rayon qui ne coupe aucun nom à la position
   * de base.** Le layout au rayon 1 donne les angles et les `ρ` (ils ne dépendent pas du rayon), la
   * borne fermée en déduit `R`, puis le layout est posé au rayon `R`. La place au cadre de chaque
   * libellé de frange devient sa course de base (`courseFrangeBase`) : sous le plancher, le nom
   * s'abrège ou se masque, jamais il n'est coupé.
   *
   * ⛔ On réduit le RAYON, jamais l'échelle (D4-3) : `contentWidth/Height` restent la boîte,
   * `RADIAL_FIT_PADDING` reste 0, le fit vaut 1 et le plafond de zoom du tenant garde son sens.
   *
   * ⚠️ `R` ne dépend que de la vue DESSINÉE (D4-5) : en mode `atténuer`, un changement de filtre
   * garde les nœuds, donc `R` ; la `resetKey` n'en dépend de toute façon pas.
   */
  const cadrage = useMemo(() => {
    const cadre = {
      innerW: Math.max(size.width - margin.left - margin.right, 0),
      innerH: Math.max(size.height - margin.top - margin.bottom, 0),
    }
    const police = COURONNE_POLICE_ECRAN.frange
    const opts = { demiHalo: haloEcranPx(police) / 2 }
    const candidats = candidatsFrange(radialTreeLayout<RadialDatum>(tree, 1).nodes, police, LABEL_RUN)
    const { rayon } = rayonSansCoupure(candidats, cadre, opts)
    const courses = new Map<string, number>()
    for (const c of candidats) courses.set(c.id, Math.min(LABEL_RUN, placeAuCadre(c, rayon, cadre, opts)))
    return { rayon, courses }
  }, [tree, size, margin])

  const layout = useMemo(() => radialTreeLayout<RadialDatum>(tree, cadrage.rayon), [tree, cadrage.rayon])

  const { tooltip, positionTooltip, clearTooltip } = useOverlayTooltip<RadialDatum>()

  /**
   * Double-clic sur un nœud forable (gate dans `RadialTreeChart`, `estForableCouronne`) :
   * **sélectionne ET explore**, la page pose le filtre ET la racine de zoom (M3).
   *
   * ⚠️ **Le tooltip est purgé AVEC le re-root** (code-review 26-7, miroir de l'Empilement) : le
   * nœud double-cliqué change de place sans `mouseleave`, et le tooltip d'avant resterait affiché.
   * ⚠️ Le double-clic reste sur le DOUBLE-clic et le simple clic sur le FILTRE (parité de contrat
   * avec la table, l'Empilement et le Rayonnement, verrouillée par le test paramétrique).
   */
  const handleDrill = useCallback(
    (node: RadialDatum) => {
      clearTooltip()
      if (node.coord) onZoomNode(node.coord)
    },
    [clearTooltip, onZoomNode]
  )

  // Survol : (1) émet le contract `onHover(coord)` (highlight cross-repr), (2) positionne le
  // tooltip overlay local. `null` en sortie efface les deux. Une ESPÈCE (coord nulle) n'émet PAS de
  // hover contract — le canal ne transporte que des coordonnées, et elle n'en a pas.
  const handleHoverNode = useCallback(
    (node: RadialDatum | null, clientX: number, clientY: number) => {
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
        rang={tooltip.node.coord?.rang ?? 'famille'}
        isUnknown={tooltip.node.isUnknown}
        count={tooltip.node.value}
        comptes={libelleComptesNoeud(tooltip.node)}
        groupe={tooltip.node.coord ? source.groupeParNoeud?.get(partitionNodeId(tooltip.node.coord)) : undefined}
        color={colorForNode(tooltip.node, ramp, 'fill', reglages)}
        // Story `backlog-couronne-labels-1` (D1-4) : les rangs que le repli a absorbés, puis le nœud.
        chemin={
          tooltip.node.chaine?.length
            ? [...tooltip.node.chaine, tooltip.node]
                .map((m) => libelleNoeudTaxo(m.name, m.coord?.rang ?? null, m.isUnknown))
                .join(' › ')
            : undefined
        }
        hint={
          // Story `backlog-filtres-especes-10` (AC6) : un nœud éteint ne promet aucun geste.
          etatNoeud(tooltip.node) === 'eteint'
            ? NOEUD_ETEINT_TOOLTIP
            : // AC13 : l'affordance est PARLÉE, pas seulement dessinée. Le nœud dit ce qu'un double-clic
              // fera, AVANT le clic, et il dit la vérité : même prédicat que le gate du double clic
              // (`estForableCouronne`), même fonction que celle qui décide la profondeur (`seraTronque`).
              // Aucune ligne sur une famille, sur « Inconnu », ni sur le nœud déjà centré.
              // ⚠️ Story `backlog-couronne-labels-1` : le centre est la racine du DESSIN (`tree`), qui
              // n'est plus forcément la racine de vue (`chemin`, nul en vue globale) : sur une instance
              // mono-règne, le repli centre le premier taxon qui se ramifie. Même test que le gate du
              // double clic (`depth === 0` dans `RadialTreeChart`).
              !estForableCouronne(tooltip.node, tooltip.node.id === tree?.id)
              ? undefined
              : seraTronque(tooltip.node.subtreeSize)
                ? GESTE_DRILL_TRONQUE_TOOLTIP
                : GESTE_DRILL_TOOLTIP
        }
      />
    </div>
  ) : null

  return (
    <DashboardErrorBoundary statKey="radialEspece">
      <RepresentationFrame minHeight={RADIAL_MIN_HEIGHT} containerRef={containerRef} overlay={tooltipOverlay}>
        {/* Pan/zoom : MÊME viewport que l'Arbre, l'Empilement et le Rayonnement (defork
            improve-once-benefit-both).

            ⛔⛔ **DÉCISION INVERSÉE le 2026-09-29 (`backlog-especes-vue-derivee-du-filtre-2`, M6) :
            la racine de la vue est de RETOUR dans la `resetKey`.** Le dépliage de la Couronne en
            avait été retiré le 2026-08-04 (« je ne veux aucun mouvement ») : zoomé à ×7,24, un
            double-clic renvoyait le visiteur au cadrage plein à chaque dépliage. Ce n'est plus vrai :
            le simple clic ne change plus la racine (M1), il ne fait donc plus bouger le cadrage.
            Seuls le double clic, le clic sur un ancêtre du fil principal et le vidage du filtre
            changent la racine, et ce sont des gestes de NAVIGATION : le visiteur change de sujet, un
            cadrage hérité du sujet précédent le laisserait devant un fragment. Même décision, même
            date, que `SunburstRepresentation.tsx`. ⛔ Ne pas « réparer » en retirant la racine sur la
            foi du commentaire d'août : c'est la décision du 2026-09-24.

            ⚠️ La moitié du verrou d'août reste vraie et reste gardée : tant que la racine ne change
            pas (simple clic, changement de filtre sous la même racine), le cadrage ne bouge pas.
            `size` reste aussi dans la clé (un resize doit re-cadrer). La pilule « Recadrer »
            (`reset()`) demeure le retour volontaire au cadre. Garde-fous :
            `__tests__/cadrageImmobileDrill.test.tsx` et `RadialTreeRepresentation.cadrageStable.test.tsx`.

            ⛔⛔ **`vue.baseLevel` en avait été retiré avant (26-11quinquies), et il reste DEHORS.** Il
            avait l'air d'un réglage constant ; c'en est un **clampé par la taille des données**
            (`resolveRadialDepth`, budget `MAX_MOUNTED_NODES`). Filtrer réduit l'arbre ⇒ un rang plus
            profond redevient admissible ⇒ `baseLevel` change ⇒ re-fit. Concrètement : **chaque clic
            de cross-filter dézoomait le dessin au cadrage plein**, écrasant la position de
            l'utilisateur. *« C'est à l'utilisateur de se balader s'il le souhaite. »*

            ⚠️ Le retrait ne coûte aucun cas légitime : le rang souhaité vient d'un Context alimenté
            côté SERVEUR (`RadialDepthProvider`) — le changer côté admin implique un rechargement,
            donc un remontage, donc un fit initial. En session, le seul moteur de variation de
            `baseLevel` était ce clamp.

            ⚠️ Et il n'apportait rien géométriquement : le CONTENU du viewport est la boîte
            (`contentWidth/Height = size`), jamais les données ⇒ le cadrage optimal est le même à
            tous les `baseLevel`. Depuis `backlog-couronne-labels-4`, le RAYON dépend des noms de
            frange (`cadrage`), mais il se règle à l'intérieur de la boîte, sans toucher au fit (D4-3).
            C'est ce qui distingue la Couronne de l'Arbre, dont le `contentWidth` est dérivé des
            données et pour qui un re-fit sur contenu a un sens. */}
        {/* Story `backlog-pilule-zoom-encre-et-parite-zoomables` (AC5) — la Couronne rejoint les
            quatre autres reprs zoomables : même facteur commun, même pilule, même endroit. */}
        <RepresentationZoomAffordance repr="radial" controlsRef={controlsRef}>
          {(zoomProbe) => (
            <PanZoomViewport
              contentWidth={size.width}
              contentHeight={size.height}
              resetKey={`${size.width}x${size.height}:${chemin ?? 'racine'}`}
              maxZoom={maxZoom}
              minZoom={minZoom}
              fitPadding={RADIAL_FIT_PADDING}
              ariaLabel="Couronne de l'arbre du vivant — glisser pour déplacer, molette pour zoomer"
              controlsRef={controlsRef}
            >
              {zoomProbe}
              <RadialTreeChart
                layout={layout}
                courseFrangeBase={cadrage.courses}
                onDrillNode={handleDrill}
                width={size.width}
                height={size.height}
                margin={margin}
                activeSelection={selectionDessin}
                onFilterNode={onFilterDessin}
                onHoverNode={handleHoverNode}
                reducedMotion={prefersReducedMotion}
                ramp={ramp}
                reglages={reglages}
              />
            </PanZoomViewport>
          )}
        </RepresentationZoomAffordance>
        {/* Story `backlog-especes-vue-derivee-du-filtre-2` : amorce des gestes, HORS du viewport,
            comme les deux autres reprs à drill (le chip dit « Double-clic sur un groupe pour
            l'explorer », désormais vrai ici). Le fil d'Ariane secondaire a été RETIRÉ (M7) : un
            seul fil, le principal de la page. */}
        <RepresentationGestureHint suppressed={racineVue !== null} />
      </RepresentationFrame>
    </DashboardErrorBoundary>
  )
}
