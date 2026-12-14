// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

// Mock @react-pdf/renderer
vi.mock('@react-pdf/renderer', () => ({
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  // eslint-disable-next-line @next/next/no-img-element
  Image: ({ src }: { src?: string }) => <img src={src} alt="" />,
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
}))

import ExportFooterPDF from '../ExportFooterPDF'

describe('ExportFooterPDF', () => {
  const baseProps = {
    source: 'Observatoire Exemple / GeoNature',
    territoire: 'Forêt de Compiègne',
    typeZone: 'znieff',
    periodeDebut: 2010,
    periodeFin: 2024,
    hash: 'abcdef1234567890',
    shareUrl: 'https://observatoire.example/territoire/znieff/123',
    qrCodeDataUrl: 'data:image/png;base64,abc',
    dateExport: '01-01-2026',
  }

  it('renders without crashing with all props', () => {
    const { container } = render(<ExportFooterPDF {...baseProps} />)
    expect(container).toBeTruthy()
  })

  it('affiche la source', () => {
    const { getByText } = render(<ExportFooterPDF {...baseProps} />)
    expect(getByText('Observatoire Exemple / GeoNature')).toBeTruthy()
  })

  it('affiche le territoire et le libellé singulier du type de zone', () => {
    const { getByText } = render(<ExportFooterPDF {...baseProps} />)
    expect(getByText('Forêt de Compiègne (ZNIEFF Type I)')).toBeTruthy()
  })

  it('affiche la période', () => {
    const { getByText } = render(<ExportFooterPDF {...baseProps} />)
    expect(getByText('Période : 2010–2024')).toBeTruthy()
  })

  it('affiche le hash tronqué à 8 caractères', () => {
    const { getByText } = render(<ExportFooterPDF {...baseProps} />)
    expect(getByText(/abcdef12/)).toBeTruthy()
  })

  it('affiche le QR code quand qrCodeDataUrl est fourni', () => {
    const { container } = render(<ExportFooterPDF {...baseProps} />)
    const img = container.querySelector('img')
    expect(img).not.toBeNull()
    expect(img?.getAttribute('src')).toBe('data:image/png;base64,abc')
  })

  it("n'affiche pas d'image quand qrCodeDataUrl est vide", () => {
    const { container } = render(<ExportFooterPDF {...baseProps} qrCodeDataUrl="" />)
    expect(container.querySelector('img')).toBeNull()
  })
})
