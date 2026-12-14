// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

vi.mock('@react-pdf/renderer', () => ({
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
}))

import LegendMapPDF from '../LegendMapPDF'

const entries = [
  { label: 'Chordés', color: '#2d5016' },
  { label: 'Arthropodes', color: '#86a96e' },
  { label: 'Trachéophytes', color: '#cd853f' },
]

describe('LegendMapPDF', () => {
  it('renders sans crash avec des entrées', () => {
    const { container } = render(<LegendMapPDF entries={entries} />)
    expect(container).toBeTruthy()
  })

  it('affiche les labels de chaque groupe', () => {
    const { getByText } = render(<LegendMapPDF entries={entries} />)
    expect(getByText('Chordés')).toBeTruthy()
    expect(getByText('Arthropodes')).toBeTruthy()
    expect(getByText('Trachéophytes')).toBeTruthy()
  })

  it('renders null quand entries est vide', () => {
    const { container } = render(<LegendMapPDF entries={[]} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders une seule entrée sans crash', () => {
    const { getByText } = render(<LegendMapPDF entries={[{ label: 'Fungi', color: '#999' }]} />)
    expect(getByText('Fungi')).toBeTruthy()
  })
})
