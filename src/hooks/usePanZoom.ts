// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'
import {
  DEFAULT_DRAG_THRESHOLD_PX,
  DEFAULT_FIT_PADDING,
  DEFAULT_MAX_SCALE,
  DEFAULT_MIN_SCALE,
  clampScale,
  computeFitWhole,
  computeFocusFrameTransform,
  computeFocusTransform,
  constrainPan,
  isClickGesture,
  pinchTransform,
  zoomAtPoint,
  type PanZoomState,
  type Pt,
} from '@/lib/panZoomMath'
// Story 26-14 — conversion « multiple du fit » → plafond absolu. Fonction PURE de 3 lignes : le hook
// n'importe QUE la conversion, jamais `RepresentationId` ni la table des défauts (il reste réutilisable
// hors `/especes`, et c'est le call-site qui sait de quelle représentation il s'agit).
import { maxScaleFor, minScaleFor } from '@/lib/especes/zoomLimits'

/**
 * Story prep-postEpic10-2 (T1, D1 = wrapper maison) — hook pan/zoom **isolé** et
 * **réutilisable par une future page `/arbre` plein écran** (ex-Epic 11, dissous 2026-06-05). Aucune dépendance externe : `wheel` natif (non passif,
 * pour `preventDefault`) + Pointer Events + `transform` CSS appliqué par le composant.
 *
 * - molette = zoom centré curseur (borné `[minScale, maxScale]`) ;
 * - glisser = pan, contraint aux limites de l'arbre (pas de dérive infinie) ;
 * - **clic ≠ drag** : un `pointerup` sans déplacement (≤ seuil px) reste un clic
 *   (propagé au nœud Nivo) ; au-delà c'est un pan et le clic suivant est **avalé**
 *   en capture (pas de drill parasite) ;
 * - `resetKey` change ⇒ **fit-whole** (R2, montage/reset — cadre tout l'arbre, pas
 *   de sur-zoom) ;
 * - `focusOnBox(box)` (Story 10-3, AC2) ⇒ reposition programmatique « glisse à
 *   gauche » d'un sous-arbre focus, transition gatée `prefers-reduced-motion` ; le
 *   pan/zoom manuel reste possible **après** (R3, `constrainPan` déverrouillé) ;
 * - transitions de zoom gatées par `usePrefersReducedMotion()` (AC4).
 */

export interface UsePanZoomOptions {
  contentWidth: number
  contentHeight: number
  minScale?: number
  /**
   * Story 26-14 — **plafond de zoom exprimé en MULTIPLES DU FIT** (`z = scale / fitScale`), et non en
   * scale absolu. Le hook le convertit lui-même en plafond absolu, **à chaque cycle**, parce qu'il
   * est le seul à connaître la mesure du viewport (cf. `effectiveMaxScale` plus bas).
   *
   * ⛔ **Il a REMPLACÉ `maxScale`, il ne s'y ajoute pas.** Garder les deux aurait laissé cohabiter deux
   * unités pour la même grandeur, libres de diverger en silence : un call-site posant `maxScale={8}`
   * sur une surface au fit `0,94` croyait plafonner à « ×8 » et plafonnait à « ×8,5 ». Une seule unité,
   * celle que l'utilisateur lit sur son badge.
   *
   * ⚠️ **CORRECTION 2026-07-30 (code review) — la prop absolue n'était PAS morte.** La story 26-14 a
   * affirmé, en quatre endroits, qu'elle était « déclarée, jamais passée par aucun call-site », et en a
   * tiré « la remplacer ne casse aucun appelant ». C'est faux : `RadialTreeRepresentation` passait
   * `maxScale={RADIAL_MAX_SCALE}` (`= 8`) avant le remplacement — le `deferred-work.md` de la story
   * elle-même le sait (« son plafond est inchangé : `×8` relatif ≡ son ancien `8` absolu »). Le
   * remplacement A donc bien touché un appelant ; il se trouve qu'il est **iso-comportement pour lui**,
   * parce que la Couronne règle `fitPadding = 0` et que son contenu est la boîte du viewport, donc son
   * fit vaut ~1. Le résultat est bon, la justification écrite ne l'était pas — et un futur développeur qui
   * lirait « aucun call-site n'a jamais posé de plafond absolu » en conclurait le contraire de
   * l'histoire réelle, juste au moment où 26-15 vient poser une source de valeurs.
   *
   * ⚠️ **Absent ⇒ comportement d'AVANT la story** (plafond absolu `DEFAULT_MAX_SCALE`). Le hook reste
   * réutilisable hors `/especes` (future page `/arbre` plein écran) : sans plafond relatif fourni, il
   * n'invente pas d'unité et ne connaît pas `RepresentationId`. Les 5 représentations à viewport, elles,
   * le passent TOUTES — garde statique dans `plafondZoomRelatif2614.test.ts` (AC-5).
   */
  maxZoom?: number
  /**
   * Story `backlog-arbre-vivant-plancher-dezoom` — **plancher de recul en MULTIPLES DU FIT**, même
   * unité que `maxZoom` (celle du badge). Le hook le convertit en plancher absolu à chaque cycle
   * (`effectiveMinScale`, plus bas).
   *
   * ⛔ **Il ne borne QUE les deux gestes du visiteur** (molette, pincement). L'état de démarrage, le
   * fit, `reset`, les cadrages `focusOn*` et le clamp du `state` retourné gardent le plancher absolu
   * `minScale` (D3) : le fit ne peut pas dériver d'un plancher qui dérive de lui, et le cadrage focus
   * de l'Arbre à échelle fixe `1,1` serait relevé en silence sur une petite base.
   *
   * ⛔ **Distinct de `minScale`, exprès** : passer `minScale={…}` pour obtenir l'effet relèverait les
   * trois rôles du plancher absolu d'un coup.
   *
   * ⚠️ **Absent ⇒ comportement d'AVANT la story**, au bit près : le hook reste réutilisable hors de
   * l'arbre du vivant sans inventer d'unité.
   */
  minZoom?: number
  /**
   * Gouttière du cadrage **fit-whole**, en fraction du viewport (`0.06` = 3 % de chaque côté).
   * Transmis tel quel à `computeFitWhole`, dont il était jusqu'ici le défaut privé.
   *
   * ⭐ **Exposé pour la Couronne (revue navigateur 26-11bis), défaut INCHANGÉ pour tout le reste.**
   * Une représentation dont le contenu est un **disque** ne peut pas atteindre les bords du cadre
   * par les marges seules : `computeFitWhole` plafonne le fit à `1 − padding`, donc même à marges
   * nulles le dessin s'arrête à 94 % de la hauteur. Le padding est le SEUL levier au-delà — et il
   * n'a de sens de le retirer que là où le contenu est déjà inscrit dans sa boîte (un pavage
   * rectangulaire collé aux bords, lui, deviendrait oppressant).
   *
   * ⛔ Ne pas le confondre avec le `padding` de `focusOnBox`/`computeFocusTransform`, qui cadre un
   * SOUS-ARBRE et vit dans une autre unité de raisonnement.
   */
  fitPadding?: number
  /** Changement de valeur ⇒ reset **fit-whole** (montage initial, reset focus). */
  resetKey?: string | number
  dragThresholdPx?: number
  /**
   * Story 10-3 (AC2 v9) — cadrage piloté par les données. `cx,cy` = point du nœud focus
   * (centré en Y, ancré à `focusAnchorX` → lignée visible à gauche) ; `w,h` = taille de son
   * éventail (informatif ; l'échelle reste FIXE `focusScale`, l'éventail dépasse au besoin et
   * se parcourt au pan). `null` ⇒ fit-whole. Appliqué dans un effet dépendant AUSSI de la
   * taille viewport → jamais d'échec silencieux, et ne combat pas le pan (référence stable
   * hors changement de focus, mémoïsée côté parent).
   */
  focusFraming?: FocusFraming | null
  /** Échelle FIXE du cadrage focus (même zoom pour tous les taxons). */
  focusScale?: number
  /** Fraction du viewport (depuis la gauche) où placer le nœud focus (lignée à gauche). */
  focusAnchorX?: number
}

