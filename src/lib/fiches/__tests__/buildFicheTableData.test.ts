// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `buildFicheTableData` : alias fiche de `projeterTable` sans contexte (story
 * `backlog-vue-tableau-1`, D1-1). Les cas par famille vivent dans
 * `src/lib/charts/__tests__/projeterTable.test.ts`.
 */
import { describe, it, expect } from 'vitest'
import { buildFicheTableData, FICHE_HEAVY_PRESENTATION_KINDS } from '../buildFicheTableData'
import { projeterTable } from '@/lib/charts/projeterTable'
import { FICHE_TABLE_PRESENTATION_KINDS } from '@/lib/charts/presentationKind'

const PROPS = {
  bar: { data: [{ year: '2020', Observations: 5 }], keys: ['Observations'] },
  line: { data: [{ id: 'Observations', data: [{ x: 'Jan', y: 5 }] }] },
  pie: { data: [{ id: 'Oiseaux', value: 10 }] },
}

describe('buildFicheTableData : alias de projeterTable sans contexte (D1-1)', () => {
  it('rend exactement la projection commune', () => {
    for (const [famille, props] of Object.entries(PROPS)) {
      expect(buildFicheTableData(famille, props)).toEqual(projeterTable(famille, props, undefined))
    }
  })

  it('famille inconnue ou props vides ⇒ null', () => {
    expect(buildFicheTableData('inconnu', PROPS.bar)).toBeNull()
    expect(buildFicheTableData('bar', {})).toBeNull()
  })
})

describe('buildFicheTableData : échappatoire heavy ≤2 (19-3, AC17)', () => {
  it('la cible heavy est vide (cap ≤2)', () => {
    expect(FICHE_HEAVY_PRESENTATION_KINDS.length).toBeLessThanOrEqual(2)
    expect(FICHE_HEAVY_PRESENTATION_KINDS.length).toBe(0)
  })

  it('aucune famille heavy hors de l’ensemble fermé', () => {
    for (const k of FICHE_HEAVY_PRESENTATION_KINDS) expect(FICHE_TABLE_PRESENTATION_KINDS).toContain(k)
  })
})
