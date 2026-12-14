// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import type { ComputedLink } from '@nivo/tree'
import { orderLinksByPaint } from '../treeLinkPaintOrder'

// Fabrique un lien minimal : seuls `id` et `color` comptent pour le tri.
const link = (id: string, color: string): ComputedLink<unknown> =>
  ({ id, color } as unknown as ComputedLink<unknown>)

const GREY = '#dee1e6'
const isGrey = (l: ComputedLink<unknown>) => l.color === GREY

describe('treeLinkPaintOrder — orderLinksByPaint', () => {
  it('place les liens grisés avant les liens colorés (colorés peints au-dessus)', () => {
    const links = [link('a', '#2d5016'), link('b', GREY), link('c', '#7a8c4a'), link('d', GREY)]
    const out = orderLinksByPaint(links, isGrey)
    expect(out.map((l) => l.id)).toEqual(['b', 'd', 'a', 'c'])
  })

  it('tri stable : préserve l’ordre relatif d’origine dans chaque groupe', () => {
    const links = [link('g1', GREY), link('c1', '#111'), link('g2', GREY), link('c2', '#222'), link('g3', GREY)]
    const out = orderLinksByPaint(links, isGrey)
    expect(out.map((l) => l.id)).toEqual(['g1', 'g2', 'g3', 'c1', 'c2'])
  })

  it('aucun lien grisé (pas de focus) → ordre inchangé', () => {
    const links = [link('a', '#111'), link('b', '#222'), link('c', '#333')]
    const out = orderLinksByPaint(links, isGrey)
    expect(out.map((l) => l.id)).toEqual(['a', 'b', 'c'])
  })

  it('tous grisés → ordre inchangé', () => {
    const links = [link('a', GREY), link('b', GREY)]
    const out = orderLinksByPaint(links, isGrey)
    expect(out.map((l) => l.id)).toEqual(['a', 'b'])
  })

  it('tableau vide → tableau vide', () => {
    expect(orderLinksByPaint([], isGrey)).toEqual([])
  })

  it('ne mute pas le tableau d’entrée', () => {
    const links = [link('a', '#111'), link('b', GREY)]
    const snapshot = links.map((l) => l.id)
    orderLinksByPaint(links, isGrey)
    expect(links.map((l) => l.id)).toEqual(snapshot)
  })
})
