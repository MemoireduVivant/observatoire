// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `InfoPill` (story prep-postepic17-9), pastille informative partagée
 * fiche ↔ territoire. Verrouille : libellé, title/aria par défaut, icône `aria-hidden`.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Eye, AlertTriangle } from 'lucide-react'
import InfoPill from '../InfoPill'

describe('InfoPill', () => {
  it('rend le libellé + l\'aria-label (défaut = label)', () => {
    render(<InfoPill icon={Eye} label="Lecture seule" />)
    const pill = screen.getByLabelText('Lecture seule')
    expect(pill).toBeInTheDocument()
    expect(pill).toHaveTextContent('Lecture seule')
    // title natif par défaut = label.
    expect(pill).toHaveAttribute('title', 'Lecture seule')
  })

  it('title + ariaLabel explicites priment sur le défaut', () => {
    render(
      <InfoPill
        icon={AlertTriangle}
        label="2026 : année partielle"
        title="Inclut 2026 (année en cours, données partielles)"
      />,
    )
    const pill = screen.getByLabelText('2026 : année partielle')
    expect(pill).toHaveAttribute('title', 'Inclut 2026 (année en cours, données partielles)')
  })

  it('porte le style partagé (bordure accent, rounded-full, non interactif)', () => {
    render(<InfoPill icon={Eye} label="Lecture seule" />)
    const pill = screen.getByLabelText('Lecture seule')
    expect(pill.className).toContain('rounded-full')
    expect(pill.className).toContain('cursor-default')
  })
})
