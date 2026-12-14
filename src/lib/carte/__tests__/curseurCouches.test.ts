// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-cliquables-3 (AC1, AC2) : la main sur les couches cliquables d'une carte, par un
 * seul helper. Carte factice minimale : `on` / `off` par couche, un canevas, et l'émission des
 * `mouseenter` / `mouseleave` d'une couche. Aucune dépendance à MapLibre.
 */
import { describe, it, expect, vi } from 'vitest'
import type { Map as CarteMapLibre } from 'maplibre-gl'
import { brancherCurseurCouches } from '../curseurCouches'
import { CURSOR_CLICKABLE } from '@/components/dashboards/representations/gestureAffordance'

type Ecouteur = () => void

function carteFactice() {
  const ecouteurs = new Map<string, Set<Ecouteur>>()
  const cle = (evt: string, couche: string) => `${evt}|${couche}`
  const canvas = document.createElement('canvas')
  const absentes = new Set<string>()
  const map = {
    on: vi.fn((evt: string, couche: string, fn: Ecouteur) => {
      if (!ecouteurs.has(cle(evt, couche))) ecouteurs.set(cle(evt, couche), new Set())
      ecouteurs.get(cle(evt, couche))!.add(fn)
      return map
    }),
    off: vi.fn((evt: string, couche: string, fn: Ecouteur) => {
      ecouteurs.get(cle(evt, couche))?.delete(fn)
      return map
    }),
    getCanvas: () => canvas,
    getLayer: (id: string) => (absentes.has(id) ? undefined : { id }),
  }
  return {
    carte: map as unknown as CarteMapLibre,
    curseur: () => canvas.style.cursor,
    entrer: (couche: string) => ecouteurs.get(cle('mouseenter', couche))?.forEach((fn) => fn()),
    sortir: (couche: string) => ecouteurs.get(cle('mouseleave', couche))?.forEach((fn) => fn()),
    retirerCouche: (couche: string) => absentes.add(couche),
    nbEcouteurs: () => [...ecouteurs.values()].reduce((n, s) => n + s.size, 0),
  }
}

describe('brancherCurseurCouches', () => {
  it('ne garde pas la main pour une couche retirée du style pendant le survol', () => {
    const c = carteFactice()
    brancherCurseurCouches(c.carte, ['A', 'B'])
    c.entrer('A')
    c.entrer('B')
    c.retirerCouche('A')
    c.sortir('B')
    expect(c.curseur()).toBe('')
  })

  it('pose la main à l’entrée sur une couche branchée, la retire à la sortie', () => {
    const c = carteFactice()
    brancherCurseurCouches(c.carte, ['A'])
    c.entrer('A')
    expect(c.curseur()).toBe(CURSOR_CLICKABLE)
    c.sortir('A')
    expect(c.curseur()).toBe('')
  })

  it('garde la main quand la souris passe d’une couche cliquable à une autre (le défaut latent)', () => {
    const c = carteFactice()
    brancherCurseurCouches(c.carte, ['A', 'B'])
    c.entrer('A')
    c.entrer('B')
    c.sortir('A')
    expect(c.curseur()).toBe(CURSOR_CLICKABLE)
    c.sortir('B')
    expect(c.curseur()).toBe('')
  })

  it('tient un seul ensemble par carte, même à travers deux appels', () => {
    const c = carteFactice()
    brancherCurseurCouches(c.carte, ['A'])
    brancherCurseurCouches(c.carte, ['B'])
    c.entrer('A')
    c.entrer('B')
    c.sortir('A')
    expect(c.curseur()).toBe(CURSOR_CLICKABLE)
  })

  it('ne partage pas l’ensemble entre deux cartes', () => {
    const c1 = carteFactice()
    const c2 = carteFactice()
    brancherCurseurCouches(c1.carte, ['A'])
    brancherCurseurCouches(c2.carte, ['A'])
    c1.entrer('A')
    c2.entrer('A')
    c2.sortir('A')
    expect(c2.curseur()).toBe('')
    expect(c1.curseur()).toBe(CURSOR_CLICKABLE)
  })

  it('un branchement répété (couches recréées) ne laisse pas la main collée', () => {
    const c = carteFactice()
    brancherCurseurCouches(c.carte, ['A'])
    brancherCurseurCouches(c.carte, ['A'])
    c.entrer('A')
    c.sortir('A')
    expect(c.curseur()).toBe('')
  })

  it('le détacheur coupe les écouteurs et retire ses couches de l’ensemble', () => {
    const c = carteFactice()
    const detacher = brancherCurseurCouches(c.carte, ['A', 'B'])
    expect(c.nbEcouteurs()).toBe(4)
    c.entrer('A')
    detacher()
    expect(c.nbEcouteurs()).toBe(0)
    expect(c.curseur()).toBe('')
    c.entrer('B')
    expect(c.curseur()).toBe('')
  })

  it('le détacheur garde la main due à une couche d’un autre branchement', () => {
    const c = carteFactice()
    const detacherA = brancherCurseurCouches(c.carte, ['A'])
    brancherCurseurCouches(c.carte, ['B'])
    c.entrer('A')
    c.entrer('B')
    detacherA()
    expect(c.curseur()).toBe(CURSOR_CLICKABLE)
  })
})
