// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  DEFAULT_FIT_PADDING,
  DEFAULT_MAX_SCALE,
  DEFAULT_MIN_SCALE,
  clampScale,
  computeFitToWidth,
  computeFitWhole,
  computeFocusFrameTransform,
  computeFocusTransform,
  constrainPan,
  isClickGesture,
  pinchTransform,
  quantizeScale,
  zoomAtPoint,
  type PanZoomState,
  type Pt,
} from '../panZoomMath'

/**
 * ⚠️ **Story 26-14 (AC-9) — les `4` de ce fichier ont été TRIÉS, ne pas les « harmoniser ».**
 *
 * Deux natures cohabitent, et les confondre créerait un faux couplage :
 *  - un `4` **passé en argument** (`clampScale(10, 0.2, 4)`, `computeFitWhole(…, 0.15, 4, …)`) est une
 *    borne de scénario, locale au test. Elle décrit un comportement de clamp paramétré et n'a aucun
 *    rapport avec le défaut du module : la remplacer par `DEFAULT_MAX_SCALE` ferait dépendre le
 *    scénario d'une constante de production qu'il n'exerce pas ;
 *  - un `4` **attendu sans avoir été passé** dépend, lui, du défaut : ces deux cas
 *    (`computeFocusTransform` sur boîte plate, `zoomAtPoint` sans bornes) référencent DÉJÀ
 *    `DEFAULT_MAX_SCALE`, et c'est ce qui les garde justes.
 *
 * `DEFAULT_MAX_SCALE` **n'a pas changé de valeur** en 26-14 : il reste le repli du noyau quand le
 * viewport n'est pas mesuré. Ce qui a changé est l'unité du plafond CONSOMMÉ par `usePanZoom`
 * (désormais un multiple du fit — `@/lib/especes/zoomLimits`). Aucun test de ce fichier n'était donc
 * à mettre à jour ; le tri lui-même est le livrable d'AC-9.
 */
describe('panZoomMath — clampScale', () => {
  it('borne dans [min, max]', () => {
    expect(clampScale(10, 0.2, 4)).toBe(4)
    expect(clampScale(0.01, 0.2, 4)).toBe(0.2)
    expect(clampScale(1, 0.2, 4)).toBe(1)
  })
  it('NaN/Infinity → min (jamais de transform cassé)', () => {
    expect(clampScale(NaN, 0.2, 4)).toBe(0.2)
    expect(clampScale(Infinity, 0.2, 4)).toBe(4)
  })

  /**
   * ⭐ **Story 26-14 — `max = +Infinity` est un régime de PRODUCTION depuis cette story**, pas une
   * curiosité : `usePanZoom` calcule le fit avec un plafond haut libre pour sortir de la circularité
   * (le plafond de zoom dérive du fit, donc le fit ne peut pas dériver du plafond). Si `clampScale`
   * rendait `NaN` ou `Infinity` ici, le `transform` CSS serait cassé et le pan inerte — en silence.
   */
  it('`max = +Infinity` (régime du fit, 26-14) → borne par le BAS seulement, jamais de non-fini', () => {
    expect(clampScale(6, 0.15, Number.POSITIVE_INFINITY)).toBe(6)
    expect(clampScale(0.01, 0.15, Number.POSITIVE_INFINITY)).toBe(0.15)
    expect(Number.isFinite(clampScale(6, 0.15, Number.POSITIVE_INFINITY))).toBe(true)
  })
})

describe('panZoomMath — quantizeScale', () => {
  it('arrondit au pas (limite les re-renders labels)', () => {
    expect(quantizeScale(0.123, 0.05)).toBeCloseTo(0.1, 5)
    expect(quantizeScale(0.137, 0.05)).toBeCloseTo(0.15, 5)
    expect(quantizeScale(1.0, 0.05)).toBeCloseTo(1.0, 5)
  })
  it('step ≤ 0 → valeur inchangée ; NaN → 0', () => {
    expect(quantizeScale(0.42, 0)).toBe(0.42)
    expect(quantizeScale(NaN)).toBe(0)
  })
})

describe('panZoomMath — isClickGesture (clic ≠ drag)', () => {
  it('déplacement ≤ seuil = clic', () => {
    expect(isClickGesture(0, 0, 5)).toBe(true)
    expect(isClickGesture(3, 3, 5)).toBe(true) // hypot ≈ 4.24 ≤ 5
  })
  it('déplacement > seuil = drag', () => {
    expect(isClickGesture(10, 0, 5)).toBe(false)
    expect(isClickGesture(4, 4, 5)).toBe(false) // hypot ≈ 5.66 > 5
  })
})