/** Cadrage hybride (coords contenu) — voir `computeFocusFraming` (`@/lib/treeReposition`). */
export interface FocusFraming {
  cx: number
  cy: number
  w: number
  h: number
}

/** Boîte (coords contenu) à cadrer/ancrer à gauche par `focusOnBox` (reposition). */
export interface FocusBox {
  x: number
  y: number
  w: number
  h: number
}

export interface PanZoomPointerHandlers {
  onPointerDown: (e: React.PointerEvent) => void
  onPointerMove: (e: React.PointerEvent) => void
  onPointerUp: (e: React.PointerEvent) => void
  onPointerCancel: (e: React.PointerEvent) => void
}

export interface UsePanZoomResult {
  viewportRef: React.RefObject<HTMLDivElement | null>
  state: PanZoomState
  isDragging: boolean
  reset: () => void
  /** Reposition programmatique : cadre `box` et l'ancre à gauche (AC2). No-op si viewport non mesuré. */
  focusOnBox: (box: FocusBox, opts?: { leftFraction?: number; padding?: number }) => void
  /**
   * Reposition « parent à gauche, zoom constant » (AC2 v2) : ancre `anchorX` (parent) à
   * gauche, cadre par la `width` (zoom constant), centre verticalement sur `centerY`
   * (nœud focus). No-op si viewport non mesuré.
   */
  focusOnFrame: (
    anchorX: number,
    centerY: number,
    width: number,
    opts?: { leftFraction?: number; padding?: number }
  ) => void
  /**
   * Story 10-3 (AC2 v3 — zoom/position CONSTANTS) : place le point CONTENU `(cx, cy)` à
   * une **ancre écran fixe** (`anchorXFraction` de la largeur, centré verticalement) à un
   * **scale fixe** → même principe de zoom et de positionnement quel que soit le nœud.
   */
  focusOnContentPoint: (cx: number, cy: number, opts: { anchorXFraction: number; scale: number }) => void
  /**
   * Variante DOM : reçoit le **centre écran** d'un élément (mesuré au DOM réel), le
   * convertit en coords contenu via la transform courante, puis le place à l'ancre fixe.
   * Source de vérité = layout peint (robuste, déterministe). No-op si viewport non mesuré.
   */
  frameNodeElement: (
    screenCenterX: number,
    screenCenterY: number,
    opts: { anchorXFraction: number; scale: number }
  ) => void
  pointerHandlers: PanZoomPointerHandlers
  onClickCapture: (e: React.MouseEvent) => void
  transition: string
  /**
   * Story 26-8 (T2) — échelle à laquelle TOUT le dessin tient dans le cadre (« le fit »), en
   * **LECTURE SEULE**. `null` tant que le viewport n'est pas mesuré (jsdom, premier frame) ou que le
   * contenu est dégénéré. Sert d'unité au zoom RELATIF `z = scale / fitScale` publié par
   * `PanZoomViewport` — le seul repère comparable d'une représentation à l'autre (D2).
   *
   * ⛔ **Ne JAMAIS l'injecter dans un `setState`** : il combattrait le pan et le cadrage focus.
   */
  fitScale: number | null
}

const ZOOM_SENSITIVITY = 0.0015

/** Un doigt (ou une souris) en cours, en coordonnées CLIENT — converties au dernier moment (D7). */
type PointeurSuivi = { x: number; y: number }

/**
 * Story 28-4.1 (D1) — **le prédicat de pincement, nommé UNE seule fois.** Trois call-sites le
 * lisent (`onPointerDown`, `onPointerMove`, `endPointer`) ; deux tests d'appartenance recopiés
 * qui divergent sont le mode d'échec de ce dépôt, et celui-ci ne casserait rien de visible : la
 * vue sauterait seulement, à un endroit qu'aucune trace ne nomme.
 */
function estPincement(pointeurs: Map<number, PointeurSuivi>): boolean {
  return pointeurs.size >= 2
}

/**
 * Story `backlog-arbre-vivant-plancher-dezoom` (D4) — **la borne basse d'un geste de recul, nommée
 * UNE fois** pour ses deux call-sites (molette, pincement).
 *
 * ⛔ **Un geste de recul n'agrandit jamais.** Deux chemins placent légitimement la vue SOUS le
 * plancher relatif : un cadrage focus à échelle fixe plus bas que lui (D3), et une taille de contenu
 * qui fait monter le fit sans recadrer (D5). Borner au seul plancher relatif y ferait ZOOMER un cran
 * de molette vers l'arrière (`clampScale(0,99, 2,25, …) = 2,25`). Avec `min(…, scaleCourant)` : le
 * recul est bloqué, le zoom avant libre, et le premier zoom avant qui franchit le plancher le rend
 * effectif.
 *
 * ⚠️ `plancherAbsolu` (le `minScale` du hook) reste le sol : un geste ne descend jamais sous lui, et
 * un `scaleCourant` non fini retombe sur le plancher relatif plutôt que de propager un `NaN`.
 */
