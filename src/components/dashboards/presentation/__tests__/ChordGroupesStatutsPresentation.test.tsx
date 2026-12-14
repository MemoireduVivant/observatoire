// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests présentation PURE `ChordGroupesStatutsPresentation` (story 18-52, AC1/AC6).
 * Couvre : geste de clic neutre (arc groupe `{dim:'group2'}`, arc LR `{dim:'redListCategory'}`,
 * ruban = LES DEUX), grisage P6 à deux pilotes (`activeGroupe` libellé + `activeLR` CODE),
 * affordance d'action du tooltip (filterable vs lecture seule), branche comparaison miroir,
 * repli « Aucune donnée de liste rouge » sur matrice nulle.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ChordGroupesStatutsPresentation from '../ChordGroupesStatutsPresentation'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

type Arc = { id: string; color: string; value: number }
type Ribbon = { source: Arc; target: Arc }
type ColorsFn = (arc: { id: string }) => string
type ArcClickFn = (arc: { id: string }) => void
type RibbonClickFn = (ribbon: { source: { id: string }; target: { id: string } }) => void
type ArcTooltipFn = (args: { arc: Arc }) => React.ReactElement
type RibbonTooltipFn = (args: { ribbon: Ribbon }) => React.ReactElement

let capturedColors: ColorsFn | undefined
let capturedArcClick: ArcClickFn | undefined
let capturedRibbonClick: RibbonClickFn | undefined
let capturedArcTooltip: ArcTooltipFn | undefined
let capturedRibbonTooltip: RibbonTooltipFn | undefined

vi.mock('@nivo/chord', () => ({
  ResponsiveChord: ({ colors, onArcClick, onRibbonClick, arcTooltip, ribbonTooltip }: {
    colors: ColorsFn
    onArcClick: ArcClickFn
    onRibbonClick: RibbonClickFn
    arcTooltip: ArcTooltipFn
    ribbonTooltip: RibbonTooltipFn
  }) => {
    capturedColors = colors
    capturedArcClick = onArcClick
    capturedRibbonClick = onRibbonClick
    capturedArcTooltip = arcTooltip
    capturedRibbonTooltip = ribbonTooltip
    return <div data-testid="chord" />
  },
}))

const GRAY = '#d1d5db'

// keys : 2 groupes + 6 catégories LR. Connexions : Oiseaux↔VU (idx 4), Insectes↔LC (idx 6).
const keys = ['Oiseaux', 'Insectes', 'CR', 'EN', 'VU', 'NT', 'LC', 'Non évalué']
function mkMatrix(): number[][] {
  const N = keys.length
  const m = Array.from({ length: N }, () => new Array(N).fill(0))
  m[0][4] = 3; m[4][0] = 3 // Oiseaux ↔ VU
  m[1][6] = 2; m[6][1] = 2 // Insectes ↔ LC
  return m
}

function baseProps() {
  return { matrix: mkMatrix(), keys, colorKey: 'group2' }
}

