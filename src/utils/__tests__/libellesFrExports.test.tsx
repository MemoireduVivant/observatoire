// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-libelles-fr-filtres-taxo` : ce qui SORT du produit (AC5, AC6) et ce qui ne
 * doit PAS bouger (AC7).
 *
 * AC5 : le périmètre filtré imprimé dans le partage, les métadonnées CSV / bandeau PNG, le PDF
 * et l'embed affiche le libellé résolu. ⚠️ L'inventaire de la story désignait
 * `shareExportHelpers` comme source unique des exports, du PDF et de l'embed : c'est faux, le
 * PDF (`PDFDocument.formatFilterValue`) et l'embed (`EmbedChartClient.formatFilterValue`) ont
 * chacun leur formateur. Le PDF est prouvé ici par rendu ; l'embed par la garde de câblage
 * (`libellesFrFiltresTaxoCablage.test.ts`), son rendu tirant toute la page territoire.
 *
 * AC7 : le lien de partage d'une sélection est BYTE-IDENTIQUE à celui d'avant la story. Le
 * littéral ci-dessous a été produit par le code d'encodage d'URL, qu'aucune ligne de la story ne
 * touche : s'il change, on a traduit une VALEUR, et cassé tous les liens déjà partagés.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import type { FilterState } from '@/types/index'
import { formatFilterValue, FILTER_LABELS } from '@/utils/shareExportHelpers'
import { buildFiltersDescription } from '@/utils/filterHelpers'
import { generateTerritoireShareLink } from '@/utils/urlUtils'

vi.mock('@react-pdf/renderer', () => ({
  Document: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Page: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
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
vi.mock('@/components/export/ExportFooterPDF', () => ({ default: () => <div /> }))

import PDFDocument from '@/components/export/PDFDocument'

const vide: FilterState = {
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
  selectedDate: null,
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: true,
  activeFilters: [],
}

describe('AC5 : shareExportHelpers.formatFilterValue (modale Partager)', () => {
  it.each([
    ['selectedRegne', 'Animalia', 'Animaux'],
    ['selectedRegne', ['Animalia', 'Plantae'], 'Animaux, Plantes'],
    ['selectedClasse', ['Aves'], 'Oiseaux'],
    ['selectedOrdre', ['Lepidoptera'], 'Papillons'],
    ['selectedFamille', 'Ardeidae', 'Ardéidés'],
    ['selectedPhylum', ['Chordata'], 'Chordés'],
  ])('%s = %j ⇒ « %s »', (cle, valeur, attendu) => {
    expect(formatFilterValue(cle, valeur)).toBe(attendu)
  })

  it('AC8 : famille absente du dictionnaire ⇒ latin', () => {
    expect(formatFilterValue('selectedFamille', ['Zzyzxidae'])).toBe('Zzyzxidae')
  })

  it('AC9 : group2 intouché', () => {
    expect(formatFilterValue('selectedGroup2', 'Oiseaux')).toBe('Oiseaux')
  })
})

describe('AC5 : métadonnées CSV / bandeau PNG (buildFiltersDescription)', () => {
  it('le périmètre imprimé lit le français', () => {
    const d = buildFiltersDescription({ ...vide, selectedClasse: ['Aves', 'Mammalia'] as unknown as string })
    expect(d).toBe('Classe : Oiseaux, Mammifères')
  })
})

describe('AC5 : couverture PDF', () => {
  it('la pastille de filtre du PDF lit le français', () => {
    const { getAllByText, queryByText } = render(
      <PDFDocument
        nomZone="Amiens"
        typeZone="com"
        statsOrder={['groupes'] as never}
        chartImages={{ groupes: 'data:image/png;base64,abc' }}
        comments={{}}
        statLabels={{}}
        filters={{ ...vide, selectedClasse: ['Aves'] as unknown as string, selectedGroup2: 'Oiseaux' }}
        periodeDebut={2010}
        periodeFin={2024}
        shareUrl="https://example.org"
        hash=""
        qrCodeDataUrl=""
        dateExport="2026-09-29"
        coverConfig={{ title: 'Test', description: '' }}
      />
    )
    expect(queryByText('Aves')).toBeNull()
    // « Oiseaux » deux fois : la classe traduite ET le groupe d'espèces, tel quel.
    expect(getAllByText('Oiseaux')).toHaveLength(2)
  })
})

describe('AC7, CONTRAT `value = latin` : le lien de partage est byte-identique', () => {
  it('une sélection taxonomique produit exactement le lien d’avant la story', () => {
    const lien = generateTerritoireShareLink(
      'com',
      '80021',
      {
        selectedRegne: ['Animalia'],
        selectedClasse: ['Aves', 'Mammalia'],
        selectedFamille: 'Ardeidae',
        selectedGroup2: ['Oiseaux'],
      } as never,
      ['kpiCards', 'groupes']
    )
    expect(lien).toBe(
      `${window.location.origin}/territoire/com/80021?selectedRegne=Animalia&selectedClasse=Aves%2CMammalia&selectedFamille=Ardeidae&selectedGroup2=Oiseaux&stats=kpiCards%2Cgroupes`
    )
  })
})

describe('Revue adverse : une valeur vide sur un rang reste « Valeur vide »', () => {
  it.each([null, undefined, ''])('formatFilterValue(selectedClasse, %s)', (v) => {
    expect(formatFilterValue('selectedClasse', v)).toBe('Valeur vide')
  })
  it('la pastille nomme la clé : « Classe », jamais `selectedClasse`', () => {
    expect(FILTER_LABELS.selectedClasse).toBe('Classe')
    expect(FILTER_LABELS.selectedPhylum).toBe('Phylum')
  })
})
