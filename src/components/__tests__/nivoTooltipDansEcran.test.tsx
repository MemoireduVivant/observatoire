// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Spec `spec-infobulles-nivo-dans-l-ecran` : l'infobulle Nivo reste entière dans la fenêtre.
 *
 * Le `TooltipWrapper` rendu ici est le VRAI, importé de `@nivo/tooltip` : vitest résout le bundle
 * de `node_modules`, donc celui que `patches/@nivo+tooltip+0.99.0.patch` a modifié. Si le patch
 * n'est pas appliqué (installation sans `postinstall`, montée de version de Nivo), les cas de
 * changement de côté et de rognage rougissent.
 *
 * Repère : la position reçue est celle du curseur dans le conteneur Nivo (`position: relative`),
 * et le `transform` rendu est relatif à ce même conteneur. Le conteneur mesure 0 × 0 en vrai :
 * seule son ORIGINE (`getBoundingClientRect().left/top`) compte, d'où un rect simulé de taille
 * nulle. L'origine n'est pas (0, 0) dans la plupart des cas, pour prouver le passage par les
 * coordonnées fenêtre.
 *
 * jsdom n'a ni layout ni `ResizeObserver` : on sert la taille de l'infobulle par un observateur
 * qui appelle son rappel dès `observe()` (c'est par lui que `useMeasure` de `@nivo/core` mesure),
 * et la fenêtre par `clientWidth` / `clientHeight` (jsdom n'a pas de `visualViewport`, simulé
 * dans son propre cas).
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { TooltipWrapper } from '@nivo/tooltip'
import { ThemeProvider } from '@nivo/theming'
import * as nivoCore from '@nivo/core'
import { isExcludedFromExportCapture } from '@/utils/exportCaptureFilter'

/** Absent des `.d.ts` de `@nivo/core` 0.99, présent au runtime (même cast que `exportCaptureFilter.test.tsx`). */
const MotionConfigProvider = (
  nivoCore as unknown as {
    MotionConfigProvider: React.ComponentType<{ children: React.ReactNode; animate?: boolean }>
  }
).MotionConfigProvider

type Ancre = 'top' | 'right' | 'bottom' | 'left' | 'center'

// jsdom ne fournit pas `ResizeObserver` : on note s'il existait pour le rendre tel quel.
const avaitResizeObserver = 'ResizeObserver' in globalThis
const ROOriginal = globalThis.ResizeObserver

/** Taille servie à `useMeasure` ; `null` : l'observateur ne rappelle jamais (taille non mesurée). */
let tailleServie: { width: number; height: number } | null = null
/** Vrai : le wrapper observé perd son parent avant la mesure (cas « pas de parent DOM »). */
let sansParent = false

class ResizeObserverMesure {
  constructor(private rappel: ResizeObserverCallback) {}
  observe(el: Element) {
    if (sansParent) Object.defineProperty(el, 'parentElement', { configurable: true, get: () => null })
    if (!tailleServie) return
    const { width, height } = tailleServie
    const entree = { target: el, contentRect: { x: 0, y: 0, top: 0, left: 0, width, height } }
    this.rappel([entree as unknown as ResizeObserverEntry], this as unknown as ResizeObserver)
  }
  unobserve() {}
  disconnect() {}
}

function servirFenetre(largeur: number, hauteur: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, get: () => largeur })
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, get: () => hauteur })
}

interface Cas {
  /** Origine du conteneur Nivo dans la fenêtre. */
  origine: { left: number; top: number }
  /** Curseur dans le repère du conteneur (ce que `useTooltipHandlers` transmet). */
  curseur: [number, number]
  ancre: Ancre
}

/** Monte le vrai `TooltipWrapper` dans un conteneur d'origine simulée, rend le wrapper. */
function monter({ origine, curseur, ancre }: Cas): HTMLElement {
  const poserOrigine = (el: HTMLDivElement | null) => {
    if (!el) return
    el.getBoundingClientRect = () =>
      ({
        x: origine.left, y: origine.top, left: origine.left, top: origine.top,
        right: origine.left, bottom: origine.top, width: 0, height: 0,
        toJSON: () => ({}),
      }) as DOMRect
  }
  const { getByTestId } = render(
    <ThemeProvider theme={{}}>
      <MotionConfigProvider animate={false}>
        <div ref={poserOrigine} style={{ position: 'relative' }}>
          <TooltipWrapper position={curseur} anchor={ancre}>
            <div data-testid="contenu">infobulle</div>
          </TooltipWrapper>
        </div>
      </MotionConfigProvider>
    </ThemeProvider>,
  )
  return getByTestId('contenu').parentElement as HTMLElement
}

/** Lit le `translate(Xpx, Ypx)` rendu, dans le repère du conteneur. */
function translation(el: HTMLElement): [number, number] {
  const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(el.style.transform)
  if (!m) throw new Error(`transform illisible : « ${el.style.transform} »`)
  return [Number(m[1]), Number(m[2])]
}

/** Même chose, en coordonnées fenêtre : ce que l'utilisateur voit. */
function dansLaFenetre(el: HTMLElement, origine: { left: number; top: number }): [number, number] {
  const [x, y] = translation(el)
  return [x + origine.left, y + origine.top]
}

beforeEach(() => {
  globalThis.ResizeObserver = ResizeObserverMesure as unknown as typeof ResizeObserver
  tailleServie = { width: 220, height: 100 }
  sansParent = false
  servirFenetre(1280, 800)
})

