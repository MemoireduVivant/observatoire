// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

// Mock @react-pdf/renderer
vi.mock('@react-pdf/renderer', () => ({
  Document: ({ children }: { children?: React.ReactNode }) => <div data-testid="document">{children}</div>,
  Page: ({ children }: { children?: React.ReactNode }) => <div data-testid="page">{children}</div>,
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  // eslint-disable-next-line @next/next/no-img-element
  Image: ({ src }: { src?: string }) => <img src={src} alt="" />,
  Svg: ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>,
  Path: ({ d }: { d?: string }) => <path d={d} />,
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
}))

// Mock ExportFooterPDF
vi.mock('../ExportFooterPDF', () => ({
  default: () => <div data-testid="footer" />,
}))

// Mock chart sub-components
vi.mock('../charts/PhenoBarsSVG', () => ({
  default: () => <div data-testid="pheno-bars" />,
}))
vi.mock('../charts/GroupesBarsSVG', () => ({
  default: () => <div data-testid="groupes-bars" />,
}))

import SynthesePDFDocument from '../SynthesePDFDocument'

const top5 = [
  { nomValide: 'Sylvia atricapilla', nomVern: 'Fauvette à tête noire', groupe: 'Oiseaux', nbObs: 120 },
  { nomValide: 'Turdus merula', nomVern: 'Merle noir', groupe: 'Oiseaux', nbObs: 98 },
  { nomValide: 'Parus major', nomVern: 'Mésange charbonnière', groupe: 'Oiseaux', nbObs: 85 },
  { nomValide: 'Erithacus rubecula', nomVern: 'Rougegorge familier', groupe: 'Oiseaux', nbObs: 74 },
  { nomValide: 'Carduelis carduelis', nomVern: 'Chardonneret élégant', groupe: 'Oiseaux', nbObs: 60 },
]

const minimalProps = {
  nomZone: 'Baie de Somme',
  typeZone: 'ens',
  nbObs: 4500,
  nbEspeces: 312,
  anneeRecente: 2024,
  groupeDominant: 'Oiseaux',
  top5Especes: top5,
  mapImageDataUrl: 'data:image/png;base64,mapdata',
  periodeDebut: 2010,
  periodeFin: 2024,
  shareUrl: 'https://observatoire.example',
  hash: 'abcdef1234567890',
  qrCodeDataUrl: 'data:image/png;base64,qr',
  dateExport: '11-04-2026',
}

const phenoParMois = Array.from({ length: 12 }, (_, i) => ({ mois: i + 1, nbObs: (i + 1) * 50 }))
const topGroupes = [
  { groupe: 'Oiseaux', nbObs: 3000, nbEspeces: 150 },
  { groupe: 'Insectes', nbObs: 800, nbEspeces: 90 },
]

