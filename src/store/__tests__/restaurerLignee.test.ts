// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-vue-derivee-du-filtre-2` (H5) : restaurer une lignée depuis une entrée
 * d'historique. `setLineageFocus` pose UNE clé et vide les autres ; une lignée posée par les
 * listes déroulantes peut en porter plusieurs, multi-valuées : il faut une action dédiée, jumelle
 * de `clearTaxoLineage`.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useAppStore } from '../useAppStore'

beforeEach(() => {
  useAppStore.getState().setIsViewLocked(false)
  useAppStore.getState().clearFilters()
})

const LIGNEE = {
  selectedRegne: 'Animalia',
  selectedPhylum: null,
  selectedClasse: ['Aves', 'Insecta'],
  selectedOrdre: null,
  selectedFamille: null,
}

describe('restaurerLignee', () => {
  it('pose une lignée multi-clés multi-valuée telle quelle', () => {
    useAppStore.getState().restaurerLignee(LIGNEE)
    const f = useAppStore.getState().filters
    expect(f.selectedRegne).toBe('Animalia')
    expect(f.selectedClasse).toEqual(['Aves', 'Insecta'])
    expect(f.selectedOrdre).toBeNull()
  })

  it('remplace la lignée précédente, clés absentes remises à null', () => {
    useAppStore.getState().setLineageFocus('selectedFamille', 'Turdidae')
    useAppStore.getState().restaurerLignee({ ...LIGNEE, selectedClasse: null })
    expect(useAppStore.getState().filters.selectedFamille).toBeNull()
    expect(useAppStore.getState().filters.selectedClasse).toBeNull()
  })

  it('recalcule `activeFilters`', () => {
    useAppStore.getState().restaurerLignee(LIGNEE)
    const actifs = useAppStore.getState().filters.activeFilters
    expect(actifs).toContain('selectedRegne')
    expect(actifs).toContain('selectedClasse')
    expect(actifs).not.toContain('selectedOrdre')
  })

  it('ne touche pas aux filtres hors lignée', () => {
    useAppStore.getState().setFilter('selectedGroup2', 'Oiseaux')
    useAppStore.getState().restaurerLignee(LIGNEE)
    expect(useAppStore.getState().filters.selectedGroup2).toBe('Oiseaux')
  })

  it('inerte sous `isViewLocked`, comme `setLineageFocus`', () => {
    useAppStore.getState().setIsViewLocked(true)
    useAppStore.getState().restaurerLignee(LIGNEE)
    expect(useAppStore.getState().filters.selectedRegne).toBeNull()
  })
})
