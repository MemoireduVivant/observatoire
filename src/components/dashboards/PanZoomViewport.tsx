// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { createContext, useEffect, useLayoutEffect, useMemo } from 'react'
import { usePanZoom, type FocusBox, type FocusFraming } from '@/hooks/usePanZoom'
import { quantizeScale } from '@/lib/panZoomMath'
import { ATTR_RACINE_CURSEUR } from '@/lib/charts/curseurGraphique'

/**
 * Story prep-postEpic10-2 (T1) — viewport pan/zoom **présentationnel**, enveloppe
 * un contenu de taille naturelle (`contentWidth × contentHeight`) et applique un
 * `transform: translate scale` CSS (GPU — ne re-render PAS le contenu Nivo pendant
 * le zoom : `children` est passé en prop, donc référentiellement stable tant que le
 * parent ne re-render pas). Isolé de toute logique territoire/espèce → **réutilisable
 * tel quel par une future page `/arbre` plein écran** (ex-Epic 11, dissous 2026-06-05).
 *
 * Le `scale` courant (quantifié pour limiter les re-renders) est exposé via
 * `PanZoomScaleContext` : seuls les consommateurs (les labels de l'arbre, D4) se
 * re-rendent aux franchissements de pas, pas l'ensemble du SVG.
 *
 * Story prep-postEpic10-3 (focus-map) : expose en plus
 * - `overlay` — un nœud rendu **hors du `transform`** (sœur du contenu scalé) pour un
 *   tooltip à **taille constante** quel que soit le zoom (R5) ;
 * - `controlsRef` — API impérative (`focusOnBox` pour la reposition AC2, `reset`
 *   fit-whole, `getViewportRect` pour positionner l'overlay au curseur) ;
 * - `onScaleChange` — le scale quantifié remonté au parent pour piloter le LOD (T3).
 */

/**
 * Scale courant (quantifié) exposé aux labels pour le seuil de visibilité (D4).
 *
 * ⛔ **Story 26-8 (D3) — LA VALEUR PUBLIÉE ICI EST INTOUCHABLE.** Elle répond à la question
 * *« de combien dois-je diviser ma police ? »* : c'est un usage GÉOMÉTRIQUE qui EXIGE l'absolu
 * (`PartitionChart`/`SunburstChart` contre-scalent par `fit.fontScreen / scale`). Elle porte en
 * outre les seuils absolus de l'Arbre, calibrés par une décision datée du porteur (cadrage focus à
 * échelle FIXE 1,1 — story 10-3 AC2 v9). La déplacer casserait les deux d'un coup, et **en silence** :
 * des labels qui disparaissent, rien de rouge. Pour « à quel point l'utilisateur a-t-il zoomé ? »,
 * lire `PanZoomZoomContext` ci-dessous — les deux coexistent EXPRÈS.
 */
export const PanZoomScaleContext = createContext<number>(1)

/**
 * Story 26-8 (D3) — zoom **RELATIF AU FIT** (`z = scale / fitScale`, quantifié), second contexte
 * AJOUTÉ à côté du scale absolu. `z = 1` ⇔ « je vois tout le dessin », `z = 2` ⇔ « j'ai zoomé ×2 par
 * rapport à ça », **quelle que soit la représentation**.
 *
 * Pourquoi un ratio et pas le scale absolu : le `contentWidth` passé au viewport n'a pas la même
 * NATURE d'une repr à l'autre — boîte du viewport pour l'Empilement/Rayonnement (fit ≈ 0,94), taille
 * dérivée des DONNÉES pour l'Arbre (fit 0,15 à ~0,5 selon le tenant et le filtre). Un seuil absolu
 * (« les familles à partir de 1,0 ») y signifie « au fit » pour l'un et « à 5× le fit » pour l'autre :
 * le même nombre décrit deux gestes opposés.
 *
 * ⚠️ **Défaut `null`, JAMAIS `1`** : `null` = « hors viewport / pas de mesure ⇒ pas de LOD ⇒ on ne
 * masque rien ». Même patron que `labelVisibleAtZoom(undefined) → true`. Un défaut à `1` masquerait
 * les niveaux profonds de tout composant monté hors viewport — à commencer par les tests de fit
 * existants, qui sont exactement le contrôle de ce choix (26-8 D6).
 */
export const PanZoomZoomContext = createContext<number | null>(null)

