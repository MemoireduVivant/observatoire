// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.1 — **le pincement à deux doigts, et les deux transitions qui le bordent.**
 *
 * Ce que ce fichier prouve, et rien d'autre : que la chaîne `pointerdown`/`pointermove`/
 * `pointerup` de `usePanZoom` **aiguille** correctement entre pan à un doigt et pincement, et
 * qu'aucune des deux transitions (1→2 et 2→1) ne fait sauter la vue. La JUSTESSE de la
 * transformation, elle, appartient à `src/lib/__tests__/panZoomMath.test.ts`, qui la teste sur
 * des valeurs écrites à la main.
 *
 * ⛔ **Ce que ce fichier ne prouve PAS, et ne peut pas prouver.** Le geste réel : la pression,
 * le `pointercancel` d'iOS, la capture de pointeur (`setPointerCapture` est `undefined` en
 * jsdom), la fluidité. Le pincement figure nommément dans la liste des `[MANUEL]` définitifs de
 * l'Epic 28 : un `[E2E]` qui dispatcherait deux `PointerEvent` synthétiques prouverait le
 * CÂBLAGE — que ce fichier prouve déjà — et rien du geste. Écrire une garde qui ne mord pas là
 * où ça casse, c'est fabriquer de la confiance.
 *
 * ⚠️ **Le viewport doit être SERVI** (`clientWidth`/`clientHeight` stubés) : sans mesure,
 * `viewportSizeRef` vaut `{0,0}`, `constrainPan` rabat les translations sur une plage dégénérée,
 * et toute assertion sur `tx` devient verte ou rouge pour la mauvaise raison.
 */
import React from 'react'
import { render, fireEvent, cleanup } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { computeFitWhole, DEFAULT_MIN_SCALE, DEFAULT_FIT_PADDING } from '@/lib/panZoomMath'

// ResizeObserver requis par `usePanZoom` (mesure du viewport) — absent de jsdom.
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

import PanZoomViewport from '@/components/dashboards/PanZoomViewport'

const VW = 1000
const VH = 1000
const CW = 2000
const CH = 2000

/** Le cadrage d'ouverture, recalculé et non recopié : `scale 0,47`, `tx = ty = 30`. */
const FIT = computeFitWhole(CW, CH, VW, VH, DEFAULT_MIN_SCALE, Number.POSITIVE_INFINITY, DEFAULT_FIT_PADDING)

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => VW })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => VH })
})

afterEach(() => {
  cleanup()
  // @ts-expect-error — retrait des getters posés sur le prototype
  delete HTMLElement.prototype.clientWidth
  // @ts-expect-error — idem
  delete HTMLElement.prototype.clientHeight
})

function monter(children?: React.ReactNode) {
  const { container } = render(
    <PanZoomViewport contentWidth={CW} contentHeight={CH} ariaLabel="viewport">
      {children ?? <div data-testid="contenu">contenu</div>}
    </PanZoomViewport>
  )
  const viewport = container.querySelector('[aria-label="viewport"]') as HTMLElement
  const transforme = container.querySelector('[style*="transform"]') as HTMLElement
  return { container, viewport, transforme }
}

/** `translate(-40px, -40px) scale(0.94)` → `{ tx: -40, ty: -40, scale: 0.94 }`. */
function lireTransform(el: HTMLElement): { tx: number; ty: number; scale: number } {
  const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)\s*scale\(([\d.]+)\)/.exec(el.style.transform)
  if (!m) throw new Error(`transform illisible : "${el.style.transform}"`)
  return { tx: Number(m[1]), ty: Number(m[2]), scale: Number(m[3]) }
}

const doigt = (pointerId: number, x: number, y: number) => ({
  pointerId,
  clientX: x,
  clientY: y,
  button: 0,
  pointerType: 'touch',
})

