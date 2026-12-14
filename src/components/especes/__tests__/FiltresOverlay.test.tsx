// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — `FiltresOverlay` (story prep-postepic10-13, T1/AC2/AC3/AC6).
 *
 * Trigger entonnoir + pastille (count 0/n, aria) et overlay-dialog (ouverture,
 * fermeture par croix / Escape / clic-extérieur). `FiltresPanel` est stubé : son
 * contenu (chips/dropdowns) est couvert par son propre test ; ici on isole le
 * contrat trigger ↔ dialog (a11y comprise).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../FiltresPanel', () => ({ default: () => <div data-testid="filtres-panel" /> }))

import FiltresOverlay from '../FiltresOverlay'

describe('FiltresOverlay — trigger entonnoir + pastille (AC2/AC6)', () => {
  it('count 0 : pas de pastille, aria-haspopup=dialog, aria-expanded=false', () => {
    render(<FiltresOverlay count={0} />)
    const trigger = screen.getByRole('button', { name: /^Filtres/ })
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger.getAttribute('aria-label')).toMatch(/aucun filtre actif/)
  })

  it('count n : pastille chiffrée + annonce « N filtres actifs »', () => {
    render(<FiltresOverlay count={3} />)
    const trigger = screen.getByRole('button', { name: 'Filtres — 3 filtres actifs' })
    expect(trigger).toBeInTheDocument()
    // Pastille visible (aria-hidden) portant le nombre.
    expect(screen.getByText('3')).toBeInTheDocument()
  })

  it('singulier à 1 filtre', () => {
    render(<FiltresOverlay count={1} />)
    expect(screen.getByRole('button', { name: 'Filtres — 1 filtre actif' })).toBeInTheDocument()
  })
})

describe('FiltresOverlay — overlay-dialog (AC3)', () => {
  it('clic trigger → dialog ouvert (role=dialog, aria-modal) + aria-expanded=true', () => {
    render(<FiltresOverlay count={0} />)
    fireEvent.click(screen.getByRole('button', { name: /^Filtres/ }))
    const dialog = screen.getByRole('dialog', { name: 'Filtres taxonomiques' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByTestId('filtres-panel')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Filtres/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('croix « Fermer les filtres » referme le dialog', () => {
    render(<FiltresOverlay count={0} />)
    fireEvent.click(screen.getByRole('button', { name: /^Filtres/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Fermer les filtres' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Escape referme le dialog', () => {
    render(<FiltresOverlay count={0} />)
    fireEvent.click(screen.getByRole('button', { name: /^Filtres/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('clic-extérieur referme le dialog (complément)', () => {
    render(
      <div>
        <span data-testid="outside">dehors</span>
        <FiltresOverlay count={0} />
      </div>
    )
    fireEvent.click(screen.getByRole('button', { name: /^Filtres/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.mouseDown(screen.getByTestId('outside'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('FiltresOverlay — liste portalisée du champ unifié (backlog-filtres-especes-4)', () => {
  it('un clic dans le cadre de la liste, HORS du listbox (titre, message), ne ferme pas le dialog', () => {
    render(
      <div>
        <div data-testid="recherche-taxo-unifiee-dropdown">
          <p data-testid="rien-trouve">Aucun groupe…</p>
        </div>
        <FiltresOverlay count={0} />
      </div>
    )
    fireEvent.click(screen.getByRole('button', { name: /^Filtres/ }))
    fireEvent.mouseDown(screen.getByTestId('rien-trouve'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('FiltresOverlay — bouton poubelle « Vider tous les filtres »', () => {
  it('count 0 : pas de poubelle (rien à vider)', () => {
    render(<FiltresOverlay count={0} onClearAll={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Vider tous les filtres' })).toBeNull()
  })

  it('sans onClearAll : pas de poubelle même à count > 0', () => {
    render(<FiltresOverlay count={2} />)
    expect(screen.queryByRole('button', { name: 'Vider tous les filtres' })).toBeNull()
  })

  it('count > 0 + onClearAll : la poubelle appelle le handler sans ouvrir le dialog', () => {
    const onClearAll = vi.fn()
    render(<FiltresOverlay count={2} onClearAll={onClearAll} />)
    fireEvent.click(screen.getByRole('button', { name: 'Vider tous les filtres' }))
    expect(onClearAll).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
