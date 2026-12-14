// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-09 (AC4) : `AdminToggle`, l'interrupteur unique de l'admin.
 *
 * Patron : `AnalyticsPageClient.tsx` (vrai `<button role="switch" aria-checked>`). Les copies
 * qui posaient le `onClick` sur un `<div>` rendaient l'interrupteur inatteignable au clavier.
 */
import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AdminToggle } from '../AdminToggle'

function Pilote({ initial = false, onChange }: { initial?: boolean; onChange?: (v: boolean) => void }) {
  const [actif, setActif] = useState(initial)
  return (
    <AdminToggle
      libelle="Afficher la carte"
      aide="La carte apparaît en tête de la page."
      actif={actif}
      onChange={(v) => {
        setActif(v)
        onChange?.(v)
      }}
    />
  )
}

describe('AdminToggle', () => {
  it('est un vrai bouton de rôle switch, nommé par son libellé', () => {
    render(<Pilote />)
    const sw = screen.getByRole('switch', { name: 'Afficher la carte' })
    expect(sw.tagName).toBe('BUTTON')
    expect(sw).toHaveAttribute('type', 'button')
    expect(sw).toHaveAttribute('aria-checked', 'false')
  })

  it("reflète l'état dans aria-checked", () => {
    render(<Pilote initial />)
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  })

  it('bascule au clic sur le bouton et rend la valeur suivante', () => {
    const onChange = vi.fn()
    render(<Pilote onChange={onChange} />)
    const sw = screen.getByRole('switch')
    fireEvent.click(sw)
    expect(onChange).toHaveBeenLastCalledWith(true)
    expect(sw).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(sw)
    expect(onChange).toHaveBeenLastCalledWith(false)
  })

  it('bascule au clic sur le libellé', () => {
    const onChange = vi.fn()
    render(<Pilote onChange={onChange} />)
    fireEvent.click(screen.getByText('Afficher la carte'))
    expect(onChange).toHaveBeenCalledWith(true)
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  })

  it('Espace et Entrée basculent : le contrôle est un <button> natif, atteignable au clavier', () => {
    // jsdom ne simule pas l'activation clavier d'un bouton ; le navigateur la garantit pour tout
    // `<button>` natif non désactivé (Entrée au keydown, Espace au keyup). On verrouille donc
    // ce qui la rend possible : l'élément natif, focusable, sans tabindex négatif.
    render(<Pilote />)
    const sw = screen.getByRole('switch')
    sw.focus()
    expect(document.activeElement).toBe(sw)
    expect(sw.getAttribute('tabindex')).toBeNull()
    expect(sw).not.toBeDisabled()
  })

  it("associe l'aide au bouton par aria-describedby", () => {
    render(<Pilote />)
    expect(screen.getByRole('switch')).toHaveAccessibleDescription('La carte apparaît en tête de la page.')
  })

  it('reste inerte quand il est désactivé', () => {
    const onChange = vi.fn()
    render(<AdminToggle libelle="Afficher la carte" actif={false} onChange={onChange} disabled />)
    fireEvent.click(screen.getByRole('switch'))
    fireEvent.click(screen.getByText('Afficher la carte'))
    expect(onChange).not.toHaveBeenCalled()
  })
})
