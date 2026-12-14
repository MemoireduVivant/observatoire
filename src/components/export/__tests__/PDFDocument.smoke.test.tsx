// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
import React from 'react'
import { describe, it, expect } from 'vitest'
import { pdf } from '@react-pdf/renderer'
import PDFDocument from '../PDFDocument'
import SignaletiquePDFDocument from '../SignaletiquePDFDocument'
import type { FilterState } from '@/types/index'

// Smoke test pipeline Next 15 + @react-pdf/renderer 4.5.1 + transpilePackages SWC.
// Vérifie que la chaîne de rendu PDF n'est pas cassée par un bump deps.
// Ne valide PAS le contenu visuel (couvert par AC10/T11 R4 manuel).

// PNG 1x1 transparent valide (pdfkit/fontkit refusent les dataURL malformés).
const PNG_1x1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII='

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

const minimalPDFDocumentProps = {
  nomZone: 'Forêt de Compiègne',
  typeZone: 'znieff',
  statsOrder: ['groupes'] as ['groupes'],
  chartImages: { groupes: PNG_1x1 },
  comments: {},
  statLabels: {},
  filters: emptyFilters,
  periodeDebut: 2010,
  periodeFin: 2024,
  shareUrl: 'https://observatoire.example',
  hash: 'abcdef1234567890',
  qrCodeDataUrl: PNG_1x1,
  dateExport: '01-01-2026',
}

const minimalSignaletiqueProps = {
  nomZone: 'Forêt de Compiègne',
  typeZone: 'znieff',
  nbObs: 1234,
  nbEspeces: 56,
  anneeRecente: 2024,
  groupeDominant: 'Oiseaux',
  topGroupes: [{ groupe: 'Oiseaux', nbObs: 800, nbEspeces: 30 }],
  phenoMensuelle: [{ mois: 1, nbObs: 100 }],
  mapImageDataUrl: PNG_1x1,
  periodeDebut: 2010,
  periodeFin: 2024,
  shareUrl: 'https://observatoire.example',
  hash: 'abcdef1234567890',
  qrCodeDataUrl: PNG_1x1,
  dateExport: '01-01-2026',
}

describe('PDF chain smoke tests', () => {
  it(
    'PDFDocument render → Blob non-vide > 1 KB',
    async () => {
      const blob = await pdf(<PDFDocument {...minimalPDFDocumentProps} />).toBlob()
      expect(blob).toBeDefined()
      expect(blob.size).toBeGreaterThan(1024)
    },
    30_000,
  )

  it(
    'SignaletiquePDFDocument render → Blob non-vide > 1 KB',
    async () => {
      const blob = await pdf(<SignaletiquePDFDocument {...minimalSignaletiqueProps} />).toBlob()
      expect(blob).toBeDefined()
      expect(blob.size).toBeGreaterThan(1024)
    },
    30_000,
  )
})
