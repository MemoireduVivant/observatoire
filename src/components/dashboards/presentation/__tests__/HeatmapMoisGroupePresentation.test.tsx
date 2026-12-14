// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-6 AC2/AC3/AC13 — `<HeatmapMoisGroupePresentation>` props-only (@nivo/heatmap).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59'] }))

interface Captured { data: any; onClick?: (c: any) => void; layers: any[] }
let captured: Captured | null = null
vi.mock('@nivo/heatmap', () => ({
  ResponsiveHeatMap: (props: Captured) => { captured = props; return <div data-testid="heatmap" /> },
}))

import HeatmapMoisGroupePresentation from '../HeatmapMoisGroupePresentation'

const ROWS = [
  { id: 'Oiseaux', data: [{ x: 'Mars', y: 1.9, rawY: 6 }] },
  { id: 'Insectes', data: [{ x: 'Juin', y: 1.1, rawY: 2 }] },
]

describe('HeatmapMoisGroupePresentation', () => {
  beforeEach(() => { captured = null })

  it('rend la heatmap (props-only)', () => {
    render(<HeatmapMoisGroupePresentation rows={ROWS} />)
    expect(captured!.data.length).toBe(2)
  })

  it('lignes vides → NoDataAnimation', () => {
    render(<HeatmapMoisGroupePresentation rows={[]} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('clic cellule drillable → {dim: drillDim}', () => {
    const onSelect = vi.fn()
    render(<HeatmapMoisGroupePresentation rows={ROWS} onSelect={onSelect} drillDim="groupe" canDrillDown />)
    captured!.onClick!({ serieId: 'Oiseaux', data: { x: 'Mars' } })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'groupe', value: 'Oiseaux' })
  })

  it('non drillable → onClick absent', () => {
    render(<HeatmapMoisGroupePresentation rows={ROWS} onSelect={vi.fn()} drillDim="famille" canDrillDown={false} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('selectedMois → layer de surlignage inséré', () => {
    render(<HeatmapMoisGroupePresentation rows={ROWS} selectedMois={3} />)
    // layer custom inséré après 'cells' (5 layers de base + 1)
    expect(captured!.layers.length).toBe(6)
  })

  // ─── story 18-10 (AC4, D3) : surlignage du GROUPE actif (makeGroupeDimLayer) ───
  /** Cellules factices au format passé par Nivo aux custom layers (id/serieId/data.x). */
  const LAYER_CELLS = [
    { id: 'Oiseaux.Mars', serieId: 'Oiseaux', x: 10, y: 10, width: 20, height: 20, data: { x: 'Mars' } },
    { id: 'Insectes.Juin', serieId: 'Insectes', x: 30, y: 10, width: 20, height: 20, data: { x: 'Juin' } },
  ]
  /** Le seul layer FONCTION (≠ chaînes 'grid'/'axes'/…) inséré dans `layers`. */
  const customLayer = () => captured!.layers.find((l) => typeof l === 'function') as React.FC<{ cells: any[] }>

  it('selectedGroupe → layer de surlignage groupe inséré', () => {
    render(<HeatmapMoisGroupePresentation rows={ROWS} selectedGroupe="Oiseaux" />)
    expect(captured!.layers.length).toBe(6)
  })

  it('selectedGroupe null → aucun layer custom (rendu byte-identique territoire)', () => {
    render(<HeatmapMoisGroupePresentation rows={ROWS} selectedGroupe={null} />)
    expect(captured!.layers.length).toBe(5)
    expect(captured!.layers.every((l) => typeof l === 'string')).toBe(true)
  })

  it('makeGroupeDimLayer grise les lignes dont le groupe n’est PAS sélectionné', () => {
    render(<HeatmapMoisGroupePresentation rows={ROWS} selectedGroupe="Oiseaux" />)
    const Layer = customLayer()
    const { container } = render(<svg><Layer cells={LAYER_CELLS} /></svg>)
    // Seule la cellule « Insectes » (non sélectionnée) est voilée → 1 rect.
    const rects = container.querySelectorAll('rect')
    expect(rects.length).toBe(1)
  })

  it('makeGroupeDimLayer (multi) grise uniquement les groupes hors sélection', () => {
    render(<HeatmapMoisGroupePresentation rows={ROWS} selectedGroupe={['Oiseaux', 'Insectes']} />)
    const Layer = customLayer()
    const { container } = render(<svg><Layer cells={LAYER_CELLS} /></svg>)
    // Les deux groupes sont sélectionnés → aucune ligne voilée → layer rend null.
    expect(container.querySelectorAll('rect').length).toBe(0)
  })

  // Chemin combinatoire NEUF (mois ET groupe contraints) : les deux voiles coexistent, insérés
  // après 'cells'. 5 layers de base + 2 customs = 7 ; les deux voiles voilent des cellules
  // ORTHOGONALES (mois voile par colonne, groupe par ligne) ⇒ aucun ne rend null sur ces cells.
  it('selectedMois + selectedGroupe → les DEUX voiles coexistent (7 layers, 2 customs actifs)', () => {
    render(<HeatmapMoisGroupePresentation rows={ROWS} selectedMois={3} selectedGroupe="Oiseaux" />)
    const customs = captured!.layers.filter((l) => typeof l === 'function') as Array<React.FC<{ cells: any[] }>>
    expect(captured!.layers.length).toBe(7)
    expect(customs.length).toBe(2)
    // Chaque voile produit son rect sur les cells orthogonales (ni l'un ni l'autre ne rend null).
    for (const Layer of customs) {
      const { container } = render(<svg><Layer cells={LAYER_CELLS} /></svg>)
      expect(container.querySelectorAll('rect').length).toBe(1)
    }
  })
})