/** API impérative du viewport (Story 10-3) — remplie dans `controlsRef`. */
export interface PanZoomControls {
  /** Reposition « glisse à gauche » d'une boîte (coords contenu) — AC2. */
  focusOnBox: (box: FocusBox, opts?: { leftFraction?: number; padding?: number }) => void
  /** Reposition « parent à gauche, zoom constant, focus centré » (coords contenu) — AC2 v2. */
  focusOnFrame: (
    anchorX: number,
    centerY: number,
    width: number,
    opts?: { leftFraction?: number; padding?: number }
  ) => void
  /** Place un point contenu à une ancre écran fixe, à scale fixe — AC2 v3. */
  focusOnContentPoint: (cx: number, cy: number, opts: { anchorXFraction: number; scale: number }) => void
  /** Place un nœud (mesuré au DOM, centre écran) à l'ancre fixe — AC2 v3 (déterministe). */
  frameNodeElement: (
    screenCenterX: number,
    screenCenterY: number,
    opts: { anchorXFraction: number; scale: number }
  ) => void
  /** Reset fit-whole (cadre tout l'arbre) — R2. */
  reset: () => void
  /** Rect du viewport (pour convertir un curseur écran → coords overlay). */
  getViewportRect: () => DOMRect | null
}

interface PanZoomViewportProps {
  contentWidth: number
  contentHeight: number
  /** Changement ⇒ reset **fit-whole** (montage/reset focus). */
  resetKey?: string | number
  minScale?: number
  /**
   * Story 26-14 — **plafond de zoom en MULTIPLES DU FIT** (`z = scale / fitScale`, l'unité du badge
   * de `RepresentationZoomCluster`). Forwardé tel quel à `usePanZoom`, qui le convertit en plafond
   * absolu **à chaque cycle** — cf. `UsePanZoomOptions.maxZoom`.
   *
   * ⛔ **Remplace l'ancienne prop absolue `maxScale`.** Les valeurs viennent de `resolveMaxZoom(repr)`
   * (`@/lib/especes/zoomLimits`) — **jamais un littéral au call-site** (AC-5), sans quoi le réglage de
   * 26-15 aurait à retrouver sept chiffres épars.
   *
   * ⚠️ **CORRECTION 2026-07-30 (code review)** : cette ligne disait « morte : déclarée, jamais passée ».
   * C'était faux — `RadialTreeRepresentation` la passait (`maxScale={RADIAL_MAX_SCALE}`, `= 8`). Détail
   * de l'histoire et de sa conséquence : `UsePanZoomOptions.maxZoom`.
   */
  maxZoom?: number
  /**
   * Story `backlog-arbre-vivant-plancher-dezoom` — **plancher de recul en MULTIPLES DU FIT**, forwardé
   * tel quel à `usePanZoom` ; il ne borne que la molette et le pincement. Valeur issue de
   * `useMinZoom()`, jamais d'un littéral au call-site. Détail : `UsePanZoomOptions.minZoom`.
   */
  minZoom?: number
  /**
   * Gouttière du cadrage fit-whole (fraction du viewport). Défaut `DEFAULT_FIT_PADDING` = 6 %.
   * `0` ⇒ le contenu touche les bords. Réservé aux reprs dont le contenu est INSCRIT dans sa boîte
   * (un disque) et non à celles qui la remplissent déjà. Voir `UsePanZoomOptions.fitPadding`.
   */
  fitPadding?: number
  /** Étiquette accessible du conteneur scrollable/zoomable. */
  ariaLabel?: string
  /** Story 10-3 (R5) — overlay rendu HORS du `transform` (tooltip taille constante). */
  overlay?: React.ReactNode
  /** Story 10-3 — API impérative (reposition focus / reset / rect viewport). */
  controlsRef?: React.MutableRefObject<PanZoomControls | null>
  /** Story 10-3 (T3) — scale quantifié remonté au parent (pilotage LOD). */
  onScaleChange?: (scale: number) => void
  /**
   * Story 10-3 (AC2 v8) — cadrage hybride (coords contenu) du nœud focalisé : point + taille
   * d'éventail → échelle `min(focusScale, fit)`, centrage Y, ancrage gauche. `null` ⇒
   * fit-whole. Stable (mémoïsé) hors changement de focus pour ne pas gêner le pan.
   */
  focusFraming?: FocusFraming | null
  children: React.ReactNode
}

