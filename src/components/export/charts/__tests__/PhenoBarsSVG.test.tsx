// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

vi.mock('@react-pdf/renderer', () => ({
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children, style }: { children?: React.ReactNode; style?: Record<string, unknown> }) => (
    <span data-bold={style?.fontWeight === 'bold' ? 'true' : undefined}>{children}</span>
  ),
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
  Svg: ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>,
  Rect: () => null,
}))

import PhenoBarsSVG from '../PhenoBarsSVG'

const data12 = Array.from({ length: 12 }, (_, i) => ({ mois: i + 1, nbObs: (i + 1) * 10 }))
const dataZero = Array.from({ length: 12 }, (_, i) => ({ mois: i + 1, nbObs: 0 }))

describe('PhenoBarsSVG', () => {
  it('renders sans crash avec 12 mois', () => {
    const { container } = render(<PhenoBarsSVG data={data12} />)
    expect(container).toBeTruthy()
  })

  it('affiche exactement 12 labels de mois', () => {
    const { container } = render(<PhenoBarsSVG data={data12} />)
    const spans = Array.from(container.querySelectorAll('span')).filter(
      (el) => el.textContent !== '' && 'JFMAMJJASOND'.includes(el.textContent ?? '')
    )
    expect(spans.length).toBe(12)
  })

  it('le label du mois actif (Février) est en gras, les autres non', () => {
    // moisActif=2 → index 1 → label 'F' (unique dans MONTH_LABELS)
    const { container } = render(<PhenoBarsSVG data={data12} moisActif={2} />)
    const boldLabels = container.querySelectorAll('span[data-bold="true"]')
    expect(boldLabels.length).toBe(1)
    expect(boldLabels[0].textContent).toBe('F')
  })

  it('renders sans crash avec données à zéro', () => {
    const { container } = render(<PhenoBarsSVG data={dataZero} />)
    expect(container).toBeTruthy()
  })

  it('renders sans crash avec tableau vide', () => {
    const { container } = render(<PhenoBarsSVG data={[]} />)
    expect(container).toBeTruthy()
  })

  it('renders sans crash avec moisActif hors-bornes (0 ou 13)', () => {
    const { container: c1 } = render(<PhenoBarsSVG data={data12} moisActif={0} />)
    const { container: c2 } = render(<PhenoBarsSVG data={data12} moisActif={13} />)
    expect(c1).toBeTruthy()
    expect(c2).toBeTruthy()
    // Aucun label actif pour des valeurs hors-bornes
    expect(c1.querySelectorAll('span[data-bold="true"]').length).toBe(0)
    expect(c2.querySelectorAll('span[data-bold="true"]').length).toBe(0)
  })
})
