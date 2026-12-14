// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

// Mock @react-pdf/renderer
// ⚠️ react-pdf accepte un TABLEAU de styles (`style={[a, b]}`) et le fusionne ; un `<div>` du DOM,
// non : React y écrit `style[0] = …`, que jsdom refuse depuis la 31, comme un navigateur
// (« 'set' on proxy: trap returned falsish for property '0' », mesuré le 2026-11-26). Le faux
// `View` fusionne donc comme le vrai (défini dans la fabrique : `vi.mock` est remonté en tête).
vi.mock('@react-pdf/renderer', () => ({
  Document: ({ children }: { children?: React.ReactNode }) => <div data-testid="document">{children}</div>,
  Page: ({ children }: { children?: React.ReactNode }) => <div data-testid="page">{children}</div>,
  View: ({ children, style }: { children?: React.ReactNode; style?: unknown }) => (
    <div style={(Array.isArray(style) ? Object.assign({}, ...style.flat(Infinity).filter(Boolean)) : style) as React.CSSProperties}>
      {children}
    </div>
  ),
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  // eslint-disable-next-line @next/next/no-img-element
  Image: ({ src }: { src?: string }) => <img src={src} alt="" />,
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
}))

// Mock ExportFooterPDFLight
vi.mock('../ExportFooterPDFLight', () => ({
  default: () => <div data-testid="footer" />,
}))

// Mock chart sub-components
vi.mock('../charts/PhenoBarsSVG', () => ({
  default: () => <div data-testid="pheno-bars" />,
}))
vi.mock('../charts/GroupesBarsSVG', () => ({
  default: () => <div data-testid="groupes-bars" />,
}))

import SignaletiquePDFDocument from '../SignaletiquePDFDocument'

const minimalProps = {
  nomZone: 'Baie de Somme',
  typeZone: 'ens',
  nbObs: 4500,
  nbEspeces: 312,
  anneeRecente: 2024,
  groupeDominant: 'Oiseaux',
  topGroupes: [
    { groupe: 'Oiseaux', nbObs: 3000, nbEspeces: 150 },
    { groupe: 'Insectes', nbObs: 800, nbEspeces: 90 },
    { groupe: 'Plantes', nbObs: 500, nbEspeces: 60 },
  ],
  phenoMensuelle: Array.from({ length: 12 }, (_, i) => ({ mois: i + 1, nbObs: (i + 1) * 100 })),
  mapImageDataUrl: 'data:image/png;base64,mapdata',
  periodeDebut: 2010,
  periodeFin: 2024,
  shareUrl: 'https://observatoire.example',
  hash: 'abcdef1234567890',
  qrCodeDataUrl: 'data:image/png;base64,qr',
  dateExport: '12-04-2026',
}