export default function PanZoomViewport({
  contentWidth,
  contentHeight,
  resetKey,
  minScale,
  maxZoom,
  minZoom,
  fitPadding,
  ariaLabel,
  overlay,
  controlsRef,
  onScaleChange,
  focusFraming,
  children,
}: PanZoomViewportProps) {
  const {
    viewportRef,
    state,
    isDragging,
    reset,
    focusOnBox,
    focusOnFrame,
    focusOnContentPoint,
    frameNodeElement,
    pointerHandlers,
    onClickCapture,
    transition,
    fitScale,
  } = usePanZoom({
    contentWidth,
    contentHeight,
    resetKey,
    minScale,
    maxZoom,
    minZoom,
    fitPadding,
    focusFraming,
  })

  const quantized = useMemo(() => quantizeScale(state.scale), [state.scale])

  // Story 26-8 (T2/AC-8g) — zoom RELATIF au fit, quantifié comme son homologue absolu (mêmes pas ⇒
  // mêmes franchissements, donc pas de re-render supplémentaire). `null` tant que le viewport n'est
  // pas mesuré : aucune décision de révélation ne se prend sur une absence de mesure.
  const zoomRatio = useMemo(
    () => (fitScale && fitScale > 0 ? quantizeScale(state.scale / fitScale) : null),
    [state.scale, fitScale]
  )

  // Story 10-3 — remplit l'API impérative exposée au parent (reposition/reset/rect).
  // `useLayoutEffect` (pas `useEffect`) : les effets de layout s'exécutent enfants→parents
  // DANS la phase de commit ; ainsi `controlsRef.current` est garni AVANT que l'effet de
  // reposition du parent (`TreeTaxonomique`, lui aussi layout-effect) ne s'exécute — sinon
  // la toute première interaction lisait `api === null` et la reposition était sautée.
  useLayoutEffect(() => {
    if (!controlsRef) return
    controlsRef.current = {
      focusOnBox,
      focusOnFrame,
      focusOnContentPoint,
      frameNodeElement,
      reset,
      getViewportRect: () => viewportRef.current?.getBoundingClientRect() ?? null,
    }
    return () => {
      controlsRef.current = null
    }
  }, [controlsRef, focusOnBox, focusOnFrame, focusOnContentPoint, frameNodeElement, reset, viewportRef])

  // Story 10-3 (T3) — remonte le scale quantifié (pilote la profondeur LOD du focus).
  useEffect(() => {
    onScaleChange?.(quantized)
  }, [onScaleChange, quantized])

  return (
    <div
      ref={viewportRef}
      /* Story 28-1.2 (D4) — `data-panzoom-viewport` : ATTRIBUT DE CONTRAT, pas un crochet de test.
         Ce qu'il promet, et c'est la seule chose qu'il promet : « cette région est
         DÉPLAÇABLE par le visiteur, donc le contenu que son `overflow-hidden` clippe
         reste ATTEIGNABLE — un doigt le ramène ». Le détecteur de débordement mobile
         (`e2e/mobile/_fixtures/overflow.ts`, filtre E4) s'appuie dessus pour exempter
         les DESCENDANTS de cette région, jamais la région elle-même : un viewport qui
         sort de la page reste un vrai défaut.
         ⛔ `getBoundingClientRect()` ignore le clippage : sans cet attribut, un label de
         frange de la Couronne — posé HORS de la boîte du `<svg>` par décision 26-11ter —
         est compté comme un débordement de page alors qu'aucun pixel n'est peint hors du
         cadre et que le document ne défile pas.
         ⛔ ÉMETTEUR UNIQUE, verrouillé par `__tests__/panzoomViewportContrat.test.ts` :
         un second émetteur exempterait du détecteur une région que le visiteur ne peut
         PAS déplacer, et cet échec-là est muet. Valve `panzoom-viewport-exempt: <raison>`. */
      data-panzoom-viewport=""
      className="relative w-full h-full overflow-hidden touch-none select-none"
      style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
      aria-label={ariaLabel}
      onClickCapture={onClickCapture}
      {...pointerHandlers}
    >
      <div
        // Racine du curseur des nœuds (backlog-cliquables-4) : sous le `grab` du viewport, pour qu'un
        // nœud cliquable montre la main par-dessus.
        {...{ [ATTR_RACINE_CURSEUR]: '' }}
        style={{
          width: contentWidth,
          height: contentHeight,
          transform: `translate(${state.tx}px, ${state.ty}px) scale(${state.scale})`,
          transformOrigin: '0 0',
          transition,
        }}
      >
        <PanZoomScaleContext.Provider value={quantized}>
          <PanZoomZoomContext.Provider value={zoomRatio}>{children}</PanZoomZoomContext.Provider>
        </PanZoomScaleContext.Provider>
      </div>
      {/* R5 — overlay sœur du contenu scalé : HORS du `transform` ⇒ taille constante. */}
      {overlay}
    </div>
  )
}