describe('panZoomMath — constrainPan (R3 — déverrouillé, jamais de centrage forcé)', () => {
  it('contenu plus petit que le viewport : pan LIBRE (pas verrouillé au centre)', () => {
    // overscroll=0 : plage [0, viewport - scaledContent] (contenu 100 dans 400 → [0,300])
    const left = constrainPan({ scale: 1, tx: 0, ty: 0 }, 100, 100, 400, 300, 0)
    expect(left.tx).toBe(0) // collé à gauche autorisé — PAS forcé au centre 150
    const right = constrainPan({ scale: 1, tx: 999, ty: 0 }, 100, 100, 400, 300, 0)
    expect(right.tx).toBe(300) // collé à droite autorisé
  })
  it('overscroll, contenu < viewport : la marge est bornée au CONTENU (story 26-0)', () => {
    // Story 26-0 (D5) — la marge valait `viewport × overscroll` (= 100 ici), ce qui laissait
    // pousser un dessin de 100 px jusqu'à 100 px hors de vue : on dérivait DANS LE VIDE alors
    // qu'il n'y a rien à aller chercher dehors. Base corrigée : `min(viewport, scaledContent)`
    // ⇒ marge = min(400, 100) × 0,25 = 25, soit le quart du DESSIN et non plus du cadre.
    const r = constrainPan({ scale: 1, tx: 9999, ty: 0 }, 100, 100, 400, 300, 0.25)
    expect(r.tx).toBe(325) // hi = (400-100) + 25
    const l = constrainPan({ scale: 1, tx: -9999, ty: 0 }, 100, 100, 400, 300, 0.25)
    expect(l.tx).toBe(-25) // lo = min(0, 400-100) - 25
  })
  it('overscroll, contenu ≥ viewport : marge INCHANGÉE (non-régression zoom profond)', () => {
    // Régime dense : `min(viewport, scaledContent) = viewport` ⇒ marge = 400 × 0,25 = 100,
    // exactement l'ancienne valeur. Le point de bascule est `scaledContent === viewport`.
    const r = constrainPan({ scale: 1, tx: 9999, ty: 0 }, 1000, 800, 400, 300, 0.25)
    expect(r.tx).toBe(100) // hi = max(0, 400-1000) + 100
    const l = constrainPan({ scale: 1, tx: -9999, ty: 0 }, 1000, 800, 400, 300, 0.25)
    expect(l.tx).toBe(-700) // lo = (400-1000) - 100
  })
  it('contenu plus grand : pas de dérive dans le vide (overscroll=0 reproduit le clamp strict)', () => {
    // contenu 1000×800 à scale 1 dans viewport 400×300
    expect(constrainPan({ scale: 1, tx: 100, ty: 50 }, 1000, 800, 400, 300, 0).tx).toBe(0)
    expect(constrainPan({ scale: 1, tx: -100, ty: -50 }, 1000, 800, 400, 300, 0).tx).toBe(-100)
    expect(constrainPan({ scale: 1, tx: -9999, ty: 0 }, 1000, 800, 400, 300, 0).tx).toBe(-600) // 400 - 1000
  })
  it('point de bascule exact `scaledContent === viewport` : les deux formules coïncident (26-0)', () => {
    // Story 26-0 (D5) — le commentaire de `constrainAxis` NOMME ce point comme la frontière des
    // deux régimes ; sans ce test, un `Math.min` → `Math.max` ne rougirait que d'un côté.
    // contenu 400 = viewport 400 ⇒ min(400, 400) × 0,25 = 100, valeur commune aux deux régimes.
    const r = constrainPan({ scale: 1, tx: 9999, ty: 0 }, 400, 300, 400, 300, 0.25)
    expect(r.tx).toBe(100) // hi = (400-400) + 100
    const l = constrainPan({ scale: 1, tx: -9999, ty: 0 }, 400, 300, 400, 300, 0.25)
    expect(l.tx).toBe(-100) // lo = (400-400) - 100
  })
  it('overscroll = 1 (cadrage focus de l’Arbre) : plage [−scaledContent, viewport] (26-0)', () => {
    // Story 26-0 — `usePanZoom` appelle `constrainPan(..., 1)` sur les 2 chemins de cadrage focus
    // (`focusFraming` et `focusOnFrame`), où le débord large est VOULU. Les Dev Notes désignent ce
    // régime comme « le risque » du fix : c'est lui qui garantit que la cible d'un focus sur un
    // nœud en bord de contenu reste ATTEIGNABLE. Régime clairsemé (contenu 100 < viewport 400) :
    // marge = min(400, 100) × 1 = 100 ⇒ [−100, 400] = [−scaledContent, viewport] exactement.
    expect(constrainPan({ scale: 1, tx: 9999, ty: 0 }, 100, 100, 400, 300, 1).tx).toBe(400)
    expect(constrainPan({ scale: 1, tx: -9999, ty: 0 }, 100, 100, 400, 300, 1).tx).toBe(-100)
    // Régime dense (contenu 1000 > viewport 400) : marge = 400 ⇒ INCHANGÉ vs avant le fix.
    expect(constrainPan({ scale: 1, tx: 9999, ty: 0 }, 1000, 800, 400, 300, 1).tx).toBe(400)
    expect(constrainPan({ scale: 1, tx: -9999, ty: 0 }, 1000, 800, 400, 300, 1).tx).toBe(-1000)
  })
  it('contenu non encore mesuré (0×0) : clamp strict, aucun bord rendu inatteignable (26-0)', () => {
    // Story 26-0 — discontinuité INTRODUITE par le `min()` : marge = min(v, 0) × overscroll = 0,
    // donc plus aucun débord tant que la représentation n'a pas mesuré sa boîte. Sans conséquence
    // (il n'y a rien à afficher), mais épinglé pour que le comportement soit un CHOIX relu et non
    // une surprise : la plage stricte `[min(0, v−s), max(0, v−s)]` reste toujours incluse.
    expect(constrainPan({ scale: 1, tx: 9999, ty: 0 }, 0, 0, 400, 300, 0.25).tx).toBe(400)
    expect(constrainPan({ scale: 1, tx: -9999, ty: 0 }, 0, 0, 400, 300, 0.25).tx).toBe(0)
  })
})