afterEach(() => {
  cleanup()
  if (avaitResizeObserver) globalThis.ResizeObserver = ROOriginal
  else delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver
  // Les getters posés sont des propriétés propres : les retirer rend ceux du prototype jsdom.
  const racine = document.documentElement as unknown as Record<string, unknown>
  delete racine.clientWidth
  delete racine.clientHeight
  delete (window as { visualViewport?: unknown }).visualViewport
})

describe('TooltipWrapper patché : infobulle dans l’écran', () => {
  it('ancre left près du bord gauche : passe à droite du curseur (x + 14)', () => {
    // Le cas du bug : useTooltipHandlers rend toujours « left » (conteneur 0 × 0).
    const origine = { left: 20, top: 300 }
    const el = monter({ origine, curseur: [40, 100], ancre: 'left' })
    // Curseur à 60 px du bord de la fenêtre : 60 + 14 = 74.
    expect(dansLaFenetre(el, origine)).toEqual([74, 350])
  })

  it('ancre left avec de la place : inchangé, à gauche du curseur', () => {
    const origine = { left: 20, top: 300 }
    const el = monter({ origine, curseur: [620, 100], ancre: 'left' })
    // Position Nivo d'origine : 620 - 220 - 14, 100 - 100 / 2.
    expect(translation(el)).toEqual([386, 50])
  })

  it('ancre right près du bord droit : passe à gauche du curseur', () => {
    const origine = { left: 20, top: 300 }
    // Curseur à 1240 px dans la fenêtre, à 40 px du bord droit.
    const el = monter({ origine, curseur: [1220, 100], ancre: 'right' })
    expect(dansLaFenetre(el, origine)).toEqual([1240 - 220 - 14, 350])
  })

  it('ancre top près d’un bord latéral : décalée horizontalement, bord à 8 px', () => {
    const origine = { left: 20, top: 300 }
    const el = monter({ origine, curseur: [10, 100], ancre: 'top' })
    // Le vertical ne bouge pas : 100 - 100 - 14 dans le conteneur.
    expect(dansLaFenetre(el, origine)).toEqual([8, 300 - 14])
  })

  it('ancre top en haut de fenêtre : passe sous le curseur (y + 14)', () => {
    const origine = { left: 20, top: 0 }
    const el = monter({ origine, curseur: [620, 30], ancre: 'top' })
    expect(translation(el)).toEqual([620 - 110, 30 + 14])
  })

  it('ancre bottom en bas de fenêtre : passe au-dessus du curseur', () => {
    const origine = { left: 20, top: 700 }
    const el = monter({ origine, curseur: [620, 50], ancre: 'bottom' })
    // Curseur à 750 dans la fenêtre : 750 - 100 - 14.
    expect(dansLaFenetre(el, origine)).toEqual([640 - 110, 750 - 100 - 14])
  })

  it('ancre center près du bord droit : seulement rognée, bord à 8 px', () => {
    const origine = { left: 20, top: 300 }
    const el = monter({ origine, curseur: [1240, 100], ancre: 'center' })
    expect(dansLaFenetre(el, origine)).toEqual([1280 - 8 - 220, 350])
  })

  it('infobulle plus large que la fenêtre (mobile 360 px, infobulle 400 px) : collée à la marge gauche', () => {
    servirFenetre(360, 640)
    tailleServie = { width: 400, height: 100 }
    const origine = { left: 16, top: 300 }
    const el = monter({ origine, curseur: [164, 100], ancre: 'top' })
    expect(dansLaFenetre(el, origine)[0]).toBe(8)
  })

  it('taille pas encore mesurée : comportement Nivo d’origine (opacité 0, aucune correction)', () => {
    tailleServie = null
    const el = monter({ origine: { left: 20, top: 300 }, curseur: [40, 100], ancre: 'left' })
    expect(el.style.opacity).toBe('0')
    expect(translation(el)).toEqual([40, 100])
  })

  it('pas de parent DOM : position Nivo d’origine, aucune exception', () => {
    sansParent = true
    const el = monter({ origine: { left: 20, top: 300 }, curseur: [40, 100], ancre: 'left' })
    // Sans correction, la boîte déborderait : 40 - 220 - 14.
    expect(translation(el)).toEqual([-194, 50])
  })

  it('l’autre côté n’a pas plus de place : garde le côté prévu, rognée à 8 px', () => {
    // Fenêtre de 360 px, curseur à 180 : 166 px à gauche comme à droite, aucun côté ne gagne.
    servirFenetre(360, 640)
    const origine = { left: 0, top: 300 }
    const el = monter({ origine, curseur: [180, 100], ancre: 'left' })
    expect(dansLaFenetre(el, origine)).toEqual([8, 350])
  })

  it('zoom par pincement : bornée à la zone visible du visualViewport', () => {
    // Zone visible de 400 × 300 décalée de (500, 200) dans la page.
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { offsetLeft: 500, offsetTop: 200, width: 400, height: 300 },
    })
    const origine = { left: 480, top: 250 }
    // Curseur à 520 dans la fenêtre, à 20 px du bord gauche visible : passe à droite.
    const el = monter({ origine, curseur: [40, 100], ancre: 'left' })
    expect(dansLaFenetre(el, origine)).toEqual([520 + 14, 300])
  })

  it('le wrapper garde le triplet de styles qui l’exclut des PNG', () => {
    const el = monter({ origine: { left: 20, top: 300 }, curseur: [40, 100], ancre: 'left' })
    expect(el.style.position).toBe('absolute')
    expect(el.style.pointerEvents).toBe('none')
    expect(el.style.zIndex).toBe('10')
    expect(isExcludedFromExportCapture(el)).toBe(true)
  })
})
