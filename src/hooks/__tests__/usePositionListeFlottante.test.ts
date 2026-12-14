// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lireVueVisible, usePositionListeFlottante } from '../usePositionListeFlottante'

/**
 * AC2 de la story backlog-smartphone-6 : le hook de position des listes flottantes.
 *
 * Le `visualViewport` factice est une cible d'événements qui porte `height`, `offsetTop`,
 * `width`, `offsetLeft` (jsdom n'en a pas : c'est aussi ce qui prouve le repli).
 */

type VvFactice = EventTarget & { height: number; offsetTop: number; width: number; offsetLeft: number }

function poserVisualViewport(v: { height: number; offsetTop: number; width: number; offsetLeft: number } | undefined) {
  const cible = v ? (Object.assign(new EventTarget(), v) as VvFactice) : undefined
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: cible })
  return cible
}

/** Une ancre dont le rectangle est piloté par le test. */
function ancre(rect: { top: number; left?: number; width?: number }) {
  const el = document.createElement('input')
  const r = { top: rect.top, bottom: rect.top + 36, left: rect.left ?? 20, width: rect.width ?? 280 }
  el.getBoundingClientRect = () => ({ ...r, right: r.left + r.width, height: 36, x: r.left, y: r.top, toJSON: () => r }) as DOMRect
  return { ref: { current: el }, r }
}

const hauteurInitiale = window.innerHeight
const largeurInitiale = window.innerWidth

beforeEach(() => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 820 })
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1180 })
})

afterEach(() => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: hauteurInitiale })
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: largeurInitiale })
  // Rendre jsdom à son état : pas de visualViewport.
  delete (window as unknown as Record<string, unknown>).visualViewport
})

describe('lireVueVisible', () => {
  it('repli sur la fenêtre quand visualViewport est absent (jsdom)', () => {
    poserVisualViewport(undefined)
    expect(lireVueVisible()).toEqual({ haut: 0, bas: 820, gauche: 0, droite: 1180 })
  })
  it('le viewport visuel quand il existe, décalage compris', () => {
    poserVisualViewport({ height: 450, offsetTop: 120, width: 1000, offsetLeft: 30 })
    expect(lireVueVisible()).toEqual({ haut: 120, bas: 570, gauche: 30, droite: 1030 })
  })
})

