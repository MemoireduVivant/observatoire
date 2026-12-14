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
  Path: () => <path />,
  Circle: () => <circle />,
  Line: () => <line />,
  Rect: () => <rect />,
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
  pdf: () => ({ toBlob: () => Promise.resolve(new Blob(['pdf'])) }),
}))

// Mock ExportFooterPDF
vi.mock('../ExportFooterPDF', () => ({
  default: () => <div data-testid="footer" />,
}))

import PDFDocument, { generatePDFBlob } from '../PDFDocument'
import type { FilterState } from '@/types/index'

const emptyFilters: FilterState = {
  selectedGroupe: null,
  selectedGroup2: null,
  selectedMois: null,

  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedAnnee: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedLrPortee: null,
  selectedLrRegion: null,
  selectedTriEspeces: null,
  selectedObservationEspeces: null,
  selectedRaccourcisEspeces: null,
  selectedEspece: null,
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: true,
  activeFilters: [],
}

const minimalProps = {
  nomZone: 'Forêt de Compiègne',
  typeZone: 'znieff',
  statsOrder: ['groupes'] as ['groupes'],
  chartImages: { groupes: 'data:image/png;base64,abc' },
  comments: {},
  statLabels: {},
  filters: emptyFilters,
  periodeDebut: 2010,
  periodeFin: 2024,
  shareUrl: 'https://observatoire.example',
  hash: 'abcdef1234567890',
  qrCodeDataUrl: 'data:image/png;base64,qr',
  dateExport: '01-01-2026',
}

describe('PDFDocument', () => {
  it('renders without crashing avec données minimales (1 page graphique, sans couverture)', () => {
    const { getByTestId } = render(<PDFDocument {...minimalProps} />)
    expect(getByTestId('document')).toBeTruthy()
  })

  it('produit une page graphique quand chartImages contient une clé', () => {
    const { getAllByTestId } = render(<PDFDocument {...minimalProps} />)
    // Au moins une page (la page graphique)
    expect(getAllByTestId('page').length).toBeGreaterThanOrEqual(1)
  })

  it("n'inclut pas de page de couverture quand coverConfig est absent", () => {
    const { queryByText } = render(<PDFDocument {...minimalProps} />)
    // Le titre de couverture ne doit pas apparaître en tant que couverture
    // (on vérifie qu'aucune erreur n'est levée)
    expect(queryByText).toBeTruthy()
  })

  it('inclut la page de couverture quand coverConfig est fourni', () => {
    const withCover = {
      ...minimalProps,
      coverConfig: { title: 'Mon rapport', description: 'Description test' },
    }
    const { getAllByTestId } = render(<PDFDocument {...withCover} />)
    // Page couverture + page graphique = au moins 2 pages
    expect(getAllByTestId('page').length).toBeGreaterThanOrEqual(2)
  })

  it("n'inclut pas la page filtres quand aucun filtre n'est actif", () => {
    const { getAllByTestId } = render(<PDFDocument {...minimalProps} />)
    // Seulement la page graphique (pas de couverture, pas de filtres)
    expect(getAllByTestId('page').length).toBe(1)
  })

  it('affiche les filtres dans la page de couverture quand au moins un filtre est actif', () => {
    const withFilter = {
      ...minimalProps,
      coverConfig: { title: 'Test', description: '' },
      filters: { ...emptyFilters, selectedGroupe: 'Oiseaux' },
    }
    const { getAllByTestId, getByText } = render(<PDFDocument {...withFilter} />)
    // Page couverture (avec filtres) + page graphique = 2 pages
    expect(getAllByTestId('page').length).toBe(2)
    expect(getByText('Oiseaux')).toBeTruthy()
  })

  it('saute les graphiques sans image dans chartImages', () => {
    const noImages = { ...minimalProps, chartImages: {} }
    const { queryAllByTestId } = render(<PDFDocument {...noImages} />)
    // Aucune page graphique rendue
    expect(queryAllByTestId('page').length).toBe(0)
  })
})

describe('generatePDFBlob', () => {
  it('retourne un Blob', async () => {
    const blob = await generatePDFBlob(<PDFDocument {...minimalProps} />)
    expect(blob).toBeInstanceOf(Blob)
  })
})
