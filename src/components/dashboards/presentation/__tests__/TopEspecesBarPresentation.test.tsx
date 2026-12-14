// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

// Mock ResizeObserver (requis par Nivo)
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

// Capture des props transmises à ResponsiveBar (data + tooltip + onClick).
let capturedProps: Record<string, any> | null = null
vi.mock('@nivo/bar', () => ({
  ResponsiveBar: (props: Record<string, any>) => {
    capturedProps = props
    return <div data-testid="responsive-bar" />
  },
}))

import TopEspecesBarPresentation, { type TopEspeceBar } from '../TopEspecesBarPresentation'

// Barres en ordre RANG DESC (#1 en tête) — convention d'entrée de la présentation.
const bars: TopEspeceBar[] = [
  { cdRef: '111', nomVern: 'Moineau domestique', nomValide: 'Passer domesticus', groupe: 'Passereaux', nbObs: 150 },
  { cdRef: '222', nomVern: 'Merle noir', nomValide: 'Turdus merula', groupe: 'Passereaux', nbObs: 90 },
  { cdRef: '333', nomVern: 'Grand Capricorne du chêne très long', nomValide: 'Cerambyx cerdo', groupe: 'Coléoptères', nbObs: 40 },
]

describe('TopEspecesBarPresentation', () => {
  it('affiche NoDataAnimation quand bars est vide', () => {
    render(<TopEspecesBarPresentation bars={[]} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('projette les barres en datum Nivo (ObservationsColor, reverse d\'affichage, top en dernier)', () => {
    capturedProps = null
    render(<TopEspecesBarPresentation bars={bars} />)
    const data = capturedProps!.data as any[]
    expect(data).toHaveLength(3)
    // `.reverse()` d'affichage : #1 (cdRef 111) en DERNIER (haut du chart Nivo horizontal).
    expect(data[data.length - 1].cdRef).toBe('111')
    expect(data[0].cdRef).toBe('333')
    data.forEach((d) => {
      expect(d).toHaveProperty('ObservationsColor')
      expect(typeof d.ObservationsColor).toBe('string')
    })
    expect(capturedProps!.layout).toBe('horizontal')
    expect(capturedProps!.keys).toEqual(['Observations'])
    expect(capturedProps!.indexBy).toBe('espece')
  })

  it('tronque le libellé > 25 caractères avec …', () => {
    capturedProps = null
    render(<TopEspecesBarPresentation bars={bars} />)
    const data = capturedProps!.data as any[]
    const longBar = data.find((d) => d.cdRef === '333')!
    // L'index Nivo est le cd_ref (unique) ; le nom tronqué est celui de l'axe (revue backlog-noms-fr-4, R1).
    expect(longBar.espece).toBe('333')
    expect(longBar.nomAxe.length).toBeLessThanOrEqual(25)
    expect(longBar.nomAxe).toContain('…')
    expect(capturedProps!.axisLeft.format('333')).toBe(longBar.nomAxe)
    // Le nom complet reste disponible pour le tooltip.
    expect(longBar.nomVern).toBe('Grand Capricorne du chêne très long')
  })

  it('onSelect émet la barre cliquée (porte cdRef)', () => {
    capturedProps = null
    const onSelect = vi.fn()
    render(<TopEspecesBarPresentation bars={bars} onSelect={onSelect} actions={['x']} />)
    // Simule un clic Nivo sur la barre #1.
    capturedProps!.onClick({ data: { cdRef: '111' } })
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ cdRef: '111', nbObs: 150 }))
  })

  it('lecture seule (pas d\'onSelect) ⇒ onClick non câblé', () => {
    capturedProps = null
    render(<TopEspecesBarPresentation bars={bars} />)
    expect(capturedProps!.onClick).toBeUndefined()
  })

  it('tooltip rend ChartTooltipContent avec la ligne actions « filtrer » passée en prop', () => {
    capturedProps = null
    render(<TopEspecesBarPresentation bars={bars} onSelect={vi.fn()} actions={['Cliquez pour filtrer par espèce']} />)
    const Tooltip = capturedProps!.tooltip
    render(<Tooltip data={{ nomVern: 'Merle noir', Observations: 90, groupe: 'Passereaux' }} color="#123456" />)
    expect(screen.getByText('Cliquez pour filtrer par espèce')).toBeInTheDocument()
    expect(screen.getByText('Merle noir')).toBeInTheDocument()
  })

  it('tooltip rend la ligne actions « voir la fiche » (variante fiche)', () => {
    capturedProps = null
    render(<TopEspecesBarPresentation bars={bars} onSelect={vi.fn()} actions={['Cliquez pour voir la fiche de l\'espèce']} />)
    const Tooltip = capturedProps!.tooltip
    render(<Tooltip data={{ nomVern: 'Merle noir', Observations: 90, groupe: 'Passereaux' }} color="#123456" />)
    expect(screen.getByText('Cliquez pour voir la fiche de l\'espèce')).toBeInTheDocument()
  })

  it('isFilterable=false (pas d\'onSelect) ⇒ aucune ligne d\'action dans le tooltip', () => {
    capturedProps = null
    render(<TopEspecesBarPresentation bars={bars} actions={['Cliquez pour filtrer par espèce']} />)
    const Tooltip = capturedProps!.tooltip
    render(<Tooltip data={{ nomVern: 'Merle noir', Observations: 90, groupe: 'Passereaux' }} color="#123456" />)
    expect(screen.queryByText('Cliquez pour filtrer par espèce')).not.toBeInTheDocument()
  })
})
