// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-vivant-plancher-dezoom` — **le recul s'arrête à `fit × minZoom`, et seulement
 * pour les deux gestes du visiteur** (molette, pincement).
 *
 * Ce que ce fichier prouve : la butée de recul relative au fit (AC3, AC4), la règle « un geste de
 * recul n'agrandit jamais » (AC5, D4), que la taille du contenu ne recadre toujours pas (AC6, D5),
 * que le hook sans `minZoom` se comporte comme avant (AC7), que les cadrages programmatiques gardent
 * la borne absolue (AC8, D3) et que l'ouverture reste à ×1 (AC9).
 *
 * ⛔ Ce qu'il ne prouve pas : le geste réel (pression, fluidité, `pointercancel` d'iOS). C'est le
 * gate visuel de la story (AC11) qui le juge.
 *
 * ⚠️ **Le viewport doit être SERVI** (`clientWidth`/`clientHeight` stubés) : sans mesure, `fitScale`
 * vaut `null`, le plancher relatif retombe sur `DEFAULT_MIN_SCALE` et chaque assertion de butée
 * deviendrait verte ou rouge pour la mauvaise raison.
 */
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { render, fireEvent, cleanup, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { DEFAULT_MIN_SCALE } from '@/lib/panZoomMath'
import { usePanZoom, type UsePanZoomOptions, type UsePanZoomResult } from '@/hooks/usePanZoom'

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const VW = 1000
const VH = 1000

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

/** Le dernier résultat du hook, lu par les assertions (le hook n'a pas d'autre sortie que son rendu). */
type Sonde = { courant: UsePanZoomResult | null }

function Harnais({ options, sonde }: { options: UsePanZoomOptions; sonde: Sonde }) {
  const r = usePanZoom(options)
  sonde.courant = r
  return <div ref={r.viewportRef} data-testid="viewport" {...r.pointerHandlers} />
}

/** Contenu de la taille exacte du cadre et gouttière nulle : le fit vaut exactement 1. */
const FIT_UN: UsePanZoomOptions = { contentWidth: VW, contentHeight: VH, fitPadding: 0, resetKey: 'k' }

function monter(options: UsePanZoomOptions) {
  const sonde: Sonde = { courant: null }
  const rendu = render(<Harnais options={options} sonde={sonde} />)
  const viewport = rendu.getByTestId('viewport')
  const lire = () => sonde.courant!
  const remonter = (o: UsePanZoomOptions) => rendu.rerender(<Harnais options={o} sonde={sonde} />)
  return { viewport, lire, remonter }
}

/** `n` crans de molette au centre du cadre ; `deltaY > 0` = recul. */
function molette(viewport: HTMLElement, n: number, deltaY: number) {
  for (let i = 0; i < n; i++) fireEvent.wheel(viewport, { deltaY, clientX: VW / 2, clientY: VH / 2 })
}

const doigt = (pointerId: number, x: number, y: number, isPrimary: boolean) => ({
  pointerId,
  clientX: x,
  clientY: y,
  button: 0,
  pointerType: 'touch',
  isPrimary,
})

/** Pose deux doigts symétriques autour de `(cx, cy)`, écartés de `ecart` px. */
function poserDeuxDoigts(viewport: HTMLElement, cx: number, cy: number, ecart: number) {
  fireEvent.pointerDown(viewport, doigt(1, cx - ecart / 2, cy, true))
  fireEvent.pointerDown(viewport, doigt(2, cx + ecart / 2, cy, false))
}

/** Rapproche (ou écarte) les deux doigts SYMÉTRIQUEMENT : le milieu reste en `(cx, cy)`. */
function ramenerEcart(viewport: HTMLElement, cx: number, cy: number, ecart: number) {
  fireEvent.pointerMove(viewport, doigt(1, cx - ecart / 2, cy, true))
  fireEvent.pointerMove(viewport, doigt(2, cx + ecart / 2, cy, false))
}

describe('AC3 — molette : le recul bute à `fit × minZoom`', () => {
  it('⭐ 50 crans vers l’arrière ⇒ `scale = 0,75` ; puis la molette remonte normalement', () => {
    const { viewport, lire } = monter({ ...FIT_UN, minZoom: 0.75 })
    expect(lire().fitScale).toBe(1)
    molette(viewport, 50, 100)
    expect(lire().state.scale).toBeCloseTo(0.75, 10)
    molette(viewport, 50, -100)
    expect(lire().state.scale).toBeGreaterThan(1)
  })
})

describe('AC4 — pincement : la même butée, et l’ancrage tient', () => {
  it('⭐ un pincement qui irait jusqu’à ×0,1 s’arrête à 0,75, le point sous les doigts y reste', () => {
    const { viewport, lire } = monter({ ...FIT_UN, minZoom: 0.75 })
    const avant = lire().state
    // Point de contenu sous le milieu des doigts, au départ.
    const cx = (500 - avant.tx) / avant.scale
    const cy = (500 - avant.ty) / avant.scale
    poserDeuxDoigts(viewport, 500, 500, 200)
    ramenerEcart(viewport, 500, 500, 20) // rapport 0,1
    const apres = lire().state
    expect(apres.scale).toBeCloseTo(0.75, 10)
    // La translation se calcule depuis l'échelle BORNÉE : le point reste sous le milieu.
    expect(apres.tx + apres.scale * cx).toBeCloseTo(500, 6)
    expect(apres.ty + apres.scale * cy).toBeCloseTo(500, 6)
  })
})

describe('AC5 — un geste de recul n’agrandit jamais (D4)', () => {
  /**
   * La vue est placée SOUS le plancher relatif par un changement de taille de contenu à `resetKey`
   * constant : contenu 2000² ⇒ fit 0,5 ; contenu ramené à 1000² ⇒ fit 1, plancher 0,75, mais la vue
   * reste à 0,5 (la taille du contenu ne recadre pas, D5). Sans D4, un cran de recul y ZOOMERAIT à
   * 0,75 (`clampScale(0,43, 0,75, …) = 0,75`).
   */
  function sousLePlancher() {
    const m = monter({ contentWidth: 2000, contentHeight: 2000, fitPadding: 0, resetKey: 'k', minZoom: 0.75 })
    expect(m.lire().state.scale).toBeCloseTo(0.5, 10)
    m.remonter({ ...FIT_UN, minZoom: 0.75 })
    expect(m.lire().fitScale).toBe(1)
    expect(m.lire().state.scale).toBeCloseTo(0.5, 10)
    return m
  }

  it('⭐ molette vers l’arrière ⇒ `scale` inchangé, ni plus grand ni plus petit', () => {
    const { viewport, lire } = sousLePlancher()
    molette(viewport, 5, 100)
    expect(lire().state.scale).toBeCloseTo(0.5, 10)
  })

  it('molette vers l’avant ⇒ `scale` augmente', () => {
    const { viewport, lire } = sousLePlancher()
    molette(viewport, 1, -100)
    expect(lire().state.scale).toBeGreaterThan(0.5)
  })

  it('⭐ pincement qui se referme ⇒ `scale` inchangé', () => {
    const { viewport, lire } = sousLePlancher()
    poserDeuxDoigts(viewport, 500, 500, 400)
    ramenerEcart(viewport, 500, 500, 100)
    expect(lire().state.scale).toBeCloseTo(0.5, 10)
  })

  it('le même blocage tient sous un cadrage focus programmatique plus bas que le plancher', () => {
    // Contenu 500² ⇒ fit 2, plancher 1,5 ; le cadrage focus à 1,1 passe dessous (D3).
    const { viewport, lire } = monter({ contentWidth: 500, contentHeight: 500, fitPadding: 0, resetKey: 'k', minZoom: 0.75 })
    act(() => lire().focusOnContentPoint(250, 250, { anchorXFraction: 0.5, scale: 1.1 }))
    expect(lire().state.scale).toBeCloseTo(1.1, 10)
    molette(viewport, 3, 100)
    expect(lire().state.scale).toBeCloseTo(1.1, 10)
    molette(viewport, 1, -100)
    expect(lire().state.scale).toBeGreaterThan(1.1)
  })
})

describe('AC6 — la taille du contenu ne recadre toujours pas (D5)', () => {
  it('`contentHeight` 2000 → 2400 après un zoom manuel ⇒ `scale`, `tx`, `ty` inchangés', () => {
    const { viewport, lire, remonter } = monter({
      contentWidth: 790,
      contentHeight: 2000,
      resetKey: 'k',
      minZoom: 0.75,
    })
    molette(viewport, 3, -100)
    const avant = lire().state
    remonter({ contentWidth: 790, contentHeight: 2400, resetKey: 'k', minZoom: 0.75 })
    const apres = lire().state
    expect(apres.scale).toBe(avant.scale)
    expect(apres.tx).toBe(avant.tx)
    expect(apres.ty).toBe(avant.ty)
  })

  /**
   * ⛔ **Garde statique.** Le plancher relatif dérive du fit, qui dérive de la taille du contenu : le
   * mettre dans une dépendance rendrait le cadrage réactif à la taille du contenu (l'utilisateur
   * perd sa position en dépliant une branche de l'Arbre, mesuré en revue 26-14) ou détacherait
   * l'écouteur de molette à chaque mesure. Aucun test de rendu ne voit le second défaut.
   */
  it('⛔ aucune liste de dépendances du hook ne contient le plancher relatif', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'usePanZoom.ts'), 'utf8')
    const code = src
      .split('\n')
      .filter((l) => !/^\s*(\/?\*|\/\/)/.test(l))
      .join('\n')
    const listes = [...code.matchAll(/\},\s*\[([^\]]*)\]\)/g)].map((m) => m[1])
    // Repères : l'effet de cadrage, l'effet molette et `onPointerMove` sont bien parmi elles.
    expect(listes.some((l) => /\bfocusFraming\b/.test(l))).toBe(true)
    expect(listes.some((l) => /^\s*contentWidth, contentHeight, minScale\s*$/.test(l))).toBe(true)
    expect(listes.some((l) => /\bdragThresholdPx\b/.test(l))).toBe(true)
    const fautives = listes.filter((l) => /\b(effectiveMinScale|minZoom|minScaleRef)\b/.test(l))
    expect(fautives).toEqual([])
  })
})

