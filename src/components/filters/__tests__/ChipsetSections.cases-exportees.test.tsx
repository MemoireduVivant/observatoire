// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-25 : `CaseActive` et `CaseInactive` sont exportées pour l'aperçu de la page
 * Couleurs de l'admin, qui montre les vraies cases du chipset. Leurs contrats (`data-testid`,
 * `data-cle`, nom accessible) ne bougent pas.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CaseActive, CaseInactive } from '../ChipsetSections'

describe('ChipsetSections : cases exportées', () => {
  it('CaseActive rend son `data-testid`, sa clé et sa croix de retrait', () => {
    const onRetirer = vi.fn()
    render(<CaseActive cas={{ key: 'k1', label: 'Espèces protégées' }} position={1} total={1} onRetirer={onRetirer} />)
    const cas = screen.getByTestId('chipset-case-active')
    expect(cas.getAttribute('data-cle')).toBe('k1')
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Espèces protégées' }))
    expect(onRetirer).toHaveBeenCalledWith('k1')
  })

  it('CaseInactive rend son `data-testid`, sa clé et son nom accessible', () => {
    const onAfficher = vi.fn()
    render(<CaseInactive cas={{ key: 'k2', label: 'Phénologie' }} onAfficher={onAfficher} />)
    const cas = screen.getByTestId('chipset-case-inactive')
    expect(cas.getAttribute('data-cle')).toBe('k2')
    fireEvent.click(screen.getByRole('button', { name: 'Afficher Phénologie' }))
    expect(onAfficher).toHaveBeenCalledWith('k2')
  })
})

/**
 * Story backlog-admin-20 : la case décochée est grise, opaque, réglable par le jeton
 * `--color-stat-inactive`. ⚠️ L'ancien `opacity: 0.7` atténuait aussi le libellé blanc : le
 * remplacer par un alpha sur le fond referait la même perte de lisibilité.
 */
describe('CaseInactive : fond opaque au jeton des statistiques non affichées (story 20, AC2)', () => {
  it('fond `var(--color-stat-inactive)`, sans opacité ni brun', () => {
    render(<CaseInactive cas={{ key: 'k2', label: 'Phénologie' }} onAfficher={vi.fn()} />)
    const cas = screen.getByTestId('chipset-case-inactive')
    expect(cas.style.backgroundColor).toBe('var(--color-stat-inactive)')
    expect(cas.style.opacity).toBe('')
    expect(cas.getAttribute('style') ?? '').not.toMatch(/rgba\(139,\s*69,\s*19/)
  })

  it('libellé blanc, bordure `white/30` et survol inchangés', () => {
    render(<CaseInactive cas={{ key: 'k2', label: 'Phénologie' }} onAfficher={vi.fn()} />)
    const classes = screen.getByTestId('chipset-case-inactive').className
    for (const c of ['text-white', 'border-white/30', 'hover:shadow-md', 'hover:scale-105']) expect(classes).toContain(c)
  })

  it('repli « cette statistique » du nom accessible inchangé (AC5)', () => {
    render(<CaseInactive cas={{ key: 'k3', label: '' }} onAfficher={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Afficher cette statistique' })).toBeDefined()
  })
})
