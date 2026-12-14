// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Revue adverse de la story 28-4.1 (2026-09-05) — **les deux pannes que la `Map` de pointeurs a
 * introduites, et qu'aucun test de la story ne voyait.**
 *
 * Les deux sont de la même famille : `pointersRef` et `dragRef` décrivent « qui est en bas », et
 * ni l'une ni l'autre ne se réconciliait avec la réalité. Leur particularité, et la raison pour
 * laquelle elles méritent un fichier plutôt qu'une ligne dans un autre : **elles se LATCHENT**.
 * Le pan ne se dégrade pas, il meurt, et rien ne le répare avant un rechargement de page — alors
 * que le défaut d'AVANT 28-4.1 (`dragRef` collé) se réparait tout seul au geste suivant. Une
 * story qui remplace un défaut auto-réparant par un défaut latché a empiré ce qu'elle corrigeait.
 *
 * ⛔ **Ce fichier ne prouve rien du geste réel** (pression, `pointercancel` iOS, capture de
 * pointeur : `setPointerCapture` est `undefined` en jsdom). Il prouve l'AIGUILLAGE, et c'est tout
 * ce qu'un test peut prouver ici — le pincement reste `[MANUEL]` dans l'Epic 28.
 */
import React from 'react'
import { render, fireEvent, cleanup } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { computeFitWhole, DEFAULT_MIN_SCALE, DEFAULT_FIT_PADDING } from '@/lib/panZoomMath'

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

function monter() {
  const { container } = render(
    <PanZoomViewport contentWidth={CW} contentHeight={CH} ariaLabel="viewport">
      <div data-testid="contenu">contenu</div>
    </PanZoomViewport>
  )
  return {
    viewport: container.querySelector('[aria-label="viewport"]') as HTMLElement,
    transforme: container.querySelector('[style*="transform"]') as HTMLElement,
  }
}

function lireTransform(el: HTMLElement): { tx: number; ty: number; scale: number } {
  const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)\s*scale\(([\d.]+)\)/.exec(el.style.transform)
  if (!m) throw new Error(`transform illisible : "${el.style.transform}"`)
  return { tx: Number(m[1]), ty: Number(m[2]), scale: Number(m[3]) }
}

/**
 * ⚠️ **`isPrimary` est porté EXPLICITEMENT ici, et c'est le cœur du fichier.** Les `PointerEvent`
 * de jsdom valent `isPrimary: false` par défaut : un test qui l'omet ne franchit jamais la purge
 * et resterait vert quelle que soit la correction. Le premier contact d'un geste (souris comprise)
 * est TOUJOURS primaire dans un vrai navigateur ; un doigt supplémentaire ne l'est jamais.
 */
const premierDoigt = (pointerId: number, x: number, y: number) => ({
  pointerId,
  clientX: x,
  clientY: y,
  button: 0,
  pointerType: 'touch',
  isPrimary: true,
})

const doigtSuivant = (pointerId: number, x: number, y: number) => ({
  ...premierDoigt(pointerId, x, y),
  isPrimary: false,
})

