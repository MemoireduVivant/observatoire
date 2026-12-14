// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le pied du menu de la page (story backlog-bandeau-3, D3-11, D-S26) : la variante `menu` de
 * `FilterSheetFooter`, et la non-régression du pied de toujours.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import FilterSheetFooter from '../FilterSheetFooter'
import { FeuilleEcranSuivant, useEcranSuivant } from '../FeuilleEcranSuivant'

function CompteLu() {
  return <p data-testid="compte">{useEcranSuivant()?.compte ?? 'aucun'}</p>
}

describe('FilterSheetFooter · variante menu', () => {
  it('un seul bouton, « Voir N observations », sur l’accent, qui ferme ; pas de « Tout effacer »', () => {
    const onClose = vi.fn()
    const onClearAll = vi.fn()
    render(<FilterSheetFooter variante="menu" nbObs={47003} onClose={onClose} onClearAll={onClearAll} />)
    const pied = screen.getByTestId('filter-sheet-footer')
    expect(within(pied).getAllByRole('button')).toHaveLength(1)
    const bouton = screen.getByTestId('filter-sheet-close-footer')
    expect(bouton.textContent).toBe('Voir 47 003 observations')
    expect(bouton.className).toContain('bg-(--color-accent)')
    expect(bouton.className).toContain('text-(--color-on-accent)')
    expect(bouton.className).not.toContain('bg-gradient-primary')
    fireEvent.click(bouton)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onClearAll).not.toHaveBeenCalled()
  })

  it('à 0 avec un filtre actif : « Effacer les filtres », qui efface sans fermer', () => {
    const onClose = vi.fn()
    const onClearAll = vi.fn()
    render(<FilterSheetFooter variante="menu" nbObs={0} onClose={onClose} onClearAll={onClearAll} />)
    const bouton = screen.getByTestId('filter-sheet-close-footer')
    expect(bouton.textContent).toBe('Effacer les filtres')
    fireEvent.click(bouton)
    expect(onClearAll).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('à 0 sans rien à effacer : « Voir 0 observation », au singulier', () => {
    render(<FilterSheetFooter variante="menu" nbObs={0} onClose={() => {}} />)
    expect(screen.getByTestId('filter-sheet-close-footer').textContent).toBe('Voir 0 observation')
  })

  it('sans nombre : « Fermer », jamais un 0 fabriqué', () => {
    render(<FilterSheetFooter variante="menu" onClose={() => {}} />)
    expect(screen.getByTestId('filter-sheet-close-footer').textContent).toBe('Fermer')
  })

  it('publie son nombre pour les écrans de choix (smartphone-5, D6)', () => {
    render(
      <FeuilleEcranSuivant>
        <FilterSheetFooter variante="menu" nbObs={1234} onClose={() => {}} />
        <CompteLu />
      </FeuilleEcranSuivant>,
    )
    expect(screen.getByTestId('compte').textContent).toBe('1 234 observations')
  })
})

describe('FilterSheetFooter · variante feuille (défaut), inchangée', () => {
  it('« Tout effacer » et « Fermer · N observations », jamais « Voir »', () => {
    render(<FilterSheetFooter nbObs={12} onClose={() => {}} onClearAll={() => {}} />)
    const pied = screen.getByTestId('filter-sheet-footer')
    expect(pied.hasAttribute('data-variante')).toBe(false)
    expect(within(pied).getByRole('button', { name: 'Tout effacer les filtres' })).toBeTruthy()
    const fermer = screen.getByTestId('filter-sheet-close-footer')
    expect(fermer.textContent).toBe('Fermer · 12 observations')
    expect(fermer.textContent).not.toMatch(/Voir/)
  })
})

describe('FilterSheetFooter · variante menu, compte d’espèces (backlog-bandeau-7, D7-9)', () => {
  it('« Voir 1 106 espèces », prioritaire sur nbObs, et publié tel quel', () => {
    const onClose = vi.fn()
    render(
      <FeuilleEcranSuivant>
        <FilterSheetFooter variante="menu" nbObs={47003} compte={{ n: 1106, libelle: '1 106 espèces' }} onClose={onClose} />
        <CompteLu />
      </FeuilleEcranSuivant>,
    )
    const bouton = screen.getByTestId('filter-sheet-close-footer')
    expect(bouton.textContent).toBe('Voir 1 106 espèces')
    expect(screen.getByTestId('compte').textContent).toBe('1 106 espèces')
    fireEvent.click(bouton)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('à 0 avec un filtre actif : « Effacer les filtres » ; sans compte : « Fermer »', () => {
    const onClearAll = vi.fn()
    const { rerender } = render(<FilterSheetFooter variante="menu" compte={{ n: 0, libelle: '0 espèce' }} onClose={() => {}} onClearAll={onClearAll} />)
    fireEvent.click(screen.getByTestId('filter-sheet-close-footer'))
    expect(onClearAll).toHaveBeenCalledTimes(1)
    rerender(<FilterSheetFooter variante="menu" onClose={() => {}} />)
    expect(screen.getByTestId('filter-sheet-close-footer').textContent).toBe('Fermer')
  })

  it('variante feuille : compte ignoré, le pied de toujours', () => {
    render(<FilterSheetFooter nbObs={12} compte={{ n: 3, libelle: '3 espèces' }} onClose={() => {}} />)
    expect(screen.getByTestId('filter-sheet-close-footer').textContent).not.toContain('espèces')
  })
})
