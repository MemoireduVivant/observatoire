// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `InfoModal` (story 19-2, AC10-12), modale d'info générique a11y.
 * Verrouille : rendu conditionnel `open`, contrat a11y (role/aria-modal/aria-labelledby +
 * FocusLock), fermeture Escape + backdrop + bouton.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import InfoModal from '../InfoModal'

describe('InfoModal', () => {
  it('ne rend rien quand open=false', () => {
    render(
      <InfoModal open={false} onClose={() => {}} title="Titre">
        corps
      </InfoModal>,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('rend une modale a11y (role=dialog, aria-modal, aria-labelledby) + titre + corps', () => {
    render(
      <InfoModal open onClose={() => {}} title="Phénologie — Rana temporaria">
        <p>Texte de méthode.</p>
      </InfoModal>,
    )
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    // aria-labelledby pointe sur l'élément titre.
    const labelledBy = dialog.getAttribute('aria-labelledby')
    expect(labelledBy).toBeTruthy()
    expect(document.getElementById(labelledBy as string)).toHaveTextContent('Phénologie — Rana temporaria')
    expect(screen.getByText('Texte de méthode.')).toBeInTheDocument()
  })

  it('Escape ferme la modale', () => {
    const onClose = vi.fn()
    render(
      <InfoModal open onClose={onClose} title="T">
        corps
      </InfoModal>,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('clic sur le backdrop ferme la modale', () => {
    const onClose = vi.fn()
    render(
      <InfoModal open onClose={onClose} title="T">
        corps
      </InfoModal>,
    )
    fireEvent.click(screen.getByTestId('info-modal-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('le bouton Fermer ferme la modale', () => {
    const onClose = vi.fn()
    render(
      <InfoModal open onClose={onClose} title="T">
        corps
      </InfoModal>,
    )
    fireEvent.click(screen.getByLabelText('Fermer'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