function plancherDuGeste(plancherAbsolu: number, plancherRelatif: number, scaleCourant: number): number {
  const borne = Number.isFinite(scaleCourant) ? Math.min(plancherRelatif, scaleCourant) : plancherRelatif
  return Math.max(plancherAbsolu, borne)
}

/**
 * Échelle FIXE du cadrage focus (story 10-3, AC2 v9 — décision porteur du 2026-06-05 : même zoom pour
 * tous les taxons, l'éventail dépasse au besoin et se parcourt au pan).
 *
 * ⚠️⚠️ **EXPORTÉE en code review (2026-07-30), et ce n'est pas de la cosmétique.** Elle était un
 * littéral de signature (`focusScale = 1.1`), donc invisible depuis les tests : `zoomLimits.test.ts`
 * en RECOPIAIT la valeur pour verrouiller la relation d'AC-8 (« le cadrage focus reste atteignable au
 * fit le plus dense »). Mutation exécutée par la revue : passer ce défaut à `1.5` laissait **39 tests
 * sur 39 au vert** alors que le plafond au fit plancher vaut `0,15 × 8 = 1,2` et rabat désormais le
 * cadrage — exactement l'échec muet que le verrou prétendait empêcher (« sous ×7,34, le clic sur un
 * taxon cesserait de zoomer, et rien ne le dirait »). Un verrou qui recopie sa borne ne verrouille
 * rien : il fige une opinion sur la valeur de l'autre.
 *
 * ⛔ Même remède que celui que 26-14 a appliqué au `4.25` de `suppressionLodRang2613` : la borne se
 * LIT à sa source, elle ne se recopie pas.
 */
export const DEFAULT_FOCUS_SCALE = 1.1