describe('usePanZoom — le doigt FANTÔME ne condamne pas le pan (revue 28-4.1)', () => {
  /**
   * Le chemin par lequel un pointeur disparaît sans que le viewport l'apprenne : il est relâché
   * **avant** le seuil de 5 px, donc **avant** toute capture explicite, et hors de la boîte de
   * l'élément. Aucun `pointerup` n'atteint le handler. Les `pointerId` tactiles étant monotones,
   * rien n'écrase jamais l'entrée : elle reste à vie.
   *
   * Sans la purge, le doigt suivant porte `pointersRef.size` à 2 : le hook se croit en pincement,
   * met `dragRef` à `null`, et **le pan à un doigt est remplacé par un zoom** — définitivement.
   */
  it('⭐ un doigt disparu sans `pointerup` ne transforme pas le geste suivant en pincement', () => {
    const { viewport, transforme } = monter()

    // Doigt n°1 : posé, puis évaporé (aucun pointerup, aucun pointercancel).
    fireEvent.pointerDown(viewport, premierDoigt(1, 100, 100))
    fireEvent.pointerMove(viewport, premierDoigt(1, 150, 100))
    const apresFuite = lireTransform(transforme)
    expect(apresFuite.tx).toBeCloseTo(FIT.tx + 50, 6)

    // Doigt n°2 : un geste NEUF, donc primaire. Il doit PANER, pas pincer.
    fireEvent.pointerDown(viewport, premierDoigt(2, 400, 400))
    fireEvent.pointerMove(viewport, premierDoigt(2, 450, 400))
    const apres = lireTransform(transforme)

    expect(apres.scale, 'le geste a été traité comme un pincement : le doigt fantôme est resté').toBeCloseTo(
      FIT.scale,
      6
    )
    expect(apres.tx, 'le pan à un doigt ne s’applique plus').toBeCloseTo(apresFuite.tx + 50, 6)
  })

  /**
   * Le revers, et il compte autant : la purge ne doit mordre QUE sur un contact primaire. Si elle
   * s'appliquait à tout `pointerdown`, elle viderait la `Map` à l'arrivée du second doigt et le
   * pincement n'existerait plus du tout.
   */
  it('un vrai second doigt (non primaire) ne purge RIEN — le pincement fonctionne', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, premierDoigt(1, 100, 100))
    fireEvent.pointerDown(viewport, doigtSuivant(2, 300, 100))
    fireEvent.pointerMove(viewport, doigtSuivant(2, 500, 100)) // écartement 200 → 400
    expect(lireTransform(transforme).scale).toBeCloseTo(FIT.scale * 2, 6)
  })
})

describe('usePanZoom — le pan appartient à UN pointeur (revue 28-4.1)', () => {
  /**
   * `dragRef` ne mémorisait aucun `pointerId`. N'importe quel `pointermove` tombant dans le chemin
   * de pan calculait donc `dx` entre SES coordonnées et l'origine d'un AUTRE pointeur, et la vue
   * sautait de l'écart entre les deux — sans qu'aucun doigt n'ait bougé.
   *
   * Le porteur le plus courant : un survol souris (aucun bouton enfoncé ⇒ aucun `pointerdown`,
   * donc pointeur absent de la `Map`) sur un portable à écran tactile, pendant qu'un doigt tient
   * le geste. Le déplacement simulé ici est de 550 px : un saut d'un demi-écran.
   */
  it('⭐ un `pointermove` d’un pointeur jamais posé ne déplace pas la vue', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, premierDoigt(1, 100, 100))
    fireEvent.pointerMove(viewport, premierDoigt(1, 200, 100))
    const attendu = lireTransform(transforme)
    expect(attendu.tx).toBeCloseTo(FIT.tx + 100, 6)

    // Pointeur n°9 : jamais de `pointerdown`, donc absent de `pointersRef`.
    fireEvent.pointerMove(viewport, { pointerId: 9, clientX: 750, clientY: 400, pointerType: 'mouse' })

    expect(lireTransform(transforme), 'un pointeur étranger a pané la vue').toEqual(attendu)
  })

  /** Le témoin : le pointeur PROPRIÉTAIRE, lui, continue de paner normalement après l'intrus. */
  it('le pointeur propriétaire continue de paner après le passage de l’intrus', () => {
    const { viewport, transforme } = monter()
    fireEvent.pointerDown(viewport, premierDoigt(1, 100, 100))
    fireEvent.pointerMove(viewport, premierDoigt(1, 200, 100))
    fireEvent.pointerMove(viewport, { pointerId: 9, clientX: 750, clientY: 400, pointerType: 'mouse' })
    fireEvent.pointerMove(viewport, premierDoigt(1, 250, 100))
    expect(lireTransform(transforme).tx).toBeCloseTo(FIT.tx + 150, 6)
  })
})
