// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi } from 'vitest'

vi.mock('@nivo/sankey', () => ({ ResponsiveSankey: () => null }))
vi.mock('../../NoDataAnimation', () => ({ default: () => null }))

import { filtresHorsPropre } from '../SankeyGroupesStatuts'
import type { FilterState, SpeciesData } from '../../../types'

const filtres = (overrides: Partial<FilterState> = {}) => ({
  selectedMois: null,
  anneeDebut: 2000,
  anneeFin: null,
  selectedGroupe: null,
  selectedGroup2: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  ...overrides,
}) as unknown as FilterState

const espece = (cdRef: string, ordre: string | undefined, famille: string) =>
  [cdRef, { cdRef, ordre, famille } as unknown as SpeciesData] as const

const especes = new Map([
  espece('1', 'Accipitriformes', 'Accipitridae'),
  espece('2', 'Accipitriformes', 'Pandionidae'),
  espece('3', 'Passeriformes', 'Turdidae'),
  espece('4', 'Strigiformes', 'Strigidae'),
  espece('5', undefined, 'SansOrdre'),
])

describe('filtresHorsPropre (Sankey Groupes → Statuts)', () => {
  it('famille posée seule : retire la famille et borne aux ordres des familles retenues', () => {
    const f = filtresHorsPropre(filtres({ selectedFamille: 'Accipitridae' }), 'selectedFamille', especes)
    expect(f.selectedFamille).toBeNull()
    expect(f.selectedOrdre).toEqual(['Accipitriformes'])
    expect(f.anneeDebut).toBe(2000)
  })

  it('familles multiples de deux ordres : borne aux deux ordres', () => {
    const f = filtresHorsPropre(
      filtres({ selectedFamille: ['Accipitridae', 'Strigidae'] as unknown as string }),
      'selectedFamille',
      especes,
    )
    expect(f.selectedOrdre).toEqual(['Accipitriformes', 'Strigiformes'])
  })

  it('ordre déjà posé (arrivée par le drill) : ne touche pas à l\'ordre', () => {
    const f = filtresHorsPropre(
      filtres({ selectedOrdre: 'Accipitriformes', selectedFamille: 'Accipitridae' }),
      'selectedFamille',
      especes,
    )
    expect(f.selectedOrdre).toBe('Accipitriformes')
    expect(f.selectedFamille).toBeNull()
  })

  it('famille sans ordre connu (trou de rang TaxRef) : garde la famille plutôt que tout montrer', () => {
    const f = filtresHorsPropre(filtres({ selectedFamille: 'SansOrdre' }), 'selectedFamille', especes)
    expect(f.selectedFamille).toBe('SansOrdre')
    expect(f.selectedOrdre).toBeNull()
  })

  it('autre niveau : retire la clé propre et la Liste rouge, rien d\'autre', () => {
    const f = filtresHorsPropre(
      filtres({ selectedClasse: 'Aves', selectedRedListCategory: 'VU' }),
      'selectedOrdre',
      especes,
    )
    expect(f.selectedClasse).toBe('Aves')
    expect(f.selectedOrdre).toBeNull()
    expect(f.selectedRedListCategory).toBeNull()
  })
})
