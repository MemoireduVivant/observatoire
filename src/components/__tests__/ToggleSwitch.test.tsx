// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `ToggleSwitch`, l'interrupteur du panneau « Couches » côté visiteur (story
 * `backlog-fonds-libres-10-ecran-admin-familles`, AC6 ; différé de la revue navigateur de
 * `backlog-couches-composition-admin` : un `<div onClick>` ni atteignable au clavier, ni annoncé).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ToggleSwitch from '../ToggleSwitch'

describe('AC6 : un vrai interrupteur', () => {
  it('un bouton `role="switch"`, nommé par son libellé, qui dit son état', () => {
    render(<ToggleSwitch label="Bâtiments 3D" checked={true} onChange={vi.fn()} />)
    const bascule = screen.getByRole('switch', { name: 'Bâtiments 3D' })
    expect(bascule.tagName).toBe('BUTTON')
    expect(bascule).toHaveAttribute('aria-checked', 'true')
  })

  it('le bouton et son libellé basculent, une fois chacun', () => {
    const onChange = vi.fn()
    render(<ToggleSwitch label="Communes" checked={false} onChange={onChange} />)
    fireEvent.click(screen.getByRole('switch', { name: 'Communes' }))
    fireEvent.click(screen.getByText('Communes'))
    expect(onChange.mock.calls).toEqual([[true], [true]])
  })

  it('atteignable au clavier : un bouton natif, focalisable', () => {
    render(<ToggleSwitch label="Communes" checked={false} onChange={vi.fn()} />)
    const bascule = screen.getByRole('switch', { name: 'Communes' })
    bascule.focus()
    expect(document.activeElement).toBe(bascule)
  })

  it('désactivé : ni le bouton ni le libellé ne basculent, l’aide est lue comme description', () => {
    const onChange = vi.fn()
    render(<ToggleSwitch label="Bâtiments 3D" checked={false} onChange={onChange} disabled aide="Pas de bâtiments sur ce fond de plan." />)
    const bascule = screen.getByRole('switch', { name: 'Bâtiments 3D' })
    expect(bascule).toBeDisabled()
    fireEvent.click(bascule)
    fireEvent.click(screen.getByText('Bâtiments 3D'))
    expect(onChange).not.toHaveBeenCalled()
    expect(bascule).toHaveAccessibleDescription('Pas de bâtiments sur ce fond de plan.')
  })
})
