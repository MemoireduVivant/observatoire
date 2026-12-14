// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-6 AC2/AC3/AC13 — `<TreemapTaxonomiquePresentation>` props-only (@nivo/treemap).
 * Geste structural neutre `{level,id}` (union neutre ne porte pas classe/regne, C.3).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
// Mock léger du tooltip pour exposer le `label` rendu (assertion 18-41 sur le nom de tête).
vi.mock('@/components/ui/ChartTooltipContent', () => ({
  default: ({ label, surtitre, labelItalique }: { label: string; surtitre?: { texte: string; italique: boolean }; labelItalique?: boolean }) => (
    <div>
      {surtitre && <div data-testid="tooltip-surtitre" data-italique={String(surtitre.italique)}>{surtitre.texte}</div>}
      <div data-testid="tooltip-label" data-italique={String(!!labelItalique)}>{label}</div>
    </div>
  ),
}))

interface Captured {
  data: any
  onClick?: (n: any) => void
  colors: any
  label: (n: any) => string
  parentLabel: (n: any) => string
  tooltip: (arg: { node: any }) => React.ReactNode
}
let captured: Captured | null = null
vi.mock('@nivo/treemap', () => ({
  ResponsiveTreeMap: (props: Captured) => { captured = props; return <div data-testid="treemap" /> },
}))

import TreemapTaxonomiquePresentation from '../TreemapTaxonomiquePresentation'

const TREE = {
  id: 'Toutes les observations',
  _level: 'root' as const,
  children: [
    { id: 'Animalia', _level: 'regne' as const, children: [
      { id: 'Aves', _level: 'classe' as const, value: 7 },
    ] },
  ],
}