describe('panZoomMath — computeFitWhole (R2 — défaut anti sur-zoom)', () => {
  it('cadre toute la boîte (largeur ET hauteur) + centre', () => {
    // contenu 800×4000 dans viewport 400×600 → limité par la hauteur
    const r = computeFitWhole(800, 4000, 400, 600, 0.15, 4, 0)
    expect(r.scale).toBeCloseTo(0.15, 5) // min(400/800, 600/4000)=0.15
    // centré : tx = (400 - 0.15*800)/2 = 140 ; ty = (600 - 0.15*4000)/2 = 0
    expect(r.tx).toBeCloseTo(140, 5)
    expect(r.ty).toBeCloseTo(0, 5)
  })
  it('arbre creux : scale plafonné + centré', () => {
    const r = computeFitWhole(50, 50, 400, 300, 0.15, 4, 0)
    expect(r.scale).toBe(4) // min(8,6)=6 → plafonné à 4
    expect(r.tx).toBe(100) // (400-200)/2
    expect(r.ty).toBe(50) // (300-200)/2
  })
  it('padding réserve une marge (scale < fit exact)', () => {
    const exact = computeFitWhole(100, 100, 400, 400, 0.15, 4, 0).scale
    const padded = computeFitWhole(100, 100, 400, 400, 0.15, 4, 0.2).scale
    expect(padded).toBeLessThan(exact)
  })
  it('viewport/contenu non mesuré → scale min, pas de NaN', () => {
    const r = computeFitWhole(0, 0, 0, 0, 0.15, 4)
    expect(r.scale).toBe(0.15)
    expect(Number.isFinite(r.tx)).toBe(true)
    expect(Number.isFinite(r.ty)).toBe(true)
  })

  /**
   * ⭐ **`DEFAULT_FIT_PADDING` — le défaut est une VALEUR PARTAGÉE depuis qu'il est aussi celui de
   * `usePanZoom.fitPadding`** (revue navigateur 26-11bis). Tant qu'il était un littéral privé de
   * `computeFitWhole`, il ne pouvait pas diverger ; maintenant qu'un hook porte le même défaut, deux
   * `0.06` libres se seraient séparés au premier réglage. Ces trois tests sont ce qui l'empêche.
   */
  it('le défaut de `padding` EST `DEFAULT_FIT_PADDING` — pas un second littéral', () => {
    const implicite = computeFitWhole(100, 100, 400, 400, 0.15, 4).scale
    const explicite = computeFitWhole(100, 100, 400, 400, 0.15, 4, DEFAULT_FIT_PADDING).scale
    expect(implicite).toBe(explicite)
  })

  it('⛔ le padding PLAFONNE le fit à `1 − padding` — un contenu de la taille du viewport ne touche PAS les bords', () => {
    // C'est LA raison pour laquelle la Couronne ne pouvait pas être « collée aux bords » par ses
    // seules marges : à contenu == viewport, le fit vaut 0,94 et non 1. Fait mécanique, pas réglage.
    const r = computeFitWhole(600, 600, 600, 600, 0.15, 4)
    expect(r.scale).toBeCloseTo(1 - DEFAULT_FIT_PADDING, 5)
    expect(r.scale).toBeLessThan(1)
  })

  /**
   * ⭐ **Story 26-14 — le fit calculé SANS plafond haut** (`max = +Infinity`), tel que `usePanZoom`
   * l'appelle désormais. Avant, un contenu minuscule dans un grand cadre voyait son fit rogné à
   * `DEFAULT_MAX_SCALE` : la « vue d'ensemble » n'en était pas une, et le plafond de zoom pouvait
   * tomber SOUS le fit (fait n°1 de la story). Le plancher, lui, continue de mordre — AC-7.
   */
  it('`max = +Infinity` → le fit n’est plus rogné par le haut, le plancher reste actif (26-14)', () => {
    const grandCadre = computeFitWhole(100, 100, 1000, 600, 0.15, Number.POSITIVE_INFINITY, 0)
    expect(grandCadre.scale).toBeCloseTo(6, 5) // min(1000/100, 600/100) = 6, plus de rognage à 4
    const rogne = computeFitWhole(100, 100, 1000, 600, 0.15, 4, 0)
    expect(rogne.scale).toBe(4) // comportement d'AVANT, conservé quand un plafond est fourni
    const dense = computeFitWhole(8000, 12000, 1000, 600, 0.15, Number.POSITIVE_INFINITY, 0)
    expect(dense.scale).toBe(0.15) // plancher inchangé
  })

  it('`padding: 0` colle le contenu aux bords (scale exactement 1, translation nulle)', () => {
    const r = computeFitWhole(600, 600, 600, 600, 0.15, 4, 0)
    expect(r.scale).toBeCloseTo(1, 5)
    expect(r.tx).toBeCloseTo(0, 5)
    expect(r.ty).toBeCloseTo(0, 5)
  })
})

