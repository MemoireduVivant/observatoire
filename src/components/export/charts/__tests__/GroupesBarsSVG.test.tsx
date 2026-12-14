// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

vi.mock('@react-pdf/renderer', () => ({
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
  Svg: ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>,
  Rect: () => null,
}))

vi.mock('../../PDFDocument', () => ({
  fmtNum: (n: number) => String(n),
}))

import GroupesBarsSVG from '../GroupesBarsSVG'

const data6 = [
  { groupe: 'Oiseaux', nbObs: 300, nbEspeces: 50 },
  { groupe: 'Insectes', nbObs: 200, nbEspeces: 30 },
  { groupe: 'Plantes', nbObs: 150, nbEspeces: 25 },
  { groupe: 'Mammifères', nbObs: 80, nbEspeces: 10 },
  { groupe: 'Amphibiens', nbObs: 40, nbEspeces: 5 },
  { groupe: 'Reptiles', nbObs: 20, nbEspeces: 3 },
]

describe('GroupesBarsSVG', () => {
  it('renders sans crash avec 6 groupes', () => {
    const { container } = render(<GroupesBarsSVG data={data6} />)
    expect(container).toBeTruthy()
  })

  it('affiche les labels des groupes', () => {
    const { getByText } = render(<GroupesBarsSVG data={data6} />)
    expect(getByText('Oiseaux')).toBeTruthy()
    expect(getByText('Insectes')).toBeTruthy()
  })

  it('respecte maxItems — affiche au plus 3 groupes', () => {
    const { container } = render(<GroupesBarsSVG data={data6} maxItems={3} />)
    const spans = container.querySelectorAll('span')
    const groupLabels = Array.from(spans).filter((el) =>
      data6.some((d) => d.groupe === el.textContent)
    )
    expect(groupLabels.length).toBe(3)
  })

  it('affiche nbEspeces quand showEspeces=true et nbEspeces défini', () => {
    const { container } = render(<GroupesBarsSVG data={data6} showEspeces={true} />)
    expect(container.textContent).toContain('esp.')
  })

  it('showEspeces=true avec nbEspeces absent → affiche nbObs, pas "undefined esp." ni "null esp."', () => {
    const dataNoEspeces = [{ groupe: 'Oiseaux', nbObs: 300 }]
    const { container } = render(<GroupesBarsSVG data={dataNoEspeces} showEspeces={true} />)
    expect(container.textContent).not.toContain('undefined esp.')
    expect(container.textContent).not.toContain('null esp.')
    expect(container.textContent).toContain('300')
  })

  it('affiche nbObs quand showEspeces=false', () => {
    const { container } = render(<GroupesBarsSVG data={[{ groupe: 'Oiseaux', nbObs: 300 }]} showEspeces={false} />)
    expect(container.textContent).toContain('300')
  })

  it('renders sans crash avec tableau vide', () => {
    const { container } = render(<GroupesBarsSVG data={[]} />)
    expect(container).toBeTruthy()
  })

  it('renders sans crash avec un seul élément', () => {
    const { container } = render(<GroupesBarsSVG data={[{ groupe: 'Oiseaux', nbObs: 100 }]} />)
    expect(container).toBeTruthy()
  })
})