describe('TreemapTaxonomiquePresentation', () => {
  beforeEach(() => { captured = null })

  it('rend le treemap (props-only)', () => {
    render(<TreemapTaxonomiquePresentation data={TREE} />)
    expect(captured!.data.id).toBe('Toutes les observations')
  })

  it('data null → NoDataAnimation', () => {
    render(<TreemapTaxonomiquePresentation data={null} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('sans onNodeSelect : onClick absent (affordance gated)', () => {
    render(<TreemapTaxonomiquePresentation data={TREE} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('clic nœud → geste structural {level,id}', () => {
    const onNodeSelect = vi.fn()
    render(<TreemapTaxonomiquePresentation data={TREE} onNodeSelect={onNodeSelect} />)
    captured!.onClick!({ id: 'Aves', data: { _level: 'classe' } })
    expect(onNodeSelect).toHaveBeenCalledWith({ level: 'classe', id: 'Aves' })
  })

  it('colorMap : fonction de couleur fournie', () => {
    render(<TreemapTaxonomiquePresentation data={TREE} />)
    expect(typeof captured!.colors).toBe('function')
    expect(captured!.colors({ id: 'Animalia' })).toMatch(/^#/)
  })

  // Story 18-41 — id path-based fiche : label/parentLabel/tooltip splittent `split('|')[0]`.
  const PATH_ID = 'Erithacus rubecula|Muscicapidae|Passeriformes|Aves|Chordata|Animalia'

  it('AC1 — label de cellule = nom de tête (id path-based splitté)', () => {
    render(<TreemapTaxonomiquePresentation data={TREE} />)
    const rendered = captured!.label({ id: PATH_ID })
    expect(rendered).toBe('Erithacus rubecula')
    expect(rendered).not.toContain('|')
  })

  it('AC2 — parentLabel = nom de tête si nœud large, vide si étroit', () => {
    render(<TreemapTaxonomiquePresentation data={TREE} />)
    expect(captured!.parentLabel({ id: PATH_ID, width: 120 })).toBe('Erithacus rubecula')
    expect(captured!.parentLabel({ id: PATH_ID, width: 40 })).toBe('')
  })

  it('AC3 — tooltip label = nom de tête (sans lignage concaténé)', () => {
    render(<TreemapTaxonomiquePresentation data={TREE} />)
    render(<>{captured!.tooltip({ node: { id: PATH_ID, color: '#2d5016', value: 7, data: { _level: 'classe' } } })}</>)
    const tip = screen.getByTestId('tooltip-label')
    expect(tip).toHaveTextContent('Erithacus rubecula')
    expect(tip.textContent).not.toContain('|')
  })

  it('AC5 — territoire (id simple sans `|`) : split = no-op (le nom affiché est le nom français)', () => {
    render(<TreemapTaxonomiquePresentation data={TREE} />)
    expect(captured!.label({ id: 'Passeriformes' })).toBe('Passereaux')
    expect(captured!.parentLabel({ id: 'Passeriformes', width: 120 })).toBe('Passereaux')
  })

  // Série `backlog-noms-fr` (story 4, D4-1, D-N1, D-N10, D-N2).
  describe('noms français (backlog-noms-fr-4)', () => {
    it('libellé posé : le nom français du rang (« Oiseaux »), latin sans traduction tel quel', () => {
      render(<TreemapTaxonomiquePresentation data={TREE} />)
      expect(captured!.label({ id: 'Aves', data: { id: 'Aves', _level: 'classe' } })).toBe('Oiseaux')
      expect(captured!.label({ id: 'Succineidae|Stylommatophora', data: { _level: 'famille' } })).toBe('Succineidae')
      expect(captured!.label({ id: 'Toutes les observations', data: { _level: 'root' } })).toBe('Toutes les observations')
    })

    it('infobulle : « Oiseaux » en titre, « Aves » en surtitre romain', () => {
      render(<TreemapTaxonomiquePresentation data={TREE} />)
      render(<>{captured!.tooltip({ node: { id: 'Aves', color: '#2d5016', value: 7, data: { _level: 'classe' } } })}</>)
      expect(screen.getByTestId('tooltip-label')).toHaveTextContent('Oiseaux')
      expect(screen.getByTestId('tooltip-surtitre')).toHaveTextContent('Aves')
      expect(screen.getByTestId('tooltip-surtitre').dataset.italique).toBe('false')
    })

    it('feuille espèce de la fiche : « Citron », latin en surtitre italique ; sans nom, le latin seul en italique', () => {
      render(<TreemapTaxonomiquePresentation data={TREE} />)
      const citron = {
        id: 'Gonepteryx rhamni|Pieridae|Lepidoptera|#54383', color: '#2d5016', value: 3,
        data: { _level: 'nom_valide', nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)' },
      }
      expect(captured!.label(citron)).toBe('Citron')
      render(<>{captured!.tooltip({ node: citron })}</>)
      expect(screen.getByTestId('tooltip-label')).toHaveTextContent('Citron')
      expect(screen.getByTestId('tooltip-surtitre')).toHaveTextContent('Gonepteryx rhamni')
      expect(screen.getByTestId('tooltip-surtitre').dataset.italique).toBe('true')
    })

    it('feuille espèce sans nom français : le latin, une fois, en italique', () => {
      render(<TreemapTaxonomiquePresentation data={TREE} />)
      const xus = { id: 'Xus yus|Succineidae|#999', color: '#2d5016', value: 1, data: { _level: 'nom_valide' } }
      expect(captured!.label(xus)).toBe('Xus yus')
      render(<>{captured!.tooltip({ node: xus })}</>)
      expect(screen.getByTestId('tooltip-label')).toHaveTextContent('Xus yus')
      expect(screen.getByTestId('tooltip-label').dataset.italique).toBe('true')
      expect(screen.queryByTestId('tooltip-surtitre')).toBeNull()
    })

    it('le clic pose toujours l\'id latin (D-N2), jamais le nom affiché', () => {
      const onNodeSelect = vi.fn()
      render(<TreemapTaxonomiquePresentation data={TREE} onNodeSelect={onNodeSelect} />)
      captured!.onClick!({ id: 'Aves', path: 'Aves', color: '#2d5016', value: 7, data: { id: 'Aves', _level: 'classe' } })
      expect(onNodeSelect).toHaveBeenCalledWith({ level: 'classe', id: 'Aves' })
    })
  })
})