describe('ChordGroupesStatutsPresentation (story 18-52)', () => {
  it('AC1 — matrice nulle ⇒ « Aucune donnée de liste rouge »', () => {
    render(<ChordGroupesStatutsPresentation {...baseProps()} matrix={null} />)
    expect(screen.getByTestId('no-data').textContent).toContain('Aucune donnée de liste rouge')
  })

  it('AC5 — clic arc GROUPE émet { dim:"group2", value }', () => {
    const onSelect = vi.fn()
    render(<ChordGroupesStatutsPresentation {...baseProps()} onSelect={onSelect} />)
    capturedArcClick!({ id: 'Oiseaux' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'group2', value: 'Oiseaux' })
  })

  it('AC5 — clic arc LR émet { dim:"redListCategory", value:"VU" }', () => {
    const onSelect = vi.fn()
    render(<ChordGroupesStatutsPresentation {...baseProps()} onSelect={onSelect} />)
    capturedArcClick!({ id: 'VU' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })
  })

  it('AC5 — clic ruban émet LES DEUX (groupe puis LR)', () => {
    const onSelect = vi.fn()
    render(<ChordGroupesStatutsPresentation {...baseProps()} onSelect={onSelect} />)
    capturedRibbonClick!({ source: { id: 'Oiseaux' }, target: { id: 'VU' } })
    expect(onSelect).toHaveBeenNthCalledWith(1, { dim: 'group2', value: 'Oiseaux' })
    expect(onSelect).toHaveBeenNthCalledWith(2, { dim: 'redListCategory', value: 'VU' })
  })

  it('AC5 — ruban source=LR : démêle correctement groupe vs statut', () => {
    const onSelect = vi.fn()
    render(<ChordGroupesStatutsPresentation {...baseProps()} onSelect={onSelect} />)
    capturedRibbonClick!({ source: { id: 'VU' }, target: { id: 'Oiseaux' } })
    expect(onSelect).toHaveBeenNthCalledWith(1, { dim: 'group2', value: 'Oiseaux' })
    expect(onSelect).toHaveBeenNthCalledWith(2, { dim: 'redListCategory', value: 'VU' })
  })

  it('lecture seule (sans onSelect) ⇒ clic arc inerte', () => {
    render(<ChordGroupesStatutsPresentation {...baseProps()} />)
    expect(() => capturedArcClick!({ id: 'Oiseaux' })).not.toThrow()
  })

  it('AC6 — sans sélection : couleurs normales (aucun grisage)', () => {
    render(<ChordGroupesStatutsPresentation {...baseProps()} />)
    expect(capturedColors!({ id: 'Oiseaux' })).toBe('#111')
    expect(capturedColors!({ id: 'Insectes' })).toBe('#222')
    expect(capturedColors!({ id: 'VU' })).not.toBe(GRAY)
  })

  it('AC6 — activeGroupe (libellé) grise les arcs de groupe hors-sélection', () => {
    render(<ChordGroupesStatutsPresentation {...baseProps()} activeGroupe="Oiseaux" />)
    expect(capturedColors!({ id: 'Oiseaux' })).toBe('#111')
    expect(capturedColors!({ id: 'Insectes' })).toBe(GRAY)
  })

  it('AC6 — activeLR (CODE) grise les arcs LR hors-sélection + groupes non connectés', () => {
    render(<ChordGroupesStatutsPresentation {...baseProps()} activeLR="VU" />)
    // Arc LR non sélectionné grisé, sélectionné conservé.
    expect(capturedColors!({ id: 'EN' })).toBe(GRAY)
    expect(capturedColors!({ id: 'VU' })).not.toBe(GRAY)
    // Oiseaux connecté à VU → conservé ; Insectes connecté à LC (pas VU) → grisé.
    expect(capturedColors!({ id: 'Oiseaux' })).toBe('#111')
    expect(capturedColors!({ id: 'Insectes' })).toBe(GRAY)
  })

  it('AC1 — tooltip arc rend l’action quand filterable', () => {
    render(<ChordGroupesStatutsPresentation {...baseProps()} onSelect={vi.fn()} />)
    const { container } = render(capturedArcTooltip!({ arc: { id: 'Oiseaux', color: '#111', value: 3 } }))
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).toContain('Cliquez pour filtrer par groupe')
  })

  it('AC1 — tooltip arc LR : action « statut liste rouge »', () => {
    render(<ChordGroupesStatutsPresentation {...baseProps()} onSelect={vi.fn()} />)
    const { container } = render(capturedArcTooltip!({ arc: { id: 'VU', color: '#cc0000', value: 3 } }))
    expect(container.textContent).toContain('Cliquez pour filtrer par statut liste rouge')
  })

  it('AC1 — tooltip sans action en lecture seule', () => {
    render(<ChordGroupesStatutsPresentation {...baseProps()} />)
    const { container } = render(capturedArcTooltip!({ arc: { id: 'Oiseaux', color: '#111', value: 3 } }))
    expect(container.textContent).toContain('Oiseaux')
    expect(container.textContent).not.toContain('Cliquez pour filtrer')
  })

  // — story 18-66 : feuille groupe (`groupeDrillLeaf`) coupe la descente GROUPE, garde l'axe LR —
  it('18-66 — groupeDrillLeaf : clic arc GROUPE INERTE (descente coupée)', () => {
    const onSelect = vi.fn()
    render(<ChordGroupesStatutsPresentation {...baseProps()} onSelect={onSelect} groupeDrillLeaf />)
    capturedArcClick!({ id: 'Oiseaux' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('18-66 — groupeDrillLeaf : clic arc LR reste ACTIF (axe orthogonal hors chaîne)', () => {
    const onSelect = vi.fn()
    render(<ChordGroupesStatutsPresentation {...baseProps()} onSelect={onSelect} groupeDrillLeaf />)
    capturedArcClick!({ id: 'VU' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })
  })

  it('18-66 — groupeDrillLeaf : ruban n’émet QUE l’axe LR (plus de descente groupe)', () => {
    const onSelect = vi.fn()
    render(<ChordGroupesStatutsPresentation {...baseProps()} onSelect={onSelect} groupeDrillLeaf />)
    capturedRibbonClick!({ source: { id: 'Oiseaux' }, target: { id: 'VU' } })
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })
  })

  it('18-66 — groupeDrillLeaf : tooltip arc GROUPE sans action de descente ; arc LR conservé', () => {
    render(<ChordGroupesStatutsPresentation {...baseProps()} onSelect={vi.fn()} groupeDrillLeaf />)
    const grp = render(capturedArcTooltip!({ arc: { id: 'Oiseaux', color: '#111', value: 3 } }))
    expect(grp.container.textContent).toContain('Oiseaux')
    expect(grp.container.textContent).not.toContain('Cliquez pour filtrer')
    const lr = render(capturedArcTooltip!({ arc: { id: 'VU', color: '#cc0000', value: 3 } }))
    expect(lr.container.textContent).toContain('Cliquez pour filtrer par statut liste rouge')
  })

  it('comparaison : tooltip miroir rend les deux territoires', () => {
    render(
      <ChordGroupesStatutsPresentation
        {...baseProps()}
        comparisonMaps={{
          arcMapGroupes: new Map([['Oiseaux', 12]]),
          arcMapLR: new Map([['VU', 5]]),
          ribbonMap: new Map([['Oiseaux|VU', 4]]),
        }}
        currentTerritoireLabel="Abbeville"
        comparisonTerritoireLabel="Amiens"
      />,
    )
    const { container } = render(capturedArcTooltip!({ arc: { id: 'Oiseaux', color: '#111', value: 3 } }))
    expect(container.textContent).toContain('Abbeville')
    expect(container.textContent).toContain('Amiens')
  })
})