describe('SynthesePDFDocument', () => {
  it('renders sans crash avec données complètes', () => {
    const { getByTestId } = render(<SynthesePDFDocument {...minimalProps} />)
    expect(getByTestId('document')).toBeTruthy()
  })

  it('produit exactement 1 page A4', () => {
    const { getAllByTestId } = render(<SynthesePDFDocument {...minimalProps} />)
    expect(getAllByTestId('page').length).toBe(1)
  })

  it('rend ExportFooterPDF', () => {
    const { getByTestId } = render(<SynthesePDFDocument {...minimalProps} />)
    expect(getByTestId('footer')).toBeTruthy()
  })

  it('affiche le nom de zone', () => {
    const { getByText } = render(<SynthesePDFDocument {...minimalProps} />)
    expect(getByText('Baie de Somme')).toBeInTheDocument()
  })

  it('AC2 — affiche "Espace naturel sensible" et non "ENS" en majuscules', () => {
    const { container } = render(<SynthesePDFDocument {...minimalProps} />)
    expect(container.textContent).toContain('Espace naturel sensible')
    expect(container.textContent).not.toContain(' ENS ')
  })

  it('affiche les chiffres clés (4 KPI)', () => {
    const { getAllByText, container } = render(<SynthesePDFDocument {...minimalProps} />)
    expect(container.textContent).toContain('4')
    expect(container.textContent).toContain('500')
    expect(getAllByText(/312/).length).toBeGreaterThan(0)
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).toContain('2024')
  })

  it('affiche la première espèce du top 5', () => {
    const { getByText } = render(<SynthesePDFDocument {...minimalProps} />)
    expect(getByText('Sylvia atricapilla')).toBeInTheDocument()
  })

  it('renders sans crash quand speciesData est vide', () => {
    const emptyProps = {
      ...minimalProps,
      nbObs: 0,
      nbEspeces: 0,
      top5Especes: [],
      mapImageDataUrl: '',
    }
    const { getByTestId, getByText } = render(<SynthesePDFDocument {...emptyProps} />)
    expect(getByTestId('document')).toBeTruthy()
    expect(getByText('Aucune donnée disponible')).toBeInTheDocument()
  })

  it('affiche un placeholder quand mapImageDataUrl est vide', () => {
    const noMap = { ...minimalProps, mapImageDataUrl: '' }
    const { getByText } = render(<SynthesePDFDocument {...noMap} />)
    expect(getByText(/non disponible/i)).toBeInTheDocument()
  })

  it('AC4 — rend PhenoBarsSVG quand phenoParMois est fourni avec données', () => {
    const { getAllByTestId } = render(<SynthesePDFDocument {...minimalProps} phenoParMois={phenoParMois} />)
    expect(getAllByTestId('pheno-bars').length).toBeGreaterThan(0)
  })

  it('AC4 — ne rend pas PhenoBarsSVG quand phenoParMois est absent', () => {
    const { queryAllByTestId } = render(<SynthesePDFDocument {...minimalProps} />)
    expect(queryAllByTestId('pheno-bars').length).toBe(0)
  })

  it('AC4 — rend GroupesBarsSVG quand topGroupes est fourni', () => {
    const { getAllByTestId } = render(<SynthesePDFDocument {...minimalProps} topGroupes={topGroupes} />)
    expect(getAllByTestId('groupes-bars').length).toBeGreaterThan(0)
  })

  it('AC4 — ne rend pas GroupesBarsSVG quand topGroupes est absent', () => {
    const { queryAllByTestId } = render(<SynthesePDFDocument {...minimalProps} />)
    expect(queryAllByTestId('groupes-bars').length).toBe(0)
  })

  it('utilise bgImageDataUrl passé en prop', () => {
    const { getByTestId } = render(<SynthesePDFDocument {...minimalProps} bgImageDataUrl="data:image/png;base64,ABC" />)
    expect(getByTestId('document')).toBeTruthy()
  })

  // Story backlog-carte-credits-3 (AC3) : le crédit de la carte, lisible sous l'image.
  it('AC3 crédits — porte le crédit de la carte sous l’image', () => {
    const credit = '© MapTiler | © OpenStreetMap contributors (openstreetmap.org/copyright)'
    const { container } = render(<SynthesePDFDocument {...minimalProps} creditCarte={credit} />)
    expect(container.textContent).toContain(credit)
  })

  it('AC3 crédits — sans image de carte, aucun crédit orphelin', () => {
    const { container } = render(<SynthesePDFDocument {...minimalProps} mapImageDataUrl="" creditCarte="© MapTiler" />)
    expect(container.textContent).not.toContain('© MapTiler')
  })

  // Série backlog-noms-fr, story 4 (D-N1) : le nom français d'abord, le latin en second ; la liste
  // TaxRef brute n'est plus imprimée, le latin ne l'est jamais deux fois.
  it('top espèces : « Nom français » puis « Nom scientifique », plus de liste nom_vern brute', () => {
    const { container, getAllByText } = render(<SynthesePDFDocument {...minimalProps} top5Especes={[
      { cdRef: '54383', groupe: 'Insectes', nomValide: 'Gonepteryx rhamni', nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', nbObs: 12 },
      { cdRef: '999999', groupe: 'Insectes', nomValide: 'Xus yus', nomVern: '', nbObs: 3 },
    ]} />)
    expect(container.textContent).toContain('Nom français')
    expect(container.textContent).toContain('Nom scientifique')
    expect(container.textContent).not.toContain('Nom vernaculaire')
    expect(getAllByText('Citron')).toHaveLength(1)
    expect(container.textContent).not.toContain('Limon')
    expect(getAllByText('Gonepteryx rhamni')).toHaveLength(1)
    // Espèce sans nom : le latin une seule fois, un tiret dans la colonne française.
    expect(getAllByText('Xus yus')).toHaveLength(1)
  })
})