describe('panZoomMath — computeFocusTransform (reposition « glisse à gauche »)', () => {
  it('cadre la boîte focus et l’ancre à gauche', () => {
    // boîte focus à x=500 dans un contenu large ; viewport 800×600
    const r = computeFocusTransform({ x: 500, y: 200, w: 400, h: 300 }, 800, 600, 0.15, 4, 0.1, 0)
    // scale = min(800/400, 600/300) = 2
    expect(r.scale).toBe(2)
    // bord gauche de la boîte (x=500) projeté à 0.1*800 = 80 du bord gauche
    expect(r.tx + r.scale * 500).toBeCloseTo(80, 5)
    // boîte centrée verticalement : centre boîte (y=350) projeté au centre viewport (300)
    expect(r.ty + r.scale * 350).toBeCloseTo(300, 5)
  })
  it('boîte plate (w=0,h=0) → pas de division par 0, scale fini', () => {
    const r = computeFocusTransform({ x: 10, y: 10, w: 0, h: 0 }, 800, 600)
    expect(Number.isFinite(r.scale)).toBe(true)
    expect(r.scale).toBe(DEFAULT_MAX_SCALE) // 1px → fit énorme → plafonné max
  })
  it('viewport non mesuré → scale min, pas de NaN', () => {
    const r = computeFocusTransform({ x: 0, y: 0, w: 100, h: 100 }, 0, 0)
    expect(r.scale).toBe(DEFAULT_MIN_SCALE)
    expect(Number.isFinite(r.tx)).toBe(true)
  })
})

describe('panZoomMath — computeFitToWidth (D3)', () => {
  it('arbre dense (plus large que le viewport) → scale = vW/cW, ancré haut-gauche', () => {
    const r = computeFitToWidth(800, 4000, 400, 600, 0.15, 4)
    expect(r.scale).toBe(0.5) // 400/800
    expect(r.tx).toBe(0) // scaledW (400) == viewport (400)
    expect(r.ty).toBe(0) // scaledH (2000) > viewport (600) → ancré haut
  })
  it('arbre creux (tient largement) → scale plafonné max + centré', () => {
    const r = computeFitToWidth(50, 50, 400, 300, 0.15, 4)
    expect(r.scale).toBe(4) // 400/50 = 8 → plafonné à 4
    expect(r.tx).toBe(100) // (400 - 4*50)/2
    expect(r.ty).toBe(50) // (300 - 4*50)/2
  })
  it('viewport non mesuré (0) → scale min, pas de NaN', () => {
    const r = computeFitToWidth(800, 4000, 0, 0, 0.15, 4)
    expect(r.scale).toBe(0.15)
    expect(Number.isFinite(r.tx)).toBe(true)
    expect(Number.isFinite(r.ty)).toBe(true)
  })
})

describe('panZoomMath — computeFocusFrameTransform (parent à gauche, fit largeur, zoom constant)', () => {
  it('ancre le parent à gauche, cadre par la largeur, centre verticalement sur le focus', () => {
    // parent à x=400, focus centré à y=1000 (sous-arbre haut), largeur 600 ; viewport 1000×600
    const r = computeFocusFrameTransform(400, 1000, 600, 1000, 600, 0.15, 4, 0.06, 0)
    // scale = 1000/600 ≈ 1.667 (fit largeur, indépendant de la hauteur)
    expect(r.scale).toBeCloseTo(1.667, 2)
    // parent (x=400) ancré à 6% du viewport → 60px
    expect(r.tx + r.scale * 400).toBeCloseTo(60, 5)
    // focus (y=1000) centré verticalement (300)
    expect(r.ty + r.scale * 1000).toBeCloseTo(300, 5)
  })
  it('scale CONSTANT quelle que soit la hauteur du sous-arbre (largeur identique)', () => {
    const court = computeFocusFrameTransform(0, 100, 600, 1000, 600, 0.15, 4, 0.06, 0)
    const haut = computeFocusFrameTransform(0, 5000, 600, 1000, 600, 0.15, 4, 0.06, 0)
    expect(court.scale).toBeCloseTo(haut.scale, 5) // la hauteur n'affecte pas le zoom
  })
  it('viewport non mesuré → scale min, pas de NaN', () => {
    const r = computeFocusFrameTransform(0, 0, 600, 0, 0)
    expect(r.scale).toBe(DEFAULT_MIN_SCALE)
    expect(Number.isFinite(r.tx)).toBe(true)
  })
})

