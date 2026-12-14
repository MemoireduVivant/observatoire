// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { usePresentationMode } from '../usePresentationMode'
import { useAppStore } from '../../store/useAppStore'

vi.mock('../../store/useAppStore')

const mockedUseAppStore = vi.mocked(useAppStore)

const STATS_ORDER = ['groupBar', 'phenoLine', 'redList']

function mockStoreWithStats(statsOrder: string[] = STATS_ORDER) {
  mockedUseAppStore.mockImplementation((selector: (state: any) => any) => {
    const state = { statsOrder }
    return selector ? selector(state) : state
  })
}

beforeEach(() => {
  mockStoreWithStats()

  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    value: vi.fn().mockResolvedValue(undefined),
    writable: true,
    configurable: true,
  })
  Object.defineProperty(document, 'exitFullscreen', {
    value: vi.fn().mockResolvedValue(undefined),
    writable: true,
    configurable: true,
  })
  Object.defineProperty(document, 'fullscreenElement', {
    value: null,
    configurable: true,
    writable: true,
  })
})

afterEach(() => {
  document.body.classList.remove('presentation-mode')
  vi.clearAllMocks()
})

describe('usePresentationMode', () => {
  it('enterPresentation() ajoute presentation-mode sur body et isPresenting = true', () => {
    const { result } = renderHook(() => usePresentationMode())

    expect(result.current.isPresenting).toBe(false)

    act(() => {
      result.current.enterPresentation()
    })

    expect(result.current.isPresenting).toBe(true)
    expect(document.body.classList.contains('presentation-mode')).toBe(true)
  })

  it('exitPresentation() retire presentation-mode, isPresenting = false, currentIndex = 0', () => {
    const { result } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    act(() => {
      result.current.goNext()
    })

    expect(result.current.currentIndex).toBe(1)

    act(() => {
      result.current.exitPresentation()
    })

    expect(result.current.isPresenting).toBe(false)
    expect(result.current.currentIndex).toBe(0)
    expect(document.body.classList.contains('presentation-mode')).toBe(false)
  })

  it('fullscreenchange (fullscreen quitté) retire la classe et isPresenting = false', () => {
    const { result } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    expect(result.current.isPresenting).toBe(true)

    // Simuler la quittance du fullscreen par le navigateur
    act(() => {
      // fullscreenElement = null (déjà la valeur par défaut)
      document.dispatchEvent(new Event('fullscreenchange'))
    })

    expect(result.current.isPresenting).toBe(false)
    expect(document.body.classList.contains('presentation-mode')).toBe(false)
  })

  it('goNext() incrémente currentIndex', () => {
    const { result } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    expect(result.current.currentIndex).toBe(0)

    act(() => {
      result.current.goNext()
    })

    expect(result.current.currentIndex).toBe(1)
  })

  it('goPrev() décrémente currentIndex', () => {
    const { result } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    act(() => {
      result.current.goNext()
    })

    expect(result.current.currentIndex).toBe(1)

    act(() => {
      result.current.goPrev()
    })

    expect(result.current.currentIndex).toBe(0)
  })

  it('goNext() sur le dernier graphique ne dépasse pas la borne max', () => {
    const { result } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    // On va jusqu'au dernier (totalCharts - 1 = 2)
    act(() => { result.current.goNext() })
    act(() => { result.current.goNext() })

    expect(result.current.currentIndex).toBe(2)

    // Encore un goNext — ne doit pas dépasser
    act(() => { result.current.goNext() })

    expect(result.current.currentIndex).toBe(2)
  })

  it('goPrev() sur le premier graphique reste à 0', () => {
    const { result } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    expect(result.current.currentIndex).toBe(0)

    act(() => {
      result.current.goPrev()
    })

    expect(result.current.currentIndex).toBe(0)
  })

  it('touche ArrowRight → goNext()', () => {
    const { result } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })

    expect(result.current.currentIndex).toBe(1)
  })

  it('touche ArrowLeft → goPrev()', () => {
    const { result } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    // D'abord avancer
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })

    expect(result.current.currentIndex).toBe(1)

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    })

    expect(result.current.currentIndex).toBe(0)
  })

  it('swipe gauche (deltaX = -100) → currentIndex incrémenté', () => {
    const { result } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    act(() => {
      // touchstart à x=200
      document.dispatchEvent(new TouchEvent('touchstart', {
        touches: [{ clientX: 200 } as Touch],
        bubbles: true,
      }))
      // touchend à x=100 → deltaX = -100 → goNext
      document.dispatchEvent(new TouchEvent('touchend', {
        changedTouches: [{ clientX: 100 } as Touch],
        bubbles: true,
      }))
    })

    expect(result.current.currentIndex).toBe(1)
  })

  it('swipe droit (deltaX = +100) → currentIndex décrémenté', () => {
    const { result } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    // D'abord avancer
    act(() => {
      result.current.goNext()
    })

    expect(result.current.currentIndex).toBe(1)

    act(() => {
      // touchstart à x=100
      document.dispatchEvent(new TouchEvent('touchstart', {
        touches: [{ clientX: 100 } as Touch],
        bubbles: true,
      }))
      // touchend à x=200 → deltaX = +100 → goPrev
      document.dispatchEvent(new TouchEvent('touchend', {
        changedTouches: [{ clientX: 200 } as Touch],
        bubbles: true,
      }))
    })

    expect(result.current.currentIndex).toBe(0)
  })

  it('cleanup : presentation-mode est retiré à l\'unmount', () => {
    const { result, unmount } = renderHook(() => usePresentationMode())

    act(() => {
      result.current.enterPresentation()
    })

    expect(document.body.classList.contains('presentation-mode')).toBe(true)

    unmount()

    expect(document.body.classList.contains('presentation-mode')).toBe(false)
  })

  // Story 7-23 AC3 — race fullscreen : toggle rapide ne doit pas appeler requestFullscreen 2x
  it('enterPresentation x2 rapide n\'appelle requestFullscreen qu\'une seule fois (guard ref)', () => {
    const { result } = renderHook(() => usePresentationMode())
    const requestSpy = vi.mocked(document.documentElement.requestFullscreen)

    act(() => {
      result.current.enterPresentation()
      // Second appel synchrone : la promesse précédente n'est pas encore résolue
      result.current.enterPresentation()
    })

    expect(requestSpy).toHaveBeenCalledTimes(1)
    // Le state UI suit toujours, même quand l'API est gardée
    expect(result.current.isPresenting).toBe(true)
  })

  it('exitPresentation pendant qu\'enterPresentation est en cours skip exitFullscreen mais reset le state UI', () => {
    const { result } = renderHook(() => usePresentationMode())
    const exitSpy = vi.mocked(document.exitFullscreen)

    // Simule un fullscreen actif pour que exitFullscreen soit appelé en condition normale
    Object.defineProperty(document, 'fullscreenElement', {
      value: document.documentElement,
      configurable: true,
      writable: true,
    })

    act(() => {
      // enter → ref true (Promise pas encore résolue dans l'act sync)
      result.current.enterPresentation()
      // exit immédiat → ref still true → exitFullscreen skip, mais state UI reset
      result.current.exitPresentation()
    })

    // L'API exitFullscreen ne doit pas avoir été appelée pendant la transition
    expect(exitSpy).not.toHaveBeenCalled()
    // Le state UI suit malgré tout la demande utilisateur
    expect(result.current.isPresenting).toBe(false)
    expect(document.body.classList.contains('presentation-mode')).toBe(false)
  })

  it('les event listeners ne sont pas actifs hors mode présentation', () => {
    const { result } = renderHook(() => usePresentationMode())

    // Sans appeler enterPresentation, ArrowRight ne doit rien faire
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })

    expect(result.current.currentIndex).toBe(0)
    expect(result.current.isPresenting).toBe(false)
  })
})

