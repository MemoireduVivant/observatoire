// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin`. Noyau du **recul maximal réglable** :
 * `MIN_ZOOM_CHOICES` (la liste unique), `resolveMinZoom` (le juge), `readStoredMinZoom` (la source).
 *
 * ⭐ Une seule liste à l'écriture et à la lecture (B2) : si l'écriture acceptait une valeur que la
 * lecture n'honore pas, ou l'inverse, l'écran admin et le public divergeraient en silence. Les trois
 * ensembles (schéma, résolveur, options de l'écran) sont comparés dans `minZoomUneSeuleListe.test.ts`.
 */
import { describe, it, expect } from 'vitest'
import {
  DEFAULT_MIN_ZOOM,
  MIN_ZOOM_CHOICES,
  readStoredMinZoom,
  resolveMinZoom,
} from '../zoomLimits'

describe('`MIN_ZOOM_CHOICES` : trois valeurs exactes, le défaut en fait partie', () => {
  it('contient ×1, ×0,75 et ×0,5, dans cet ordre (du plus serré au plus large)', () => {
    expect([...MIN_ZOOM_CHOICES]).toEqual([1, 0.75, 0.5])
  })

  it('⭐ le défaut est un des choix (sinon l’écran ne saurait pas le cocher)', () => {
    expect(MIN_ZOOM_CHOICES).toContain(DEFAULT_MIN_ZOOM)
  })

  it('tout choix est dans ]0 ; 1] : ouvrir à ×1 reste toujours possible', () => {
    for (const v of MIN_ZOOM_CHOICES) {
      expect(v).toBeGreaterThan(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })
})

describe('AC1 : `resolveMinZoom` : hors liste ⇒ défaut, jamais un clamp, jamais un throw', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
  ])('%s ⇒ défaut ×0,75', (_nom, raw) => {
    expect(resolveMinZoom(raw)).toBe(DEFAULT_MIN_ZOOM)
  })

  it.each([1, 0.75, 0.5])('%s ⇒ lui-même', (v) => {
    expect(resolveMinZoom(v)).toBe(v)
  })

  it.each([
    ['0.6', 0.6],
    ['0.25', 0.25],
    ['0', 0],
    ['-1', -1],
    ['1.5', 1.5],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['"0.75"', '0.75'],
    ['{}', {}],
  ])('%s ⇒ défaut ×0,75', (_nom, raw) => {
    expect(resolveMinZoom(raw)).toBe(DEFAULT_MIN_ZOOM)
  })

  it('ne throw jamais, même sur un objet piégé', () => {
    const piege = {
      valueOf() {
        throw new Error('boom')
      },
    }
    expect(() => resolveMinZoom(piege)).not.toThrow()
    expect(resolveMinZoom(piege)).toBe(DEFAULT_MIN_ZOOM)
  })

  it('l’ensemble honoré est EXACTEMENT `MIN_ZOOM_CHOICES` (AC4, côté lecture)', () => {
    const candidats = [0, 0.1, 0.25, 0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1, 1.25, 2]
    const honores = candidats.filter((v) => resolveMinZoom(v) === v && v !== DEFAULT_MIN_ZOOM)
    const attendus = MIN_ZOOM_CHOICES.filter((v) => v !== DEFAULT_MIN_ZOOM)
    expect(honores).toEqual([...attendus].sort((a, b) => a - b))
  })
})

describe('AC2 : `readStoredMinZoom` : la valeur STOCKÉE à la racine, ou `undefined`', () => {
  it('rend le nombre stocké à `raw.min_zoom`', () => {
    expect(readStoredMinZoom({ min_zoom: 0.5 })).toBe(0.5)
    expect(readStoredMinZoom({ min_zoom: 1, tree: { max_zoom: 4 } })).toBe(1)
  })

  it('⭐ rend la valeur stockée, PAS résolue (`0.6` stocké ⇒ `0.6`)', () => {
    // Le seul juge est `resolveMinZoom`, appelé au plus près du rendu.
    expect(readStoredMinZoom({ min_zoom: 0.6 })).toBe(0.6)
  })

  it('absent, ou pas un nombre ⇒ `undefined`', () => {
    expect(readStoredMinZoom({})).toBeUndefined()
    expect(readStoredMinZoom({ min_zoom: '0.75' })).toBeUndefined()
    expect(readStoredMinZoom({ min_zoom: null })).toBeUndefined()
  })

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['nombre', 0.5],
    ['chaîne', 'min_zoom'],
    ['booléen', true],
  ])('`raw` non objet (%s) ⇒ `undefined`', (_nom, raw) => {
    expect(readStoredMinZoom(raw)).toBeUndefined()
  })

  it('⛔ ne lit jamais sous un bloc de représentation', () => {
    expect(readStoredMinZoom({ radial: { min_zoom: 0.5 }, tree: { min_zoom: 1 } })).toBeUndefined()
  })
})