describe('usePanZoom — pincement (28-4.1)', () => {
  it('le cadrage d’ouverture est bien celui qu’on croit (prémisse des cas suivants)', () => {
    const { transforme } = monter()
    const t = lireTransform(transforme)
    expect(t.scale).toBeCloseTo(FIT.scale, 6)
    expect(t.tx).toBeCloseTo(FIT.tx, 6)
  })

  it('⭐ deux doigts qui s’écartent AGRANDISSENT (le pan à un doigt ne le faisait jamais)', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerDown(viewport, doigt(2, 300, 100))
    fireEvent.pointerMove(viewport, doigt(2, 500, 100)) // écartement 200 → 400
    expect(lireTransform(transforme).scale).toBeCloseTo(FIT.scale * 2, 6)
  })

  it('deux doigts qui se rapprochent RÉDUISENT', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerDown(viewport, doigt(2, 500, 100))
    fireEvent.pointerMove(viewport, doigt(2, 300, 100)) // écartement 400 → 200
    expect(lireTransform(transforme).scale).toBeCloseTo(FIT.scale / 2, 6)
  })

  /**
   * AC6 — **le rebase 2→1.** Un doigt part, un reste : le pan doit reprendre depuis le doigt
   * SURVIVANT et l'état COURANT.
   *
   * ⚠️ L'assertion est une ÉGALITÉ, pas une borne. Une borne (« `tx` varie d'au plus 10 px »)
   * serait **tautologique** : sans le rebase, `dragRef` reste `null`, le `pointermove` final ne
   * fait rien, `tx` varie de 0 px, et la borne est verte alors que le doigt du visiteur a glissé
   * de 10 px sur du vide. Les deux modes d'échec sont nommés dans l'assertion-témoin ci-dessous.
   */
  it('⭐ 2→1 : le doigt survivant reprend le pan EXACTEMENT là où il est, sans saut', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerDown(viewport, doigt(2, 300, 100))
    fireEvent.pointerMove(viewport, doigt(2, 500, 100))
    const avant = lireTransform(transforme)

    fireEvent.pointerUp(viewport, doigt(2, 500, 100))
    fireEvent.pointerMove(viewport, doigt(1, 110, 100)) // +10 px, et rien d'autre
    const apres = lireTransform(transforme)

    expect(apres.scale).toBeCloseTo(avant.scale, 6) // lever un doigt ne change pas l'échelle
    expect(apres.tx - avant.tx).toBeCloseTo(10, 6)
    expect(apres.ty - avant.ty).toBeCloseTo(0, 6)
  })

  /**
   * ⛔ **`moved: true` au rebase 2→1, et c'est la seule assertion qui le rend mordant.** Le geste
   * ÉTAIT déjà un drag : remettre `false` rendrait au doigt survivant un **budget de 5 px de
   * « clic »**, donc un drill possible juste après un pincement, et un premier déplacement mangé.
   *
   * ⚠️ Le cas d'AC6 (+10 px) ne peut PAS le voir : 10 px franchit le seuil de toute façon, donc
   * `moved` se relèverait tout seul et le résultat serait identique. Il faut un déplacement
   * **sous** le seuil — mesuré ici à 3 px. (Constat de sonde de mutation, 2026-09-05 : avec
   * `moved: false`, les 14 autres cas de ce fichier restaient verts.)
   */
  it('⛔ 2→1 : le doigt survivant ne récupère AUCUN budget de clic (3 px pane déjà)', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerDown(viewport, doigt(2, 300, 100))
    fireEvent.pointerMove(viewport, doigt(2, 500, 100))
    fireEvent.pointerUp(viewport, doigt(2, 500, 100))
    const avant = lireTransform(transforme)

    fireEvent.pointerMove(viewport, doigt(1, 103, 100)) // 3 px, SOUS le seuil de 5
    expect(lireTransform(transforme).tx - avant.tx).toBeCloseTo(3, 6)
  })

  /**
   * ASSERTION-TÉMOIN d'AC6 (rétro Epic 25, action B2) — le cas « rien ne se passe » vient
   * toujours avec son voisin qui se passe. Ici : **sans le rebase**, le doigt survivant pousse
   * dans le vide. On le rejoue en levant les DEUX doigts avant de bouger — le geste est alors
   * terminé, et `pointersRef` est vide, donc `dragRef` aussi.
   */
  it('témoin : les DEUX doigts levés, un `pointermove` orphelin ne déplace RIEN', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerDown(viewport, doigt(2, 300, 100))
    fireEvent.pointerMove(viewport, doigt(2, 500, 100))
    fireEvent.pointerUp(viewport, doigt(2, 500, 100))
    fireEvent.pointerUp(viewport, doigt(1, 100, 100))
    const avant = lireTransform(transforme)

    fireEvent.pointerMove(viewport, doigt(1, 110, 100))
    expect(lireTransform(transforme)).toEqual(avant)
  })

  /**
   * AC7 — **le rebase 1→2**, c'est-à-dire le défaut consigné dans `deferred-work.md` : avant
   * cette story, `onPointerDown` écrasait `dragRef` SANS regarder le `pointerId`, si bien qu'un
   * second doigt posé à mi-déplacement réinitialisait l'origine du pan sur SES coordonnées et
   * faisait sauter la vue au `pointermove` suivant.
   *
   * Le scénario : on pane franchement (20 px, au-delà du seuil de 5), puis on pose un second
   * doigt au loin, puis on déplace les deux **à écartement constant**. La translation appliquée
   * doit valoir le déplacement du MILIEU (+20 px), et l'échelle doit revenir à sa valeur de
   * départ — un pan à deux doigts n'est pas un zoom.
   */
  it('⭐ 1→2 : un second doigt posé à mi-pan ne fait pas sauter la vue', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerMove(viewport, doigt(1, 120, 100)) // pan franchi (20 px > seuil 5)
    const avantSecondDoigt = lireTransform(transforme)
    expect(avantSecondDoigt.tx).toBeCloseTo(FIT.tx + 20, 6)

    fireEvent.pointerDown(viewport, doigt(2, 400, 100)) // au loin, milieu = 260
    // Les deux doigts avancent de 20 px, l'un après l'autre : écartement final identique (280),
    // milieu final 280. Un pan à deux doigts, donc.
    fireEvent.pointerMove(viewport, doigt(1, 140, 100))
    fireEvent.pointerMove(viewport, doigt(2, 420, 100))

    const apres = lireTransform(transforme)
    expect(apres.scale).toBeCloseTo(avantSecondDoigt.scale, 6)
    expect(apres.tx - avantSecondDoigt.tx).toBeCloseTo(20, 6)
    expect(apres.ty - avantSecondDoigt.ty).toBeCloseTo(0, 6)
  })

  /**
   * ASSERTION-TÉMOIN d'AC7 — le voisin qui se passe : à écartement VARIABLE, la même séquence
   * change bien l'échelle. Sans lui, le cas ci-dessus serait satisfait par un pincement qui ne
   * ferait jamais rien.
   */
  it('témoin : à écartement variable, la même séquence change l’échelle', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerMove(viewport, doigt(1, 120, 100))
    const avant = lireTransform(transforme)
    fireEvent.pointerDown(viewport, doigt(2, 400, 100))
    fireEvent.pointerMove(viewport, doigt(2, 680, 100)) // écartement 280 → 560
    expect(lireTransform(transforme).scale).toBeCloseTo(avant.scale * 2, 6)
  })

  /**
   * AC8 — **un pincement EST un drag** (D5). Deux conséquences, et la seconde est la plus chère :
   * la transition CSS est coupée (sinon chaque variation d'échelle serait animée sur 120 ms), et
   * le `click` synthétique du relâchement est avalé (sinon le visiteur pince pour lire un nom et
   * le produit change de page).
   */
  it('⭐ dès le SECOND doigt, la transition est coupée — sans franchir aucun seuil', () => {
    const { viewport, transforme } = monter()
    expect(transforme.style.transition).toBe('transform 120ms ease-out')

    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    // Un seul doigt posé, immobile : le seuil de 5 px n'est pas franchi, rien n'a changé.
    expect(transforme.style.transition).toBe('transform 120ms ease-out')

    fireEvent.pointerDown(viewport, doigt(2, 300, 100))
    expect(transforme.style.transition).toBe('none')
  })

  it('⭐ après un pincement, le clic de relâchement est AVALÉ (aucun drill parasite)', () => {
    const onClick = vi.fn()
    const { viewport } = monter(
      <button type="button" data-testid="noeud" onClick={onClick}>
        nœud
      </button>
    )
    const noeud = viewport.querySelector('[data-testid="noeud"]') as HTMLElement

    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerDown(viewport, doigt(2, 300, 100))
    fireEvent.pointerMove(viewport, doigt(2, 500, 100))
    fireEvent.pointerUp(viewport, doigt(2, 500, 100))
    fireEvent.pointerUp(viewport, doigt(1, 100, 100))
    fireEvent.click(noeud)

    expect(onClick).not.toHaveBeenCalled()
  })

  /**
   * TÉMOIN du précédent — sans quoi « le clic est avalé » serait satisfait par un composant qui
   * n'en laisse jamais passer aucun, et le drill serait mort partout sans que rien ne rougisse.
   */
  it('témoin : un simple tap (aucun déplacement) laisse passer le clic', () => {
    const onClick = vi.fn()
    const { viewport } = monter(
      <button type="button" data-testid="noeud" onClick={onClick}>
        nœud
      </button>
    )
    const noeud = viewport.querySelector('[data-testid="noeud"]') as HTMLElement

    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerUp(viewport, doigt(1, 100, 100))
    fireEvent.click(noeud)

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  /**
   * D1 — au-delà de deux doigts, **on ne suit que les deux premiers entrés**. Un troisième est
   * enregistré (pour que son retrait ne rebase rien) mais n'entre dans aucun calcul : sans cette
   * règle, l'échelle sauterait au moindre doigt posé sur le bord de l'écran, le geste
   * involontaire le plus fréquent sur un grand téléphone.
   */
  it('un 3ᵉ doigt ne déplace ni n’agrandit rien', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerDown(viewport, doigt(2, 300, 100))
    fireEvent.pointerMove(viewport, doigt(2, 500, 100))
    const avant = lireTransform(transforme)

    fireEvent.pointerDown(viewport, doigt(3, 800, 700))
    fireEvent.pointerMove(viewport, doigt(3, 850, 750))
    expect(lireTransform(transforme)).toEqual(avant)

    // Et son retrait ne rebase rien non plus : le pincement continue sur les deux premiers.
    fireEvent.pointerUp(viewport, doigt(3, 850, 750))
    fireEvent.pointerMove(viewport, doigt(2, 900, 100)) // écartement 400 → 800
    expect(lireTransform(transforme).scale).toBeCloseTo(avant.scale * 2, 6)
  })

  /**
   * D6 — `pointercancel` prend EXACTEMENT le même chemin que `pointerup`. Sans cela, un
   * `pointercancel` iOS sur un seul doigt laisserait un geste fantôme : la `Map` garderait un
   * pointeur qui n'existe plus, et l'observatoire resterait bloqué « en pincement » jusqu'au
   * rechargement de la page.
   */
  it('`pointercancel` sur un doigt rebase comme un `pointerup`', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerDown(viewport, doigt(2, 300, 100))
    fireEvent.pointerMove(viewport, doigt(2, 500, 100))
    const avant = lireTransform(transforme)

    fireEvent.pointerCancel(viewport, doigt(2, 500, 100))
    fireEvent.pointerMove(viewport, doigt(1, 110, 100))
    expect(lireTransform(transforme).tx - avant.tx).toBeCloseTo(10, 6)
  })

  /**
   * D10 — **zéro changement pour la souris.** Le pan à un doigt (ou au bouton gauche) conserve
   * son seuil de 5 px : sous le seuil, rien ne bouge et le clic passe.
   */
  it('non-régression souris : sous le seuil de 5 px, le pan ne démarre pas', () => {
    const { viewport, transforme } = monter()
    const avant = lireTransform(transforme)
    fireEvent.pointerDown(viewport, doigt(1, 100, 100))
    fireEvent.pointerMove(viewport, doigt(1, 103, 100)) // 3 px < seuil
    expect(lireTransform(transforme)).toEqual(avant)
    fireEvent.pointerMove(viewport, doigt(1, 120, 100)) // 20 px > seuil
    expect(lireTransform(transforme).tx - avant.tx).toBeCloseTo(20, 6)
  })

  it('non-régression souris : le bouton secondaire n’initie aucun geste', () => {
    const { viewport, transforme } = monter()
    const avant = lireTransform(transforme)
    fireEvent.pointerDown(viewport, { ...doigt(1, 100, 100), button: 2 })
    fireEvent.pointerMove(viewport, doigt(1, 200, 100))
    expect(lireTransform(transforme)).toEqual(avant)
  })
})