describe('usePositionListeFlottante', () => {
  it('repli sur innerHeight : sans visualViewport, la liste d\'un champ à 380 s\'ouvre vers le bas', () => {
    poserVisualViewport(undefined)
    const { ref } = ancre({ top: 380 })
    const { result } = renderHook(() => usePositionListeFlottante(ref, true, { hauteurMax: 320 }))
    // dessous = 820 − 416 − 4 = 400 ≥ 320 ⇒ bas, top = 420.
    expect(result.current.position).toMatchObject({ top: 420, versLeHaut: false })
  })

  it('un resize du viewport visuel recalcule (le clavier s\'ouvre)', () => {
    const vv = poserVisualViewport({ height: 820, offsetTop: 0, width: 1180, offsetLeft: 0 })!
    const { ref } = ancre({ top: 380 })
    const { result } = renderHook(() => usePositionListeFlottante(ref, true, { hauteurMax: 320 }))
    expect(result.current.position).toMatchObject({ top: 420, versLeHaut: false })
    act(() => {
      vv.height = 450
      vv.dispatchEvent(new Event('resize'))
    })
    // dessous = 450 − 416 − 4 = 30, dessus = 376 ⇒ haut, top = 376.
    expect(result.current.position).toMatchObject({ top: 376, versLeHaut: true })
  })

  it('un scroll du viewport visuel recalcule (iOS décale la vue)', () => {
    const vv = poserVisualViewport({ height: 450, offsetTop: 0, width: 1180, offsetLeft: 0 })!
    const { ref } = ancre({ top: 450 })
    const { result } = renderHook(() => usePositionListeFlottante(ref, true, { hauteurMax: 400 }))
    act(() => {
      vv.offsetTop = 120
      vv.dispatchEvent(new Event('scroll'))
    })
    // vue 120..570 : dessous = 80, dessus = 450 − 120 − 4 = 326 ⇒ haut, hauteur 322.
    expect(result.current.position).toMatchObject({ top: 446, maxHeight: 322, versLeHaut: true })
  })

  it('aucune réécriture d\'état quand la position n\'a pas bougé', () => {
    const vv = poserVisualViewport({ height: 820, offsetTop: 0, width: 1180, offsetLeft: 0 })!
    const { ref } = ancre({ top: 100 })
    let rendus = 0
    const { result } = renderHook(() => {
      rendus++
      return usePositionListeFlottante(ref, true, { hauteurMax: 320 })
    })
    const avant = rendus
    const position = result.current.position
    act(() => {
      vv.dispatchEvent(new Event('resize'))
      window.dispatchEvent(new Event('scroll'))
      window.dispatchEvent(new Event('resize'))
    })
    expect(rendus).toBe(avant)
    expect(result.current.position).toBe(position)
  })

  it('fermée : aucun calcul, aucun écouteur', () => {
    const vv = poserVisualViewport({ height: 820, offsetTop: 0, width: 1180, offsetLeft: 0 })!
    const ajoutVv = vi.spyOn(vv, 'addEventListener')
    const ajoutWin = vi.spyOn(window, 'addEventListener')
    const { ref } = ancre({ top: 380 })
    const { result } = renderHook(() => usePositionListeFlottante(ref, false, { hauteurMax: 320 }))
    expect(result.current.position).toMatchObject({ top: 0, left: 0, width: 0 })
    expect(ajoutVv).not.toHaveBeenCalled()
    expect(ajoutWin.mock.calls.filter(([t]) => t === 'scroll' || t === 'resize')).toHaveLength(0)
    ajoutWin.mockRestore()
  })

  it('tous les écouteurs retirés à la fermeture et au démontage', () => {
    const vv = poserVisualViewport({ height: 820, offsetTop: 0, width: 1180, offsetLeft: 0 })!
    const ajoutVv = vi.spyOn(vv, 'addEventListener')
    const retraitVv = vi.spyOn(vv, 'removeEventListener')
    const ajoutWin = vi.spyOn(window, 'addEventListener')
    const retraitWin = vi.spyOn(window, 'removeEventListener')
    const { ref } = ancre({ top: 380 })
    const { rerender, unmount } = renderHook(({ ouvert }) => usePositionListeFlottante(ref, ouvert, { hauteurMax: 320 }), {
      initialProps: { ouvert: true },
    })
    const cles = (calls: unknown[][]) => calls.filter(([t]) => t === 'scroll' || t === 'resize').map(([t, f, o]) => [t, f, o === true])
    expect(cles(ajoutVv.mock.calls)).toHaveLength(2)
    expect(cles(ajoutWin.mock.calls)).toHaveLength(2)

    // Fermeture : chaque ajout a son retrait, même fonction, même capture.
    rerender({ ouvert: false })
    expect(cles(retraitVv.mock.calls)).toEqual(cles(ajoutVv.mock.calls))
    expect(cles(retraitWin.mock.calls)).toEqual(cles(ajoutWin.mock.calls))

    // Réouverture puis démontage : idem.
    rerender({ ouvert: true })
    unmount()
    expect(cles(retraitVv.mock.calls)).toEqual(cles(ajoutVv.mock.calls))
    expect(cles(retraitWin.mock.calls)).toEqual(cles(ajoutWin.mock.calls))
    ajoutWin.mockRestore()
    retraitWin.mockRestore()
  })

  it('recalculer est stable d\'un rendu à l\'autre', () => {
    poserVisualViewport(undefined)
    const { ref } = ancre({ top: 100 })
    const { result, rerender } = renderHook(() => usePositionListeFlottante(ref, true, { hauteurMax: 320, largeurMin: 320 }))
    const premier = result.current.recalculer
    rerender()
    expect(result.current.recalculer).toBe(premier)
  })
})
