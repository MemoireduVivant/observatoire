// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

// Mock @react-pdf/renderer — même pattern que SynthesePDFDocument.test.tsx
vi.mock('@react-pdf/renderer', () => ({
  Document: ({ children }: { children?: React.ReactNode }) => <div data-testid="document">{children}</div>,
  Page: ({ children }: { children?: React.ReactNode }) => <div data-testid="page">{children}</div>,
  View: ({ children, style }: { children?: React.ReactNode; style?: unknown }) => <div style={style as React.CSSProperties}>{children}</div>,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  // eslint-disable-next-line @next/next/no-img-element
  Image: ({ src }: { src?: string }) => <img src={src} alt="" />,
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
}))

// Mock ExportFooterPDF
vi.mock('../ExportFooterPDF', () => ({
  default: () => <div data-testid="footer">Observatoire Exemple</div>,
}))

// Mock chart sub-components
vi.mock('../charts/PhenoBarsSVG', () => ({
  default: () => <div data-testid="pheno-bars" />,
}))
vi.mock('../charts/GroupesBarsSVG', () => ({
  default: () => <div data-testid="groupes-bars" />,
}))

import TerrainA5PDFDocument from '../TerrainA5PDFDocument'
import type { TerrainA5PDFDocumentProps } from '../TerrainA5PDFDocument'

const phenoParMois = Array.from({ length: 12 }, (_, i) => ({ mois: i + 1, nbObs: (i + 1) * 10 }))

const topEspecesMois = [
  { groupe: 'Oiseaux', nomValide: 'Hirundo rustica', nomVern: 'Hirondelle rustique', nbObs: 120 },
  { groupe: 'Mammifères', nomValide: 'Vulpes vulpes', nomVern: 'Renard roux', nbObs: 45 },
  { groupe: 'Insectes', nomValide: 'Vanessa atalanta', nomVern: 'Vulcain', nbObs: 30 },
]

const topGroupesMois = [
  { groupe: 'Oiseaux', nbObs: 120, nbEspeces: 5 },
  { groupe: 'Mammifères', nbObs: 45, nbEspeces: 2 },
]

const baseProps: TerrainA5PDFDocumentProps = {
  nomZone: 'Baie de Somme',
  typeZone: 'ens',
  moisCourant: 6,
  topEspecesMois,
  phenoParMois,
  nbEspeces: 312,
  nbObs: 4500,
  groupeDominant: 'Oiseaux',
  periodePic: 'Mai–Juil',
  mapImageDataUrl: 'data:image/png;base64,mapdata',
  periodeDebut: 2010,
  periodeFin: 2024,
  shareUrl: 'https://observatoire.example',
  hash: 'abcdef1234567890',
  qrCodeDataUrl: 'data:image/png;base64,qr',
  dateExport: '12-04-2026',
  pedagogique: false,
  pedagogiqueFields: [],
}

