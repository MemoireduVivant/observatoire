// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Libellé de la pilule de retour du territoire (`useDrillBack`) : il nomme le niveau où le clic
 * RAMÈNE, jamais celui qu'on quitte. Capture du 2026-10-19 : descendu dans « Chordés », la pilule
 * disait « ← Chordés » au lieu de « ← Animaux ».
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { libelleRetourTerritoire, RACINE_RETOUR_TERRITOIRE, useDrillBack } from '@/hooks/useDrillBack'
import { useAppStore } from '@/store/useAppStore'
import { translateTaxonLabel } from '@/utils/formatters'

type Cle = 'selectedGroupe' | 'selectedGroup2' | 'selectedOrdre' | 'selectedFamille' | 'selectedClasse' | 'selectedPhylum' | 'selectedRegne'
const filtres = (o: Partial<Record<Cle, string>>) => ({
  selectedGroupe: null,
  selectedGroup2: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedClasse: null,
  selectedPhylum: null,
  selectedRegne: null,
  ...o,
})

describe('libelleRetourTerritoire', () => {
  it('plancher : aucune pilule', () => {
    expect(libelleRetourTerritoire(filtres({}))).toBeNull()
    expect(libelleRetourTerritoire(filtres({ selectedRegne: 'Animalia' }))).toBeNull()
  })

  it('un cran, règne filtré : le règne, traduit', () => {
    expect(libelleRetourTerritoire(filtres({ selectedRegne: 'Animalia', selectedGroupe: 'Chordés' }))).toBe('Animaux')
  })

  it('un cran, sans règne : la racine', () => {
    expect(libelleRetourTerritoire(filtres({ selectedGroupe: 'Chordés' }))).toBe(RACINE_RETOUR_TERRITOIRE)
    expect(RACINE_RETOUR_TERRITOIRE).toBe('Tous les groupes')
  })

  it('un cran, embranchement posé hors chaîne (Sankey) : l’embranchement, qui reste filtré', () => {
    expect(
      libelleRetourTerritoire(filtres({ selectedRegne: 'Animalia', selectedPhylum: 'Chordata', selectedGroupe: 'Chordés' })),
    ).toBe('Chordés')
    expect(libelleRetourTerritoire(filtres({ selectedClasse: 'Aves', selectedGroupe: 'Chordés' }))).toBe('Oiseaux')
  })

  it('deux crans : le cran du dessus', () => {
    expect(libelleRetourTerritoire(filtres({ selectedGroupe: 'Chordés', selectedGroup2: 'Oiseaux' }))).toBe('Chordés')
  })

  it('cran sauté (ordre sans group2) : le filtre actif suivant', () => {
    expect(libelleRetourTerritoire(filtres({ selectedGroupe: 'Chordés', selectedOrdre: 'Passeriformes' }))).toBe('Chordés')
  })

  it('une famille sous un ordre : l’ordre, traduit s’il est connu, latin sinon', () => {
    expect(translateTaxonLabel('Odonata')).not.toBe('Odonata') // garde : la traduction existe
    expect(libelleRetourTerritoire(filtres({ selectedOrdre: 'Odonata', selectedFamille: 'Aeshnidae' }))).toBe(translateTaxonLabel('Odonata'))
    expect(libelleRetourTerritoire(filtres({ selectedOrdre: 'OrdreInconnu', selectedFamille: 'X' }))).toBe('OrdreInconnu')
  })
})

describe('useDrillBack : libellé et filtre retiré restent synchrones', () => {
  beforeEach(() => {
    useAppStore.setState((s) => ({ filters: { ...s.filters, selectedRegne: 'Animalia', selectedGroupe: 'Chordés', selectedGroup2: 'Oiseaux' } }))
  })

  it('annonce la destination, et le clic y ramène en retirant le seul cran le plus profond', () => {
    const onDrillChange = vi.fn()
    renderHook(() => useDrillBack(onDrillChange))
    const [label, onBack] = onDrillChange.mock.calls.at(-1)!
    expect(label).toBe('Chordés')
    act(() => onBack())
    const f = useAppStore.getState().filters
    expect(f.selectedGroup2).toBeNull()
    expect(f.selectedGroupe).toBe('Chordés')
    expect(onDrillChange.mock.calls.at(-1)![0]).toBe('Animaux')
  })
})