describe('Story backlog-sommaire-13a (AC17) : les en-têtes de section ne sont pas des étapes', () => {
  it('le parcours suit les `[data-chart-key]` dans l’ordre du DOM, en sautant les en-têtes ; le total reste `statsOrder.length`', () => {
    document.body.innerHTML = ''
    const noeuds: HTMLElement[] = []
    for (const [attr, val] of [
      ['data-section-entete', 'sec-a'], ['data-chart-key', 'groupBar'],
      ['data-section-entete', 'sec-b'], ['data-chart-key', 'phenoLine'], ['data-chart-key', 'redList'],
    ] as const) {
      const el = document.createElement('div')
      el.setAttribute(attr, val)
      el.scrollIntoView = vi.fn()
      document.body.appendChild(el)
      noeuds.push(el)
    }
    const { result } = renderHook(() => usePresentationMode())
    expect(result.current.totalCharts).toBe(3)
    act(() => result.current.enterPresentation())
    act(() => result.current.goNext())
    // Étape 2 = le 2ᵉ graphique (phenoLine), jamais l'en-tête `sec-b`.
    expect(noeuds[3].scrollIntoView).toHaveBeenCalled()
    expect(noeuds[0].scrollIntoView).not.toHaveBeenCalled()
    expect(noeuds[2].scrollIntoView).not.toHaveBeenCalled()
    document.body.innerHTML = ''
  })
})