describe('panZoomMath — zoomAtPoint (zoom centré curseur)', () => {
  it('le point sous le curseur reste fixe à l’écran', () => {
    // état neutre, zoom ×2 au point (200, 150)
    const start = { scale: 1, tx: 0, ty: 0 }
    const r = zoomAtPoint(start, 2, 200, 150, 1000, 1000, 400, 300, 0.15, 4)
    expect(r.scale).toBe(2)
    // point contenu sous curseur = (200,150) ; après zoom il doit rester en (200,150)
    expect(r.tx + r.scale * 200).toBeCloseTo(200, 5)
    expect(r.ty + r.scale * 150).toBeCloseTo(150, 5)
  })
  it('respecte les bornes de scale', () => {
    const r = zoomAtPoint({ scale: 3.5, tx: 0, ty: 0 }, 4, 0, 0, 1000, 1000, 400, 300)
    expect(r.scale).toBe(DEFAULT_MAX_SCALE)
  })
  it('utilise les bornes par défaut quand non fournies', () => {
    const r = zoomAtPoint({ scale: DEFAULT_MIN_SCALE, tx: 0, ty: 0 }, 0.01, 0, 0, 1000, 1000, 400, 300)
    expect(r.scale).toBe(DEFAULT_MIN_SCALE)
  })
})

/**
 * Story 28-4.1 — `pinchTransform` (pincement à deux doigts).
 *
 * ⛔ **Ce bloc contient l'unique preuve que la formule prescrite par le cadrage de l'Epic 28
 * est FAUSSE de 60 px sur une seule image.** Sans lui, « simplifier » `pinchTransform` en la
 * recomposant à partir de `zoomAtPoint` est le geste le plus naturel du monde — c'est
 * littéralement ce que l'Epic demandait — et le symptôme (« le dessin fuit sous mes doigts »)
 * n'est rattachable à aucune ligne, ne se voit pas au clavier, et ne rougit nulle part.
 */
