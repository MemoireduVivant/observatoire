// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `regrouperAutres` (story `backlog-vue-tableau-4`, D4-3) : le pliage « Autres < 2 % » sort de la
 * présentation du camembert pour que la Vue tableau plie comme le graphique.
 */
import { describe, it, expect } from 'vitest'
import { ID_AUTRES, regrouperAutres, SEUIL_AUTRES } from '../regroupementAutres'

describe('regrouperAutres', () => {
  it('plie les marques sous le seuil en une marque « Autres », en dernier, ordre conservé', () => {
    const r = regrouperAutres([{ id: 'A', value: 90 }, { id: 'B', value: 8 }, { id: 'C', value: 1 }, { id: 'D', value: 1 }], SEUIL_AUTRES)
    expect(r.map((d) => [d.id, d.value])).toEqual([['A', 90], ['B', 8], [ID_AUTRES, 2]])
    const autres = r[2] as { membres: { id: string }[]; regroupe: boolean }
    expect(autres.regroupe).toBe(true)
    expect(autres.membres.map((m) => m.id)).toEqual(['C', 'D'])
  })

  it('aucune marque sous le seuil : rien à plier', () => {
    expect(regrouperAutres([{ id: 'A', value: 5 }, { id: 'B', value: 5 }], SEUIL_AUTRES).map((d) => d.id)).toEqual(['A', 'B'])
  })

  it('total nul : aucune marque', () => {
    expect(regrouperAutres([{ id: 'A', value: 0 }], SEUIL_AUTRES)).toEqual([])
  })
})