describe('TerrainA5PDFDocument', () => {
  it('renders sans crash avec données complètes', () => {
    const { getByTestId } = render(<TerrainA5PDFDocument {...baseProps} />)
    expect(getByTestId('document')).toBeTruthy()
  })

  it('produit exactement 2 pages A5', () => {
    const { getAllByTestId } = render(<TerrainA5PDFDocument {...baseProps} />)
    expect(getAllByTestId('page').length).toBe(2)
  })

  it('affiche le nom de zone dans le document', () => {
    const { getAllByText } = render(<TerrainA5PDFDocument {...baseProps} />)
    expect(getAllByText('Baie de Somme').length).toBeGreaterThan(0)
  })

  it('rend ExportFooterPDF (présence texte source)', () => {
    const { getAllByTestId } = render(<TerrainA5PDFDocument {...baseProps} />)
    expect(getAllByTestId('footer').length).toBeGreaterThan(0)
  })

  it('AC2 — affiche "Espace naturel sensible" et non "ENS"', () => {
    const { container } = render(<TerrainA5PDFDocument {...baseProps} />)
    expect(container.textContent).toContain('Espace naturel sensible')
    expect(container.textContent).not.toContain(' ENS ')
  })

  it('mode pédagogique désactivé → valeur nbEspeces visible (pas de ______)', () => {
    const { container } = render(<TerrainA5PDFDocument {...baseProps} pedagogique={false} pedagogiqueFields={[]} />)
    expect(container.textContent).toContain('312')
    expect(container.textContent).not.toContain('______')
  })

  it('mode pédagogique activé avec pedagogiqueFields: [nb_especes] → ______ présent dans le document', () => {
    const { container } = render(
      <TerrainA5PDFDocument {...baseProps} pedagogique={true} pedagogiqueFields={['nb_especes']} />
    )
    expect(container.textContent).toContain('______')
  })

  it('mode pédagogique activé avec [groupe_dominant, nb_obs] → deux occurrences de ______', () => {
    const { getAllByText } = render(
      <TerrainA5PDFDocument {...baseProps} pedagogique={true} pedagogiqueFields={['groupe_dominant', 'nb_obs']} />
    )
    const masques = getAllByText('______')
    expect(masques.length).toBe(2)
  })

  it('pedagogiqueFields: [] ET pedagogique: true → aucune valeur masquée', () => {
    const { container } = render(
      <TerrainA5PDFDocument {...baseProps} pedagogique={true} pedagogiqueFields={[]} />
    )
    expect(container.textContent).not.toContain('______')
  })

  it('renders sans crash si topEspecesMois est vide', () => {
    const { getByTestId } = render(<TerrainA5PDFDocument {...baseProps} topEspecesMois={[]} />)
    expect(getByTestId('document')).toBeTruthy()
  })

  it('renders sans crash si mapImageDataUrl est vide → [Carte indisponible] présent', () => {
    const { getByText } = render(<TerrainA5PDFDocument {...baseProps} mapImageDataUrl="" />)
    expect(getByText('[Carte indisponible]')).toBeTruthy()
  })

  it('ExportFooterPDF rendu (vérification présence de texte source)', () => {
    const { getAllByText } = render(<TerrainA5PDFDocument {...baseProps} />)
    expect(getAllByText('Observatoire Exemple').length).toBeGreaterThan(0)
  })

  it('AC5 — rend PhenoBarsSVG sur page 1 quand phenoParMois a des données', () => {
    const { getAllByTestId } = render(<TerrainA5PDFDocument {...baseProps} />)
    expect(getAllByTestId('pheno-bars').length).toBeGreaterThan(0)
  })

  it('AC5 — ne rend pas PhenoBarsSVG quand tous les mois sont à 0', () => {
    const emptyPheno = Array.from({ length: 12 }, (_, i) => ({ mois: i + 1, nbObs: 0 }))
    const { queryAllByTestId } = render(<TerrainA5PDFDocument {...baseProps} phenoParMois={emptyPheno} />)
    expect(queryAllByTestId('pheno-bars').length).toBe(0)
  })

  it('AC5 — rend GroupesBarsSVG sur page 2 quand topGroupesMois est fourni', () => {
    const { getAllByTestId } = render(<TerrainA5PDFDocument {...baseProps} topGroupesMois={topGroupesMois} />)
    expect(getAllByTestId('groupes-bars').length).toBeGreaterThan(0)
  })

  it('AC5 — ne rend pas GroupesBarsSVG quand topGroupesMois est absent', () => {
    const { queryAllByTestId } = render(<TerrainA5PDFDocument {...baseProps} />)
    expect(queryAllByTestId('groupes-bars').length).toBe(0)
  })

  // Story backlog-carte-credits-3 (AC3) : le crédit de la carte, lisible sous l'image.
  it('AC3 crédits — porte le crédit de la carte sous l’image', () => {
    const credit = '© MapTiler | © OpenStreetMap contributors (openstreetmap.org/copyright)'
    const { container } = render(<TerrainA5PDFDocument {...baseProps} creditCarte={credit} />)
    expect(container.textContent).toContain(credit)
  })

  it('AC3 crédits — sans image de carte, aucun crédit orphelin', () => {
    const { container } = render(<TerrainA5PDFDocument {...baseProps} mapImageDataUrl="" creditCarte="© MapTiler" />)
    expect(container.textContent).not.toContain('© MapTiler')
  })

  // Série backlog-noms-fr, story 4 (D-N1) : le nom français d'abord, le latin en second ; la liste
  // TaxRef brute n'est plus imprimée, le latin ne l'est jamais deux fois.
  it('top espèces : « Nom français » puis « Nom scientifique », plus de liste nom_vern brute', () => {
    const { container, getAllByText } = render(<TerrainA5PDFDocument {...baseProps} topEspecesMois={[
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