export function usePanZoom({
  contentWidth,
  contentHeight,
  minScale = DEFAULT_MIN_SCALE,
  maxZoom,
  minZoom,
  fitPadding = DEFAULT_FIT_PADDING,
  resetKey,
  dragThresholdPx = DEFAULT_DRAG_THRESHOLD_PX,
  focusFraming = null,
  focusScale = DEFAULT_FOCUS_SCALE,
  focusAnchorX = 0.36,
}: UsePanZoomOptions): UsePanZoomResult {
  const prefersReducedMotion = usePrefersReducedMotion()
  const viewportRef = useRef<HTMLDivElement | null>(null)

  const [state, setState] = useState<PanZoomState>({ scale: minScale, tx: 0, ty: 0 })
  const [isDragging, setIsDragging] = useState(false)

  // Taille du viewport mesurée (ResizeObserver) — alimente fit-to-width + contraintes.
  const [viewport, setViewport] = useState<{ w: number; h: number }>({ w: 0, h: 0 })

  // Refs « live » pour les listeners natifs (wheel) sans recréer le handler.
  const stateRef = useRef(state)
  stateRef.current = state
  const viewportSizeRef = useRef(viewport)
  viewportSizeRef.current = viewport
  // Taille de contenu « live » : le fit-whole la lit depuis une ref pour NE PAS se
  // redéclencher quand le LOD (Story 10-3) change `contentHeight` (sinon le fit
  // écraserait la reposition focus). Seuls le montage / resetKey / resize re-fit.
  const contentSizeRef = useRef({ w: contentWidth, h: contentHeight })
  contentSizeRef.current = { w: contentWidth, h: contentHeight }

  // Geste de drag en cours + drapeau « le dernier geste était un drag » (avale le clic).
  //
  // ⚠️ Story 28-4.1 (D1) — `dragRef` n'a PAS été supprimé, il a **changé de statut** : il n'est
  // plus « le geste », il est *l'origine du pan à UN doigt*, et il est désormais **rebasable**.
  // Le pincement, lui, ne s'en sert pas du tout : il travaille sur `pointersRef` et sur l'état
  // courant, sans origine mémorisée.
  // ⚠️ Revue adverse du 2026-09-05 — `pointerId` a été AJOUTÉ au geste, et ce n'est pas du confort :
  // `dragRef` ne mémorisait le pointeur d'aucune façon, si bien que N'IMPORTE quel `pointermove`
  // (un survol souris sans bouton, un doigt non suivi) calculait ses deltas contre l'origine d'un
  // AUTRE pointeur et faisait sauter la vue de l'écart entre les deux. Le défaut préexistait ; le
  // rebase 2→1 de cette story le rend atteignable sans mêler deux périphériques.
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; startTx: number; startTy: number; moved: boolean } | null>(null)
  const draggedRef = useRef(false)

  // Story 28-4.1 (D1) — **qui est en bas**, en ordre d'insertion (stable en JS).
  //
  // ⛔ **On ne suit que les DEUX PREMIERS doigts entrés.** Un troisième est enregistré (pour que
  // son retrait ne fasse rien) mais n'entre dans aucun calcul. Recalculer la paire à chaque
  // changement ferait sauter l'échelle au moindre doigt posé sur le bord de l'écran — le geste
  // involontaire le plus fréquent sur un grand téléphone.
  const pointersRef = useRef<Map<number, PointeurSuivi>>(new Map())

  // Mesure du viewport (mount + resize).
  //
  // ⚠️ Story 26-0 (D1/D2) — `clientWidth`/`clientHeight` = mesure de LAYOUT, insensible au
  // `transform` d'un ancêtre. C'est INTENTIONNEL et ce n'est pas interchangeable avec
  // `getBoundingClientRect()` (mesure post-transform, « où est-ce à l'écran ? ») : le CONTENU
  // est mesuré en `clientWidth` par les représentations (IcicleRepresentation,
  // SunburstRepresentation) et `computeFitWhole` compare les deux. Mélanger les deux natures
  // était le bug d'origine — un wrapper animé en `scale(0.9)` rendait un viewport 10 % trop
  // petit (fit 0,94 × 0,9 = 0,846), que le ResizeObserver ne rattrapait jamais (un `transform`
  // ne relayoute pas). Les 3 AUTRES `getBoundingClientRect()` du pan/zoom (`frameNodeElement`,
  // `onWheel`, `PanZoomViewport.getViewportRect`) sont des conversions ÉCRAN et doivent le rester.
  useLayoutEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Story 26-8 (T2) — le fit COURANT, dérivé (jamais stocké en état).
  //
  // ⚠️ Lu depuis les **props** `contentWidth/Height`, PAS depuis `contentSizeRef` : cette ref est
  // volontairement non réactive (elle empêche l'effet de fit de se redéclencher quand le contenu de
  // l'Arbre change de hauteur). L'utiliser ici donnerait un `fitScale` figé au premier rendu, donc un
  // zoom relatif faux dès le premier resize.
  //
  // ⚠️ `null` (et non un repli sur `minScale`) tant que le viewport n'est pas mesuré : `computeFitWhole`
  // rend `{ scale: min }` sur une dimension nulle, et diviser par ce repli produirait un ratio absurde
  // — donc un badge de zoom faux au premier frame, sur toutes les instances. Aucune décision ne se
  // prend sur une absence de mesure.
  //
  // ⚠️ Story 26-14 — DEUX corrections ici, et aucune n'est cosmétique :
  //  1. **`fitPadding` est transmis.** Il ne l'était pas : sur la seule repr qui règle sa gouttière
  //     (la Couronne, `fitPadding = 0`), le `fitScale` publié différait de 6 % du fit réellement
  //     appliqué par l'effet de cadrage — le badge n'affichait donc pas exactement « ×1 » au cadre, et
  //     depuis 26-14 le PLAFOND serait décalé d'autant (il dérive de cette valeur).
  //  2. **Le fit n'est plus rogné par le plafond de zoom** (`Number.POSITIVE_INFINITY` en `max`).
  //     C'est la sortie de la circularité : `maxScale` dérive du fit, donc le fit ne peut pas dériver
  //     de `maxScale`. Effet de bord VOULU (fait n°1 de la story) — un contenu minuscule dans un grand
  //     cadre était bridé à `DEFAULT_MAX_SCALE`, si bien que la « vue d'ensemble » n'en était pas une
  //     et que le plafond de zoom pouvait tomber SOUS le fit. Le fit reste borné par le bas au
  //     plancher `minScale`, inchangé (AC-7).
  //
  // ⚠️ **Gardes de FINITUDE, pas de simples inégalités** (code review 2026-07-30). `NaN <= 0` vaut
  // `false` : un `contentWidth` `NaN` traversait les deux tests, puis `computeFitWhole` (même forme de
  // garde) rendait `clampScale(NaN, min, Infinity) === min` — soit un `fitScale = 0,15` **fabriqué à
  // partir d'une mesure inexistante**, et un badge `z = scale / 0,15` publié comme s'il voulait dire
  // quelque chose. C'est le `null` que le paragraphe ci-dessus promet, et c'est le défaut « le `NaN`
  // qui passe » déjà trouvé quatre fois sur `labelFit.ts` — ici sur la garde voisine de celle qui le
  // documente.
  const fitScale = useMemo(() => {
    if (!Number.isFinite(viewport.w) || !Number.isFinite(viewport.h)) return null
    if (!Number.isFinite(contentWidth) || !Number.isFinite(contentHeight)) return null
    if (viewport.w <= 0 || viewport.h <= 0) return null
    if (contentWidth <= 0 || contentHeight <= 0) return null
    return computeFitWhole(
      contentWidth,
      contentHeight,
      viewport.w,
      viewport.h,
      minScale,
      Number.POSITIVE_INFINITY,
      fitPadding
    ).scale
  }, [contentWidth, contentHeight, viewport.w, viewport.h, minScale, fitPadding])

  // Story 26-14 — plafond ABSOLU effectif, **recalculé à chaque cycle** (D2, AC-3).
  //
  // ⛔ **Ne JAMAIS le mémoriser hors du cycle de mesure** (ni `useRef`, ni state, ni « valeur initiale »).
  // `fitScale` change au resize du cadre : un plafond figé serait correct au chargement et faux dès le
  // premier redimensionnement, et l'échec est MUET — l'utilisateur bute « au mauvais endroit », rien ne
  // casse. C'est le piège n°1 de la story.
  //
  // ⚠️ **`maxZoom` absent passe par `maxScaleFor` comme les autres** (code review 2026-07-30). La
  // première version court-circuitait avec `maxZoom === undefined ? DEFAULT_MAX_SCALE : …`, ce qui
  // rendait un plafond ABSOLU dans un monde devenu relatif : à contenu minuscule dans un grand cadre
  // (fit mesuré `5,64`), le plafond `4` tombait SOUS le fit — le cadrage d'ouverture était rogné, le
  // badge publiait « ×0,7 » au repos et « Recadrer » ne recadrait plus. C'est le fait n°1 de la story,
  // réintroduit par sa propre branche de repli. `maxScaleFor` porte désormais la post-condition
  // « jamais sous le fit » pour les trois branches — une seule règle, un seul endroit.
  const effectiveMaxScale = maxScaleFor(fitScale, maxZoom)

  // ⚠️⚠️ **Le plafond est lu par les effets/callbacks À TRAVERS CETTE REF, jamais depuis leurs
  // dépendances — code review 2026-07-30, défaut BLOQUANT trouvé par 3 couches sur 3.**
  //
  // `effectiveMaxScale` dérive de `fitScale`, qui dérive des **props** `contentWidth/contentHeight`
  // (et il le doit : c'est ce qui rend le badge juste après un resize). Le mettre dans le tableau de
  // dépendances de l'effet de cadrage rendait cet effet réactif à la TAILLE DU CONTENU — ce que la ref
  // `contentSizeRef` existe précisément pour empêcher, et ce que `TreeTaxonomique.tsx` interdit noir
  // sur blanc à deux lignes de son `resetKey` (« ⛔ Ne PAS y mettre `naturalWidth`/`naturalHeight` :
  // la clé re-fitterait alors le viewport et ANNULERAIT la reposition focus »). Avant 26-14 le danger
  // n'existait pas : `maxScale` était une prop constante. La story l'a fait entrer par la porte du
  // plafond.
  //
  // Mesuré en revue (sonde jsdom, cadre 1149×582, contenu 790×2000 → 790×2400, `resetKey` INCHANGÉ) :
  // scale **0,45 → 0,25**, retour au fit. Repro produit : l'utilisateur zoome sur l'Arbre, déplie une
  // branche ou touche un filtre taxo ⇒ `leafCount` bouge ⇒ sa position est perdue. Muet.
  //
  // Une ref est le bon outil et non un pis-aller : le plafond doit être **courant au moment du geste**
  // (molette, focus), jamais **déclencheur** d'un re-cadrage. Lu à l'événement, il est toujours à jour.
  const maxScaleRef = useRef(effectiveMaxScale)
  maxScaleRef.current = effectiveMaxScale

  // Story `backlog-arbre-vivant-plancher-dezoom` (D5) — plancher de RECUL effectif, miroir exact du
  // plafond : recalculé à chaque cycle, publié dans une ref, lu à l'ÉVÉNEMENT par la molette et le
  // pincement, et absent de TOUTE liste de dépendances (garde `usePanZoom.plancherRelatif.test.tsx`,
  // AC6). Même raison que `maxScaleRef` ci-dessus : il dérive de la taille du contenu, et en faire un
  // déclencheur ferait perdre sa position à l'utilisateur qui déplie une branche de l'Arbre.
  //
  // ⚠️ `minZoom` absent ⇒ `minScale` tel quel : comportement d'avant au bit près (AC7).
  const effectiveMinScale = minZoom === undefined ? minScale : minScaleFor(fitScale, minZoom)
  const minScaleRef = useRef(effectiveMinScale)
  minScaleRef.current = effectiveMinScale

  // Story 10-3 (AC2 v9 — ÉCHELLE FIXE, décision du 2026-06-05) : effet UNIQUE de cadrage.
  // - `focusFraming` non-null ⇒ reposition à `focusScale` FIXE (même zoom pour tous les
  //   taxons — classe/ordre/famille), nœud centré en Y et ancré à `focusAnchorX` (lignée à
  //   gauche). On NE dézoome PAS pour faire tenir un gros éventail : il dépasse en hauteur et
  //   se parcourt au pan (décision : « même zoom que les autres, pas grave si les
  //   familles ne sont pas contenues »).
  // - `focusFraming` null ⇒ fit-whole (montage / reset / focus retiré).
  // Dépend AUSSI de la taille viewport ⇒ se ré-applique dès que le viewport est mesuré
  // (immunisé contre l'échec silencieux des reposition impératives précédentes). NE combat
  // PAS le pan manuel : `focusFraming` est mémoïsé côté parent (stable hors changement de
  // focus) et le pan ne change ni viewport ni resetKey.
  //
  // ⛔⛔ **`useLayoutEffect` et NON `useEffect` — c'est le premier PAINT qui est en jeu, pas le
  // premier render** (rapport navigateur du porteur, 2026-08-03). L'état s'amorce à
  // `{ scale: minScale }` (0,15), une valeur de DÉMARRAGE qui n'a jamais cadré quoi que ce soit. En
  // phase passive, ce cadrage s'exécutait APRÈS le paint alors que la mesure vingt lignes plus haut
  // était déjà un layout-effect : le navigateur peignait donc un frame complet à 0,15.
  //
  // Sur l'Arbre et la Couronne ce frame ÉTAIT monstrueux, et la raison était une ASYMÉTRIE : le halo
  // avait une largeur d'écran CONSTANTE de 4 px OPAQUES, tandis que la police, elle, s'effondre.
  // ⚠️ Cette largeur était posée en `vector-effect: non-scaling-stroke`, attribut que la story
  // `backlog-halo-labels-zoom-trois-moteurs` a mesuré FAUX dans les trois moteurs sous ce même
  // `scale()` CSS (Firefox l'ignore, WebKit et Chromium le figent après un changement d'échelle) :
  // le halo est désormais en unités utilisateur et proportionnel à la police (`haloStrokeWidth`),
  // 2 px au plancher. La garde de phase ci-dessous reste nécessaire au CADRAGE du premier paint.
  //
  // ⚠️ La police s'effondre par des chemins DIFFÉRENTS sur les deux
  // surfaces — ne pas les confondre :
  //  - **Arbre** : la police est plafonnée par la PLACE en unités de contenu
  //    (`especeTreeLabelFontSize = min(15/scale, 24×0,82)`), donc `19,68 × 0,15 ≈ 2,95 px` d'écran.
  //  - **Couronne** : `fontSize = fit.fontScreen / scale` est à taille d'écran constante PAR
  //    CONSTRUCTION ; ce qui s'effondre est `fit.fontScreen` lui-même, calculé sur un budget d'arc
  //    mesuré EN ÉCRAN (`angleGap × radius × scale`) — six fois trop petit à 0,15, donc rabattu au
  //    plancher `MIN_FONT_SCREEN = 7` (`labelFit.ts`), quand le label n'est pas simplement omis.
  // Dans les deux cas : des lettres de 3 à 7 px noyées sous 4 px de blanc opaque.
  //
  // Un `setState` issu d'un layout-effect est flushé avant le paint : la chaîne devient
  // mesure → cadrage → paint. Le nœud n'ayant plus de valeur de départ peinte, la transition n'a
  // plus rien à animer au montage non plus.
  //
  // ⚠️ **Aucun test de RENDU ne peut défendre cette ligne** : jsdom ne peint pas et `act()` flushe
  // les deux phases ⇒ le DOM final est identique dans les deux cas. La repasser en `useEffect`
  // laisserait la suite verte. Verrou = `src/hooks/__tests__/usePanZoom.cadragePrePaint.test.tsx`
  // (garde STATIQUE). Ne pas la « simplifier » : ce n'est pas une coquetterie.
  //
  // ⚠️ Pas de risque SSR : ce hook porte déjà un `useLayoutEffect` (la mesure) et n'est monté que
  // sous `'use client'` / `dynamic({ ssr: false })`.
  useLayoutEffect(() => {
    if (viewport.w === 0 || viewport.h === 0) return
    const c = contentSizeRef.current
    if (focusFraming) {
      const scale = clampScale(focusScale, minScale, maxScaleRef.current)
      const target = {
        scale,
        tx: viewport.w * focusAnchorX - scale * focusFraming.cx,
        ty: viewport.h / 2 - scale * focusFraming.cy,
      }
      setState(constrainPan(target, c.w, c.h, viewport.w, viewport.h, 1))
    } else {
      // ⚠️ **`+Infinity` en plafond, et ce n'est pas un relâchement** (code review 2026-07-30) : c'est
      // la MÊME borne que celle avec laquelle `fitScale` est calculé vingt lignes plus haut. Passer
      // `effectiveMaxScale` ici faisait diverger le fit APPLIQUÉ du fit PUBLIÉ — sur le chemin
      // `maxZoom` absent, le premier était rogné à `4` et le second pas, donc `z ≠ 1` au cadre : la
      // maladie même que la story soigne. Le plafond n'a de toute façon aucun effet dans cette
      // branche dès que `maxZoom >= 1`, puisque `fit × maxZoom >= fit`. Le plancher, lui, est
      // transmis inchangé (AC-7).
      setState(
        computeFitWhole(c.w, c.h, viewport.w, viewport.h, minScale, Number.POSITIVE_INFINITY, fitPadding)
      )
    }
    // ⚠️ `effectiveMaxScale` est VOLONTAIREMENT absent de ces dépendances — cf. le bloc `maxScaleRef`
    // ci-dessus. La liste est exactement celle d'avant 26-14 : ce cadrage se déclenche sur un geste
    // (focus, reset) ou sur une mesure de CADRE, jamais sur une taille de contenu. `react-hooks` ne
    // réclame rien ici (une ref est exemptée par la règle) : aucun `eslint-disable` à poser, et il ne
    // faut pas en poser — une directive inutile est elle-même une erreur de lint dans ce dépôt.
  }, [focusFraming, viewport.w, viewport.h, resetKey, minScale, fitPadding, focusScale, focusAnchorX])

  const reset = useCallback(() => {
    const v = viewportSizeRef.current
    if (v.w === 0 || v.h === 0) return
    const c = contentSizeRef.current
    // ⚠️ `+Infinity` : « Recadrer » doit ramener EXACTEMENT au fit publié, donc au fit calculé avec la
    // même borne (cf. la branche fit de l'effet ci-dessus). Avec `effectiveMaxScale`, le bouton
    // ramenait à `min(fit, plafond)` — visible dès que le fit dépasse le plafond de repli.
    setState(computeFitWhole(c.w, c.h, v.w, v.h, minScale, Number.POSITIVE_INFINITY, fitPadding))
  }, [minScale, fitPadding])

  // Reposition programmatique « glisse à gauche » (AC2) — cadre `box` (coords contenu)
  // et l'ancre à gauche. No-op si viewport non mesuré. Le résultat est re-contraint
  // (jamais hors limites) ; le pan/zoom manuel reste possible après (R3).
  const focusOnBox = useCallback(
    (box: FocusBox, opts?: { leftFraction?: number; padding?: number }) => {
      const v = viewportSizeRef.current
      if (v.w === 0 || v.h === 0) return
      const c = contentSizeRef.current
      const target = computeFocusTransform(box, v.w, v.h, minScale, maxScaleRef.current, opts?.leftFraction, opts?.padding)
      setState(constrainPan(target, c.w, c.h, v.w, v.h))
    },
    [minScale]
  )

  const focusOnFrame = useCallback(
    (anchorX: number, centerY: number, width: number, opts?: { leftFraction?: number; padding?: number }) => {
      const v = viewportSizeRef.current
      if (v.w === 0 || v.h === 0) return
      const c = contentSizeRef.current
      const target = computeFocusFrameTransform(
        anchorX,
        centerY,
        width,
        v.w,
        v.h,
        minScale,
        maxScaleRef.current,
        opts?.leftFraction,
        opts?.padding
      )
      setState(constrainPan(target, c.w, c.h, v.w, v.h))
    },
    [minScale]
  )

  // Place un point CONTENU à une ancre écran fixe, à scale fixe (AC2 v3). Overscroll
  // large (1.0) pour autoriser le centrage vertical même d'un nœud en bord de contenu.
  const focusOnContentPoint = useCallback(
    (cx: number, cy: number, opts: { anchorXFraction: number; scale: number }) => {
      const v = viewportSizeRef.current
      if (v.w === 0 || v.h === 0) return
      const c = contentSizeRef.current
      const scale = clampScale(opts.scale, minScale, maxScaleRef.current)
      const target = { scale, tx: v.w * opts.anchorXFraction - scale * cx, ty: v.h / 2 - scale * cy }
      setState(constrainPan(target, c.w, c.h, v.w, v.h, 1))
    },
    [minScale]
  )

  // Convertit le centre écran d'un élément (DOM réel) en coords contenu via la transform
  // courante, puis le place à l'ancre fixe. Source de vérité = layout peint (déterministe).
  const frameNodeElement = useCallback(
    (screenCenterX: number, screenCenterY: number, opts: { anchorXFraction: number; scale: number }) => {
      const el = viewportRef.current
      const v = viewportSizeRef.current
      if (!el || v.w === 0 || v.h === 0) return
      const rect = el.getBoundingClientRect()
      const s = stateRef.current
      if (!Number.isFinite(s.scale) || s.scale === 0) return
      // viewport-relatif → coords contenu : vx = tx + scale·cx ⇒ cx = (vx − tx)/scale
      const cx = (screenCenterX - rect.left - s.tx) / s.scale
      const cy = (screenCenterY - rect.top - s.ty) / s.scale
      focusOnContentPoint(cx, cy, opts)
    },
    [focusOnContentPoint]
  )

  // Zoom molette — listener natif non passif pour pouvoir preventDefault le scroll page.
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      const factor = Math.exp(-e.deltaY * ZOOM_SENSITIVITY)
      const v = viewportSizeRef.current
      // ⚠️ Plafond lu à l'ÉVÉNEMENT (`maxScaleRef`), donc toujours courant, sans que l'écouteur natif
      // ait à être détaché/rattaché à chaque changement de taille de contenu.
      // Plancher : idem, lu à l'événement (`minScaleRef`), et jamais au-dessus de l'échelle courante (D4).
      const plancher = plancherDuGeste(minScale, minScaleRef.current, stateRef.current.scale)
      setState(zoomAtPoint(stateRef.current, factor, px, py, contentWidth, contentHeight, v.w, v.h, plancher, maxScaleRef.current))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [contentWidth, contentHeight, minScale])

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    // Seul le bouton principal initie un pan (laisse passer clic droit / menus).
    if (e.button !== 0) return
    const pointeurs = pointersRef.current
    // ⛔⛔ **Purge des DOIGTS FANTÔMES (revue adverse du 2026-09-05) — la ligne qui empêche cette
    // story d'échanger un défaut auto-réparant contre un défaut LATCHÉ.** `pointersRef` n'était
    // vidée que par `endPointer` : un pointeur dont la levée n'atteint jamais l'élément (relâché
    // hors du viewport AVANT les 5 px, donc avant toute capture explicite ; geste repris par le
    // système iOS ; onglet qui perd le focus) laissait son entrée à VIE. Les `pointerId` tactiles
    // étant monotones, rien ne l'écrasait jamais : au doigt suivant, `size` valait 2, le hook se
    // croyait en pincement, `dragRef` était mis à `null` et **le pan à un doigt était mort jusqu'au
    // rechargement de la page** (avec `isDragging` collé, donc `cursor: grabbing` et transition
    // coupée). Avant 28-4.1, l'écrasement inconditionnel de `dragRef` au `pointerdown` réparait
    // tout seul ; la `Map` ne répare rien seule.
    //
    // `isPrimary` est le seul signal qui distingue « premier contact d'un geste NEUF » de « doigt
    // supplémentaire » : il est vrai pour la souris à chaque pression, et pour le premier doigt
    // seulement tant qu'aucun autre n'est en bas. Un vrai second doigt ne purge donc jamais.
    if (e.isPrimary) pointeurs.clear()
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (estPincement(pointeurs)) {
      // ⛔ **Transition 1→2 (D6) — c'est ICI que se corrige le saut consigné dans
      // `deferred-work.md`.** Avant 28-4.1, ce handler écrasait `dragRef` SANS regarder le
      // `pointerId` : un second doigt posé à mi-geste réinitialisait `startX/startY/startTx/startTy`
      // sur SES propres coordonnées, et la vue sautait au `pointermove` suivant. Le pan à un doigt
      // doit s'arrêter NET, il ne doit surtout pas continuer à appliquer ses deltas pendant que le
      // pincement travaille : la `Map` prend le relais.
      dragRef.current = null
      // ⚠️ Story 28-4.1 (D5) — un pincement EST un drag, **dès le second doigt et sans seuil** :
      //  (a) `isDragging` coupe la transition CSS `transform 120ms` — sans quoi chaque variation
      //      d'échelle serait animée sur 120 ms, sur le geste le plus continu de l'interface, et
      //      `isClickGesture(…, 5)` ne se lèverait de toute façon jamais (deux doigts qui s'écartent
      //      peuvent bouger de moins de 5 px chacun) ;
      //  (b) `draggedRef` fait avaler le `click` synthétique du relâchement par `onClickCapture` —
      //      sans lui, le visiteur pince pour lire un nom et le produit change de page.
      setIsDragging(true)
      draggedRef.current = true
      // ⚠️ On capture **les deux** doigts, pas seulement celui qui vient d'arriver : le premier
      // n'est capturé par le chemin de pan qu'au franchissement des 5 px, seuil qu'un pincement
      // ne franchit pas forcément. Sans capture, un doigt qui dérive hors du viewport en cours de
      // geste cesse d'envoyer ses `pointermove` à cet élément et **le pincement se fige sur ce
      // doigt-là** — près des bords de l'écran, c'est-à-dire là où l'on pince le plus.
      // ⛔ Le `try/catch` n'est pas décoratif : `setPointerCapture` est `undefined` en jsdom, et
      // sans lui chaque test de geste lèverait un `TypeError`.
      const cible = e.currentTarget as HTMLElement
      for (const id of pointeurs.keys()) {
        try {
          cible.setPointerCapture(id)
        } catch {
          /* jsdom / navigateurs sans Pointer Capture — sans effet */
        }
      }
      return
    }

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTx: stateRef.current.tx,
      startTy: stateRef.current.ty,
      moved: false,
    }
    draggedRef.current = false
  }, [])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const pointeurs = pointersRef.current
    const suivi = pointeurs.has(e.pointerId)

    if (estPincement(pointeurs)) {
      if (!suivi) return
      const ids = Array.from(pointeurs.keys())
      if (ids.indexOf(e.pointerId) > 1) {
        // 3ᵉ doigt (ou plus) : sa position est tenue à jour, mais il n'entre dans aucun calcul (D1).
        pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY })
        return
      }
      // ⚠️ Story 28-4.1 (D7) — le `rect` est lu **UNE fois par `pointermove`**, jamais par point :
      // deux `getBoundingClientRect()` dans la même image mesureraient la même chose deux fois, et
      // la seconde lecture invite au recalcul de layout. C'est la 4ᵉ conversion ÉCRAN du pan/zoom
      // (avec `frameNodeElement`, `onWheel`, `getViewportRect`), et elle est de la même nature
      // qu'elles : `clientX − rect.left`, jamais `viewportSizeRef` (une mesure de LAYOUT).
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
      const local = (p: PointeurSuivi): Pt => ({ x: p.x - rect.left, y: p.y - rect.top })
      const a = pointeurs.get(ids[0])!
      const b = pointeurs.get(ids[1])!
      const avant: readonly [Pt, Pt] = [local(a), local(b)]
      pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const apres: readonly [Pt, Pt] = [local(pointeurs.get(ids[0])!), local(pointeurs.get(ids[1])!)]
      const v = viewportSizeRef.current
      // ⚠️ Plafond lu à l'ÉVÉNEMENT (`maxScaleRef`), exactement comme la molette (D3/F10) : une
      // seconde source de plafond ferait du réglage admin `representations_config.{repr}.max_zoom`
      // un mensonge sur mobile, et l'échec serait muet. Le plancher suit la même règle que la molette
      // (même helper, même ref) : deux sources de plancher feraient mentir le réglage sur mobile.
      const plancher = plancherDuGeste(minScale, minScaleRef.current, stateRef.current.scale)
      const suivant = pinchTransform(
        stateRef.current,
        avant,
        apres,
        contentWidth,
        contentHeight,
        v.w,
        v.h,
        plancher,
        maxScaleRef.current
      )
      // ⛔⛔ **`stateRef` est publié ICI, avant le `setState` (revue adverse du 2026-09-05).** Le
      // pincement est le SEUL consommateur INCRÉMENTAL d'état du hook — le pan, lui, est absolu
      // (`drag.startTx + dx`) et ne peut pas dériver. Or `stateRef.current` n'était rafraîchi qu'au
      // RENDU, et un geste à deux doigts dispatche **deux `pointermove` par image** (un par
      // `pointerId`), que le navigateur peut livrer dans la même tâche : le second handler lisait
      // alors l'état d'AVANT le premier, et son `setState` (une valeur, pas un updater) écrasait le
      // résultat du premier. La moitié du mouvement était jetée à chaque image et le point focal
      // DÉRIVAIT — c'est-à-dire « le dessin fuit sous mes doigts », le symptôme exact que la forme
      // close de `pinchTransform` existe pour tuer, réintroduit un cran plus haut, dans le hook.
      // ⚠️ Le rebase 2→1 d'`endPointer` en dépend aussi : il ancre `dragRef` sur `stateRef.current`.
      // ⚠️ **Aucun test de rendu ne peut défendre cette ligne** : `fireEvent` enveloppe chaque
      // événement dans `act()` et flushe entre les deux, donc `stateRef` y est toujours frais.
      stateRef.current = suivant
      setState(suivant)
      return
    }

    // Pan à UN doigt (ou souris) — chemin INCHANGÉ depuis prep-postEpic10-2, à la mise à jour de
    // position près : sans elle, `pointersRef` garderait la position du POSER, et le premier
    // `pointermove` d'un pincement démarré en cours de pan ferait sauter la vue par l'autre porte.
    if (suivi) pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const drag = dragRef.current
    if (!drag) return
    // ⛔ Revue adverse du 2026-09-05 — le geste appartient à UN pointeur. Sans ce test, un
    // `pointermove` étranger (survol souris sans bouton, doigt non suivi, second périphérique)
    // calculait `dx` entre SES coordonnées et l'origine d'un AUTRE pointeur : la vue sautait de
    // l'écart entre les deux, sans qu'aucun doigt n'ait bougé.
    if (drag.pointerId !== e.pointerId) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (!drag.moved && !isClickGesture(dx, dy, dragThresholdPx)) {
      drag.moved = true
      setIsDragging(true)
      // Capture le pointeur dès qu'un pan démarre → le drag survit hors de l'élément.
      try {
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      } catch {
        /* jsdom / navigateurs sans Pointer Capture — sans effet */
      }
    }
    if (drag.moved) {
      const v = viewportSizeRef.current
      setState(
        constrainPan(
          { scale: stateRef.current.scale, tx: drag.startTx + dx, ty: drag.startTy + dy },
          contentWidth,
          contentHeight,
          v.w,
          v.h
        )
      )
    }
  }, [contentWidth, contentHeight, dragThresholdPx, minScale])

  /**
   * `pointerup` **et** `pointercancel` (même chemin, D6 : un `pointercancel` iOS sur un seul doigt
   * laisserait sinon un geste fantôme).
   */
  const endPointer = useCallback((e: React.PointerEvent) => {
    const pointeurs = pointersRef.current
    const etaitEnPincement = estPincement(pointeurs)
    // ⛔ **Le doigt qui se lève sort de la `Map` AVANT toute décision (D6).** Décider sur une
    // `Map` non purgée, c'est se croire encore à deux doigts : le rebase ne se ferait pas et la
    // vue sauterait — exactement le défaut que cette story corrige.
    pointeurs.delete(e.pointerId)
    try {
      ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
    } catch {
      /* jsdom / pointeur non capturé — sans effet */
    }

    if (etaitEnPincement && pointeurs.size === 1) {
      // Transition 2→1 (D6) : `dragRef` est **reconstruit** depuis le doigt SURVIVANT et l'état
      // COURANT — sans quoi le pan reprendrait sur l'origine du doigt parti, et la vue sauterait.
      //
      // ⚠️ `moved: true` est délibéré : le geste ÉTAIT déjà un drag. Remettre `false` rendrait au
      // doigt survivant un budget de 5 px de « clic » et laisserait passer un drill après un
      // pincement.
      const [idSurvivant, survivant] = pointeurs.entries().next().value as [number, PointeurSuivi]
      dragRef.current = {
        pointerId: idSurvivant,
        startX: survivant.x,
        startY: survivant.y,
        startTx: stateRef.current.tx,
        startTy: stateRef.current.ty,
        moved: true,
      }
      return
    }

    // Encore au moins un doigt en bas (retour de 3 à 2, par exemple) : rien à clore.
    if (pointeurs.size > 0) return

    const drag = dragRef.current
    // ⚠️ **Ne pas lire `etaitEnPincement ||` comme la protection du pincement : il est ici
    // INATTEIGNABLE**, et le dire vaut mieux que de laisser croire le contraire. Une `Map` de
    // deux entrées ne peut pas tomber à zéro en un seul `delete` : la dernière levée d'un
    // pincement passe forcément par la branche 2→1 ci-dessus, qui a rebasé `dragRef` avec
    // `moved: true`. Ce qui avale RÉELLEMENT le clic après un pincement, c'est donc ce
    // `moved: true` (verrouillé par le cas « 3 px » de `usePanZoom.pincement.test.tsx`), doublé
    // par le `draggedRef.current = true` posé dès la transition 1→2. La disjonction reste comme
    // filet si le chemin change ; elle ne prouve rien aujourd'hui.
    if (etaitEnPincement || drag?.moved) {
      // Le geste était un pan ou un pincement → on avale le `click` synthétique qui va suivre.
      draggedRef.current = true
      setIsDragging(false)
    }
    dragRef.current = null
  }, [])

  const onClickCapture = useCallback((e: React.MouseEvent) => {
    if (draggedRef.current) {
      // Avale le clic post-drag avant qu'il n'atteigne un nœud Nivo (pas de drill parasite).
      e.stopPropagation()
      e.preventDefault()
      draggedRef.current = false
    }
  }, [])

  // ⚠️ Story 26-14 — `fitScale` et `effectiveMaxScale` sont désormais calculés **en tête du corps du
  // hook** (juste après la mesure du viewport), et non plus ici : le plafond en dérive, donc il doit
  // être connu AVANT les effets et callbacks qui le consomment (TDZ). Ne pas les redescendre.

  const transition = prefersReducedMotion || isDragging ? 'none' : 'transform 120ms ease-out'

  return {
    viewportRef,
    state: { scale: clampScale(state.scale, minScale, effectiveMaxScale), tx: state.tx, ty: state.ty },
    isDragging,
    reset,
    focusOnBox,
    focusOnFrame,
    focusOnContentPoint,
    frameNodeElement,
    pointerHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endPointer,
      onPointerCancel: endPointer,
    },
    onClickCapture,
    transition,
    fitScale,
  }
}