describe('AC7 — sans `minZoom`, rien ne bouge', () => {
  it('80 crans vers l’arrière ⇒ `scale = DEFAULT_MIN_SCALE`, comme avant', () => {
    const { viewport, lire } = monter(FIT_UN)
    molette(viewport, 80, 100)
    expect(lire().state.scale).toBe(DEFAULT_MIN_SCALE)
  })
})

describe('AC8 — les cadrages programmatiques gardent la borne absolue (D3)', () => {
  it('⭐ fit > 1,47 : `focusOnContentPoint` à 1,1 place la vue à 1,1, pas au plancher relatif', () => {
    const { lire } = monter({ contentWidth: 500, contentHeight: 500, fitPadding: 0, resetKey: 'k', minZoom: 0.75 })
    expect(lire().fitScale).toBe(2)
    act(() => lire().focusOnContentPoint(250, 250, { anchorXFraction: 0.5, scale: 1.1 }))
    expect(lire().state.scale).toBeCloseTo(1.1, 10)
  })

  it('`reset()` ramène exactement au fit publié', () => {
    const { viewport, lire } = monter({ ...FIT_UN, minZoom: 0.75 })
    molette(viewport, 20, 100)
    act(() => lire().reset())
    expect(lire().state.scale / lire().fitScale!).toBe(1)
  })
})

describe('AC9 — l’ouverture reste à ×1', () => {
  it.each([0.5, 0.75, 1])('minZoom = %s ⇒ `scale === fitScale` au repos', (minZoom) => {
    const { lire } = monter({ contentWidth: 790, contentHeight: 2000, resetKey: 'k', minZoom })
    expect(lire().fitScale).not.toBeNull()
    expect(lire().state.scale).toBe(lire().fitScale)
  })
})