describe('panZoomMath — pinchTransform (28-4.1)', () => {
  // Cadre volontairement GRAND devant les translations testées : aucun de ces cas ne doit
  // être borné par `constrainPan`, sinon on mesurerait le clamp et non la formule.
  const CW = 2000
  const CH = 2000
  const VW = 1000
  const VH = 1000

  const pt = (x: number, y: number): Pt => ({ x, y })
  /** Le milieu, calculé EXACTEMENT comme dans `pinchTransform` (égalités bit à bit d'AC2). */
  const mid = (p: readonly [Pt, Pt]): Pt => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 })
  const ecart = (p: readonly [Pt, Pt]) => Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y)

  /**
   * Le CONTRAT, vérifié par projection et non par une valeur recopiée : le point du contenu qui
   * était sous `midPrev` doit se retrouver sous `midNext`. Projection viewport d'un point
   * contenu `c` : `t + scale·c` (en-tête du module).
   */
  function verifiePointInvariant(state: PanZoomState, prev: readonly [Pt, Pt], next: readonly [Pt, Pt]) {
    const out = pinchTransform(state, prev, next, CW, CH, VW, VH)
    const mp = mid(prev)
    const mn = mid(next)
    const cx = (mp.x - state.tx) / state.scale
    const cy = (mp.y - state.ty) / state.scale
    expect(out.tx + out.scale * cx).toBeCloseTo(mn.x, 9)
    expect(out.ty + out.scale * cy).toBeCloseTo(mn.y, 9)
    return out
  }

  it('⭐ le point sous le milieu des doigts y reste — cas MIXTE (zoom ET déplacement)', () => {
    // Le jeu mesuré le 2026-09-05 : doigts 100 → 90 et 200 → 310 ⇒ k = 2,2, midPrev 150, midNext 200.
    const state = { scale: 1, tx: 0, ty: 0 }
    const prev = [pt(100, 0), pt(200, 0)] as const
    const next = [pt(90, 0), pt(310, 0)] as const
    const out = verifiePointInvariant(state, prev, next)
    expect(out.scale).toBeCloseTo(2.2, 12)
    // La valeur attendue est écrite à la main (`midNext − k·midPrev = 200 − 2,2 × 150`), pas
    // recalculée par la fonction testée.
    expect(out.tx).toBeCloseTo(-130, 9)
  })

  it('IDENTITÉ : la même paire deux fois ne bouge rien (ni échelle, ni translation)', () => {
    const state = { scale: 1.5, tx: 40, ty: -20 }
    const paire = [pt(120, 300), pt(380, 460)] as const
    expect(pinchTransform(state, paire, paire, CW, CH, VW, VH)).toEqual(state)
  })

  it('DISTANCE ×2 ⇒ ÉCHELLE ×2 (le rapport d’écartement est le facteur, rien d’autre)', () => {
    const state = { scale: 1, tx: 0, ty: 0 }
    const out = pinchTransform(
      state,
      [pt(300, 400), pt(500, 400)] as const, // écartement 200
      [pt(200, 400), pt(600, 400)] as const, // écartement 400
      CW,
      CH,
      VW,
      VH
    )
    expect(out.scale).toBeCloseTo(2, 12)
  })

  it('le point sous le milieu des doigts y reste — ZOOM PUR (le milieu ne bouge pas)', () => {
    verifiePointInvariant({ scale: 1.5, tx: 40, ty: -20 }, [pt(200, 300), pt(400, 300)] as const, [
      pt(150, 300),
      pt(450, 300),
    ] as const)
  })

  it('le point sous le milieu des doigts y reste — PAN PUR (écartement constant)', () => {
    verifiePointInvariant({ scale: 1.5, tx: 40, ty: -20 }, [pt(100, 100), pt(200, 200)] as const, [
      pt(160, 130),
      pt(260, 230),
    ] as const)
  })

  /**
   * DÉGÉNÉRESCENCE 1 — avec `midNext === midPrev`, la forme close DOIT valoir exactement
   * `zoomAtPoint` en ce point. C'est la moitié du contrat qui reste vraie sous la formule de
   * l'Epic : elle passe dans les deux cas, et c'est pour cela qu'elle ne suffit pas.
   */
  it('dégénérescence ZOOM PUR ≡ `zoomAtPoint` au milieu — égalité EXACTE, pas approchée', () => {
    const state = { scale: 1.25, tx: 30, ty: -12 }
    const prev = [pt(200, 400), pt(400, 400)] as const
    const next = [pt(100, 400), pt(500, 400)] as const
    const m = mid(prev)
    expect(mid(next)).toEqual(m) // prémisse du cas : le milieu n'a pas bougé
    const attendu = zoomAtPoint(state, ecart(next) / ecart(prev), m.x, m.y, CW, CH, VW, VH)
    expect(pinchTransform(state, prev, next, CW, CH, VW, VH)).toEqual(attendu)
  })

  /**
   * DÉGÉNÉRESCENCE 2 — avec `dNext === dPrev`, la forme close DOIT valoir exactement une
   * translation du milieu.
   *
   * ⛔ **La formule de l'Epic PASSE ce cas, elle aussi — et ce n'est pas un hasard.** `dNext ===
   * dPrev` signifie `k = 1`, or le résidu de la composition vaut `−(k − 1)·Δmid` : il s'annule à
   * `k = 1` exactement comme à `midNext = midPrev`. Les deux dégénérescences sont donc, à la
   * lettre, **les deux seuls cas où la mauvaise formule est juste**. Elles prouvent que la forme
   * close est bien celle de D2 sur ses deux axes, et RIEN de plus. Ce qui SÉPARE les deux
   * formules est le cas MIXTE, et lui seul, sous ses trois habits : le cas mixte, la garde
   * anti-glissement, et le cas du plafond.
   *
   * ⚠️ Corollaire opérationnel, à ne pas perdre : **ne jamais valider une refonte de
   * `pinchTransform` sur les seuls tests de dégénérescence.** La story 28-4.1 avait prédit
   * l'inverse (« sous la formule de l'Epic, la première passe et la seconde échoue ») ; la sonde
   * de mutation l'a démentie.
   */
  it('dégénérescence PAN PUR ≡ translation du milieu — égalité EXACTE, pas approchée', () => {
    const state = { scale: 1.25, tx: 30, ty: -12 }
    const prev = [pt(100, 0), pt(200, 0)] as const
    const next = [pt(150, 0), pt(250, 0)] as const
    expect(ecart(next)).toBe(ecart(prev)) // prémisse du cas : l'écartement n'a pas bougé
    const dx = mid(next).x - mid(prev).x
    const dy = mid(next).y - mid(prev).y
    const attendu = constrainPan({ scale: state.scale, tx: state.tx + dx, ty: state.ty + dy }, CW, CH, VW, VH)
    expect(pinchTransform(state, prev, next, CW, CH, VW, VH)).toEqual(attendu)
  })

  /**
   * ⛔⛔ **GARDE ANTI-GLISSEMENT (AC3) — ce test n'est PAS décoratif.**
   *
   * Le cadrage de l'Epic 28 prescrit verbatim : *« `zoomAtPoint(state, dist(next)/dist(prev),
   * midNext)` puis translation `midNext − midPrev` puis `constrainPan` »*, en ajoutant — à
   * raison — qu'*« un zoom qui ne préserve pas le point focal donne une sensation de glissement,
   * remarquée immédiatement »*. La formule produit exactement ce glissement.
   *
   * Ce test calcule LES DEUX et exige que l'écart soit `(k − 1)·(midNext − midPrev)`. Il est le
   * seul artefact du dépôt qui empêchera un futur développeur de « simplifier » `pinchTransform` en la
   * recomposant — geste que la prescription d'origine encourage explicitement.
   */
  it('⛔ la composition prescrite par l’Epic diverge de `(k−1)·Δmid`, soit 60 px sur ce jeu', () => {
    const state = { scale: 1, tx: 0, ty: 0 }
    const prev = [pt(100, 0), pt(200, 0)] as const
    const next = [pt(90, 0), pt(310, 0)] as const
    const k = ecart(next) / ecart(prev)
    const mp = mid(prev)
    const mn = mid(next)

    const close = pinchTransform(state, prev, next, CW, CH, VW, VH)
    // La formule de l'Epic, écrite telle qu'elle est prescrite (trois étapes).
    const etape1 = zoomAtPoint(state, k, mn.x, mn.y, CW, CH, VW, VH)
    const epic = constrainPan(
      { scale: etape1.scale, tx: etape1.tx + (mn.x - mp.x), ty: etape1.ty + (mn.y - mp.y) },
      CW,
      CH,
      VW,
      VH
    )

    expect(epic.scale).toBeCloseTo(close.scale, 12) // même échelle : seule la translation ment

    // ⚠️ **Le SIGNE du résidu, corrigé ici par la mesure.** Le §F2 de la story l'écrit
    // `+(k−1)·Δmid` ; le calcul rend `−(k−1)·Δmid`, et c'est cette seconde forme qui est
    // cohérente avec le tableau de la story elle-même (−190 contre −130). La MAGNITUDE, 60 px,
    // et les deux valeurs mesurées sont justes : seule l'orientation de la soustraction avait
    // glissé dans la rédaction. La formule de l'Epic SOUS-translate, elle ne sur-translate pas.
    expect(epic.tx - close.tx).toBeCloseTo(-(k - 1) * (mn.x - mp.x), 9)
    expect(Math.abs(epic.tx - close.tx)).toBeCloseTo(60, 9)
    expect(close.tx).toBeCloseTo(-130, 9)
    expect(epic.tx).toBeCloseTo(-190, 9)
  })

  /**
   * ⚠️ Le cas `NaN` est exigé SÉPARÉMENT du cas `0` : `NaN <= 0` vaut `false`, donc une garde
   * écrite par simple inégalité laisse passer le `NaN` et publie un `transform` cassé. Défaut
   * déjà trouvé cinq fois dans ce dépôt.
   */
  describe('entrées dégénérées ⇒ `state` rendu INCHANGÉ (jamais de transform cassé)', () => {
    const state = { scale: 1.5, tx: 30, ty: -12 }
    const prev = [pt(100, 0), pt(200, 0)] as const
    const next = [pt(90, 0), pt(310, 0)] as const

    it('deux doigts au MÊME point avant (dPrev = 0, rapport indéfini)', () => {
      expect(pinchTransform(state, [pt(50, 50), pt(50, 50)] as const, next, CW, CH, VW, VH)).toEqual(state)
    })

    it('`state.scale === 0` (le facteur k serait infini)', () => {
      const zero = { scale: 0, tx: 30, ty: -12 }
      expect(pinchTransform(zero, prev, next, CW, CH, VW, VH)).toEqual(zero)
    })

    /**
     * ⛔ **Revue adverse du 2026-09-05 — les SIX nombres que la série ci-dessous ne couvrait pas.**
     * Le balayage paramétrique porte sur les 8 coordonnées et sur les 3 champs de `state`,
     * c'est-à-dire exactement les arguments qui sont des LITTÉRAUX au call-site du hook. Les six
     * autres sont DÉRIVÉS d'une mesure : les 4 dimensions viennent des props (`contentWidth` est
     * déjà gardé au `Number.isFinite` dans le memo `fitScale` de `usePanZoom`, preuve que le cas
     * est jugé atteignable), et `max` vaut `fitScale × maxZoom`. Un seul `NaN` parmi eux publiait
     * `translate(NaNpx, NaNpx) scale(NaN)`, que le navigateur jette EN BLOC ; et l'état devenait
     * ABSORBANT (la garde sur `state.scale` rend ensuite `state` inchangé à chaque image), donc
     * plus aucun geste ne réparait la vue, seul « Recadrer ».
     */
    // Index dans la liste d'arguments : [state, prev, next, cW, cH, vW, vH, min, max].
    it.each([
      ['contentWidth', 3],
      ['contentHeight', 4],
      ['viewportWidth', 5],
      ['viewportHeight', 6],
      ['min', 7],
      ['max', 8],
    ] as const)('NaN sur le paramètre dérivé `%s` ⇒ `state` inchangé', (_nom, index) => {
      const args: unknown[] = [state, prev, next, CW, CH, VW, VH, DEFAULT_MIN_SCALE, DEFAULT_MAX_SCALE]
      args[index] = NaN
      expect((pinchTransform as (...a: never[]) => PanZoomState)(...(args as never[]))).toEqual(state)
    })

    /**
     * ⚠️ **`+Infinity` en plafond est LÉGITIME et doit passer** — l'effet de cadrage de `usePanZoom`
     * le transmet à `computeFitWhole` pour ne pas rogner le fit publié. La garde ajoutée ci-dessus
     * teste donc `min`/`max` au `NaN` et NON à la finitude : les rejeter tuerait le pincement sur
     * ce chemin-là. Les 4 DIMENSIONS, elles, restent gardées à la finitude (une taille infinie n'a
     * aucun sens et ne peut venir que d'un calcul cassé).
     */
    it('`max = +Infinity` reste un plafond valide (le geste n’est PAS refusé)', () => {
      const out = pinchTransform(state, prev, next, CW, CH, VW, VH, DEFAULT_MIN_SCALE, Number.POSITIVE_INFINITY)
      expect(out).not.toEqual(state)
      expect(Number.isFinite(out.scale)).toBe(true)
      expect(Number.isFinite(out.tx)).toBe(true)
    })

    const NON_FINIS = [NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
    const CHAMPS = ['prev0x', 'prev0y', 'prev1x', 'prev1y', 'next0x', 'next0y', 'next1x', 'next1y'] as const

    it.each(NON_FINIS.flatMap((v) => CHAMPS.map((c) => [String(v), c] as const)))(
      'valeur %s sur la coordonnée %s',
      (brut, champ) => {
        const v = Number(brut)
        const p: [Pt, Pt] = [pt(prev[0].x, prev[0].y), pt(prev[1].x, prev[1].y)]
        const n: [Pt, Pt] = [pt(next[0].x, next[0].y), pt(next[1].x, next[1].y)]
        const cible = champ.startsWith('prev') ? p : n
        const i = champ.includes('0') ? 0 : 1
        if (champ.endsWith('x')) cible[i].x = v
        else cible[i].y = v
        expect(pinchTransform(state, p, n, CW, CH, VW, VH)).toEqual(state)
      }
    )

    it.each(NON_FINIS.flatMap((v) => (['scale', 'tx', 'ty'] as const).map((c) => [String(v), c] as const)))(
      'valeur %s sur `state.%s`',
      (brut, champ) => {
        const casse = { ...state, [champ]: Number(brut) }
        expect(pinchTransform(casse, prev, next, CW, CH, VW, VH)).toEqual(casse)
      }
    )
  })

  /**
   * AC5 — le plafond. La borne est PASSÉE EN PARAMÈTRE du test, jamais recopiée d'ailleurs
   * (leçon `DEFAULT_FOCUS_SCALE`, code review 2026-07-30 : « un verrou qui recopie sa borne ne
   * verrouille rien »). Et le point invariant doit tenir MÊME au plafond : c'est ce que garantit
   * le clamp placé AVANT les translations (F11).
   */
  it('au PLAFOND : l’échelle bute et le point invariant ne dérive pas', () => {
    const MAX = 2.5
    const state = { scale: 2, tx: 10, ty: 5 }
    const prev = [pt(300, 400), pt(500, 400)] as const
    const next = [pt(180, 400), pt(700, 400)] as const // k demandé = 2,6 ⇒ au-delà du plafond
    const out = pinchTransform(state, prev, next, CW, CH, VW, VH, DEFAULT_MIN_SCALE, MAX)
    expect(out.scale).toBe(MAX)
    const mp = mid(prev)
    const mn = mid(next)
    const cx = (mp.x - state.tx) / state.scale
    const cy = (mp.y - state.ty) / state.scale
    expect(out.tx + out.scale * cx).toBeCloseTo(mn.x, 9)
    expect(out.ty + out.scale * cy).toBeCloseTo(mn.y, 9)
  })

  it('le PLANCHER borne aussi (pincement de réduction au-delà du minimum)', () => {
    const MIN = 0.5
    const state = { scale: 0.6, tx: 0, ty: 0 }
    const out = pinchTransform(
      state,
      [pt(0, 0), pt(400, 0)] as const,
      [pt(190, 0), pt(210, 0)] as const,
      CW,
      CH,
      VW,
      VH,
      MIN,
      DEFAULT_MAX_SCALE
    )
    expect(out.scale).toBe(MIN)
  })
})

/**
 * AC1 — le module reste PUR (D11 : même discipline que `betaFlags.ts` vs `betaFeatures.ts`).
 * Une garde de source, parce qu'un import de React dans ce fichier compilerait, passerait tous
 * les tests ci-dessus, et ne se verrait qu'au moment où quelqu'un voudrait le réutiliser hors
 * navigateur.
 */
describe('panZoomMath — le noyau reste pur (28-4.1, D11)', () => {
  it('n’importe ni React, ni un hook, ni le DOM', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'panZoomMath.ts'), 'utf8')
    const imports = src.split('\n').filter((l) => /^\s*import\s/.test(l))
    expect(imports, `panZoomMath.ts ne doit importer RIEN : trouvé ${JSON.stringify(imports)}`).toEqual([])
    expect(src).not.toMatch(/\bdocument\.|\bwindow\./)
  })
})
