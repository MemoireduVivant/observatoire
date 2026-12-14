// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ExportFooter from '../ExportFooter'

const defaultProps = {
  source: 'Observatoire Exemple / GeoNature',
  territoire: 'Amiens',
  typeZone: 'Commune',
  periodeDebut: 2000,
  periodeFin: 2024,
  hash: 'abc12345def67890',
  shareUrl: 'https://observatoire.example/territoire/com/80021',
}

describe('ExportFooter', () => {
  it('affiche la source', () => {
    render(<ExportFooter {...defaultProps} />)
    expect(screen.getByText('Observatoire Exemple / GeoNature')).toBeDefined()
  })

  it('affiche le territoire et le type de zone', () => {
    render(<ExportFooter {...defaultProps} />)
    expect(screen.getByText('Amiens (Commune)')).toBeDefined()
  })

  it('affiche la période', () => {
    render(<ExportFooter {...defaultProps} />)
    expect(screen.getByText(/2000/)).toBeDefined()
    expect(screen.getByText(/2024/)).toBeDefined()
  })

  it('affiche le hash tronqué à 8 caractères', () => {
    render(<ExportFooter {...defaultProps} />)
    expect(screen.getByText(/abc12345/)).toBeDefined()
    // Le hash complet (16 chars) ne doit pas apparaître en entier
    expect(screen.queryByText('abc12345def67890')).toBeNull()
  })

  it('affiche la date d\'export au format DD-MM-YYYY', () => {
    render(<ExportFooter {...defaultProps} />)
    // La date est générée dynamiquement — on vérifie juste le pattern
    const exportedLabel = screen.getByText(/Exporté le \d{2}-\d{2}-\d{4}/)
    expect(exportedLabel).toBeDefined()
  })

  it('rend le QR code SVG', () => {
    const { container } = render(<ExportFooter {...defaultProps} />)
    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
  })
})
