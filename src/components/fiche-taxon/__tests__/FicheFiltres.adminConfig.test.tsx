// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — FicheFiltres, câblage admin `filters_config_fiche` (story 12-2b / AC3).
 * Vérifie : axes masqués (contrôle absent), ordre du config, garde `return null`,
 * et NON-PURGE de l'état (deep-link préservé : masquer ≠ réinitialiser).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

const reset = vi.fn()
const resetGeographic = vi.fn()
const setAnnee = vi.fn()
const applyFilterEvent = vi.fn()
let ficheFilters = {
  filters: { geographic: null as unknown, temporal: null as unknown, annee: null as { min: number | null; max: number | null } | null },
  applyFilterEvent,
  setAnnee,
  resetGeographic,
  reset,
  isEmpty: true,
}
vi.mock('@/hooks/useFicheFilters', () => ({
  useFicheFilters: () => ficheFilters,
}))

vi.mock('../TerritoireTypeahead', () => ({
  default: () => <div data-testid="territoire-typeahead" />,
}))

import FicheFiltres from '../FicheFiltres'

const TERRITOIRES = [{ code_zone: '80021', nom_zone: 'Amiens' }]
const MONTHS = [1, 2, 3]
const YEARS = [2000, 2024]

beforeEach(() => {
  reset.mockClear()
  resetGeographic.mockClear()
  setAnnee.mockClear()
  applyFilterEvent.mockClear()
  ficheFilters = {
    filters: { geographic: null, temporal: null, annee: null },
    applyFilterEvent,
    setAnnee,
    resetGeographic,
    reset,
    isEmpty: true,
  }
})

describe('FicheFiltres — câblage filters_config_fiche', () => {
  // story 18-39 (AC1) — labels gris « Lieu » / « Mois » supprimés : la présence d'un axe se prouve
  // désormais par son CONTRÔLE (typeahead mocké / combobox mois / input année par aria-label),
  // plus par un texte de label.
  it('INV-E : sans `axes`, les 3 axes sont rendus', () => {
    render(<FicheFiltres availableTerritoires={TERRITOIRES} availableMonths={MONTHS} availableYears={YEARS} />)
    expect(screen.getByTestId('territoire-typeahead')).toBeTruthy()
    expect(screen.getByRole('combobox', { name: "Mois d'observation" })).toBeTruthy()
    expect(screen.getByLabelText("Depuis l'année")).toBeTruthy()
  })

  it('toggle off mois → bloc Mois ABSENT, lieu + année présents', () => {
    render(
      <FicheFiltres
        availableTerritoires={TERRITOIRES}
        availableMonths={MONTHS}
        availableYears={YEARS}
        axes={['lieu', 'annee']}
      />,
    )
    expect(screen.getByTestId('territoire-typeahead')).toBeTruthy()
    // story 18-21/18-39 — MOIS = dropdown (`MonthSelect`) : l'absence se prouve par le combobox
    // « Mois d'observation » absent (plus de label gris « Mois » à interroger).
    expect(screen.queryByRole('combobox', { name: "Mois d'observation" })).toBeNull()
  })

  it('reorder (annee avant lieu) → ordre des contrôles respecté', () => {
    render(
      <FicheFiltres
        availableTerritoires={TERRITOIRES}
        availableMonths={MONTHS}
        availableYears={YEARS}
        axes={['annee', 'lieu', 'mois']}
      />,
    )
    const annee = screen.getByLabelText("Depuis l'année")
    const lieu = screen.getByTestId('territoire-typeahead')
    // L'année précède le lieu dans le DOM (DOCUMENT_POSITION_FOLLOWING = 4).
    expect(annee.compareDocumentPosition(lieu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('garde `return null` : tous axes masqués → rien rendu', () => {
    const { container } = render(
      <FicheFiltres
        availableTerritoires={TERRITOIRES}
        availableMonths={MONTHS}
        availableYears={YEARS}
        axes={[]}
      />,
    )
    expect(container.querySelector('[data-testid="fiche-filtres"]')).toBeNull()
  })

  it('deep-link préservé : axe mois masqué AVEC filtre temporel actif → état NON purgé', () => {
    // Filtre temporel posé (deep-link) mais mois masqué-admin.
    ficheFilters.filters.temporal = [2]
    ficheFilters.isEmpty = false
    render(
      <FicheFiltres
        availableTerritoires={TERRITOIRES}
        availableMonths={MONTHS}
        availableYears={YEARS}
        axes={['lieu', 'annee']}
      />,
    )
    // Le contrôle Mois est absent…
    expect(screen.queryByText('Mois')).toBeNull()
    // …mais aucun reset n'est déclenché (masquer ≠ réinitialiser).
    expect(reset).not.toHaveBeenCalled()
    expect(resetGeographic).not.toHaveBeenCalled()
    expect(setAnnee).not.toHaveBeenCalled()
  })
})
