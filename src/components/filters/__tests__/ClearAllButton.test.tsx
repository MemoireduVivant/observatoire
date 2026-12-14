// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 18-20 — `ClearAllButton` (bouton « Tout effacer » store-agnostique).
 *
 * AC4 : snapshots des deux formes (territoire nu / fiche `type`+`aria-label`+`sm:ml-auto`).
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ClearAllButton from '../ClearAllButton'

describe('ClearAllButton', () => {
  it('forme TERRITOIRE — snapshot (pas de type, pas d\'aria-label, pas de sm:ml-auto)', () => {
    const { container } = render(<ClearAllButton onClick={() => {}} />)
    expect(container.firstChild).toMatchSnapshot()
  })

  it('forme FICHE — snapshot (type=button, aria-label, sm:ml-auto)', () => {
    const { container } = render(
      <ClearAllButton
        onClick={() => {}}
        type="button"
        aria-label="Effacer tous les filtres"
        alignClass="sm:ml-auto"
      />
    )
    expect(container.firstChild).toMatchSnapshot()
  })

  it('appelle onClick au clic', () => {
    const onClick = vi.fn()
    render(<ClearAllButton onClick={onClick} />)
    fireEvent.click(screen.getByText('Tout effacer'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