describe('SignaletiquePDFDocument', () => {
  it('renders sans crash avec données complètes', () => {
    const { getByTestId } = render(<SignaletiquePDFDocument {...minimalProps} />)
    expect(getByTestId('document')).toBeTruthy()
  })

  it('produit exactement 1 page A3 landscape', () => {
    const { getAllByTestId } = render(<SignaletiquePDFDocument {...minimalProps} />)
    expect(getAllByTestId('page').length).toBe(1)
  })

  it('rend ExportFooterPDF', () => {
    const { getByTestId } = render(<SignaletiquePDFDocument {...minimalProps} />)
    expect(getByTestId('footer')).toBeTruthy()
  })

  it('affiche le nom de zone', () => {
    const { getByText } = render(<SignaletiquePDFDocument {...minimalProps} />)
    expect(getByText('Baie de Somme')).toBeInTheDocument()
  })

  it('AC2 — affiche "Espace naturel sensible" et non "ENS"', () => {
    const { container } = render(<SignaletiquePDFDocument {...minimalProps} />)
    expect(container.textContent).toContain('Espace naturel sensible')
    expect(container.textContent).not.toContain(' ENS ')
  })

  it('affiche les chiffres clés (nbEspeces, nbObs, anneeRecente)', () => {
    const { container } = render(<SignaletiquePDFDocument {...minimalProps} />)
    expect(container.textContent).toContain('312')
    expect(container.textContent).toContain('2024')
    expect(container.textContent).toContain('4')
    expect(container.textContent).toContain('500')
  })

  it('affiche le logo quand logoDataUrl est fourni', () => {
    const logoUrl = 'data:image/png;base64,logo123'
    const { container } = render(<SignaletiquePDFDocument {...minimalProps} logoDataUrl={logoUrl} />)
    const imgs = container.querySelectorAll('img')
    const logoImg = Array.from(imgs).find((img) => img.getAttribute('src') === logoUrl)
    expect(logoImg).toBeTruthy()
  })

  it('affiche placeholder carte quand mapImageDataUrl est vide', () => {
    const noMap = { ...minimalProps, mapImageDataUrl: '' }
    const { getByText } = render(<SignaletiquePDFDocument {...noMap} />)
    expect(getByText(/non disponible/i)).toBeInTheDocument()
  })

  it('renders sans crash quand pheno et topGroupes sont vides', () => {
    const emptyProps = {
      ...minimalProps,
      topGroupes: [],
      phenoMensuelle: [],
    }
    const { getByTestId } = render(<SignaletiquePDFDocument {...emptyProps} />)
    expect(getByTestId('document')).toBeTruthy()
  })

  it('affiche le message phénologie non disponible quand pheno à zéro', () => {
    const zeroPhenoProps = {
      ...minimalProps,
      phenoMensuelle: Array.from({ length: 12 }, (_, i) => ({ mois: i + 1, nbObs: 0 })),
    }
    const { getByText } = render(<SignaletiquePDFDocument {...zeroPhenoProps} />)
    expect(getByText(/phénologiques non disponibles/i)).toBeInTheDocument()
  })

  it('AC6 — rend PhenoBarsSVG quand phénologie a des données', () => {
    const { getAllByTestId } = render(<SignaletiquePDFDocument {...minimalProps} />)
    expect(getAllByTestId('pheno-bars').length).toBeGreaterThan(0)
  })

  it('AC6 — rend GroupesBarsSVG quand topGroupes a des données', () => {
    const { getAllByTestId } = render(<SignaletiquePDFDocument {...minimalProps} />)
    expect(getAllByTestId('groupes-bars').length).toBeGreaterThan(0)
  })

  it('AC6 — affiche le bloc LR quand statutsLR est fourni', () => {
    const props = {
      ...minimalProps,
      statutsLR: [{ categorie: 'VU', nbEspeces: 5 }, { categorie: 'EN', nbEspeces: 2 }],
    }
    const { container } = render(<SignaletiquePDFDocument {...props} />)
    expect(container.textContent).toContain('Espèces sur liste rouge')
    expect(container.textContent).toContain('VU')
    expect(container.textContent).toContain('EN')
  })

  it('AC6 — masque le bloc LR quand statutsLR est absent', () => {
    const { container } = render(<SignaletiquePDFDocument {...minimalProps} />)
    expect(container.textContent).not.toContain('liste rouge')
  })

  it('AC6 — masque le bloc LR quand statutsLR est un tableau vide', () => {
    const { container } = render(<SignaletiquePDFDocument {...minimalProps} statutsLR={[]} />)
    expect(container.textContent).not.toContain('liste rouge')
  })

  // Story backlog-carte-credits-3 (AC3) : le crédit de la carte, lisible sous l'image.
  it('AC3 crédits — porte le crédit de la carte sous l’image', () => {
    const credit = '© MapTiler | © OpenStreetMap contributors (openstreetmap.org/copyright)'
    const { container } = render(<SignaletiquePDFDocument {...minimalProps} creditCarte={credit} />)
    expect(container.textContent).toContain(credit)
  })

  it('AC3 crédits — sans image de carte, aucun crédit orphelin', () => {
    const { container } = render(<SignaletiquePDFDocument {...minimalProps} mapImageDataUrl="" creditCarte="© MapTiler" />)
    expect(container.textContent).not.toContain('© MapTiler')
  })
})
