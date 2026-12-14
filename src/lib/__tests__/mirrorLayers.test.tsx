// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { makeMirrorBarLayer, makeMirrorLineLayer } from '../mirrorLayers'
import { tooltipPalette } from '../../utils/colors'

const palette = tooltipPalette('#2d5016')

function renderSvg(layer: React.ReactElement) {
  return render(
    <svg data-testid="root" width={400} height={200}>
      {layer}
    </svg>,
  )
}

describe('makeMirrorLineLayer', () => {
  it('rend une box de tooltip centrée sur le point cible', () => {
    const Layer = makeMirrorLineLayer({
      matchKey: (x) => x,
      targetKey: 6,
      value: 42,
      color: '#2d5016',
      palette,
      label: 'Juin',
    })
    const points = [
      { x: 50, y: 80, data: { x: 5 } },
      { x: 150, y: 80, data: { x: 6 } },
      { x: 250, y: 40, data: { x: 7 } },
    ]
    const { container } = renderSvg(<Layer points={points} innerWidth={400} innerHeight={200} />)
    const rect = container.querySelector('rect')
    expect(rect).not.toBeNull()
    // Centre horizontal du tooltip (W=180) ≈ centré sur cx=150 → tx ≈ 150-90 = 60
    expect(rect?.getAttribute('x')).toBe('60')
    // Label affiché
    expect(container.textContent).toContain('Juin')
    // Valeur formatée fr-FR (sans séparateur ici car 42)
    expect(container.textContent).toContain('42')
    // Cercle de mise en évidence présent (line layer)
    expect(container.querySelectorAll('circle').length).toBe(2)
  })

  it('retourne null si targetKey absent des points', () => {
    const Layer = makeMirrorLineLayer({
      matchKey: (x) => x,
      targetKey: 99,
      value: 10,
      color: '#000',
      palette,
    })
    const points = [{ x: 0, y: 0, data: { x: 1 } }]
    const { container } = renderSvg(<Layer points={points} innerWidth={400} innerHeight={200} />)
    expect(container.querySelector('rect')).toBeNull()
  })

  it('flip vertical : tooltip dessous quand cy est trop proche du haut', () => {
    const Layer = makeMirrorLineLayer({
      matchKey: (x) => x,
      targetKey: 1,
      value: 5,
      color: '#000',
      palette,
    })
    const points = [{ x: 200, y: 5, data: { x: 1 } }]
    const { container } = renderSvg(<Layer points={points} innerWidth={400} innerHeight={200} />)
    const rect = container.querySelector('rect')
    // ty initial = cy - 70 - 14 = 5 - 84 = négatif → flip → ty = cy + 14 = 19
    expect(rect?.getAttribute('y')).toBe('19')
  })

  it('clamp horizontal : tooltip ne sort pas du chart à droite', () => {
    const Layer = makeMirrorLineLayer({
      matchKey: (x) => x,
      targetKey: 1,
      value: 5,
      color: '#000',
      palette,
    })
    const points = [{ x: 395, y: 100, data: { x: 1 } }]
    const { container } = renderSvg(<Layer points={points} innerWidth={400} innerHeight={200} />)
    const rect = container.querySelector('rect')
    // tx = innerWidth - W - 4 = 400 - 180 - 4 = 216
    expect(rect?.getAttribute('x')).toBe('216')
  })

  it('P7 — clamp bas : tooltip ne sort pas du chart en bas après bascule', () => {
    // Chart de hauteur 80, point haut → flip dessous → flip dépasse en bas → clamp
    const Layer = makeMirrorLineLayer({
      matchKey: (x) => x,
      targetKey: 1,
      value: 5,
      color: '#000',
      palette,
    })
    const points = [{ x: 200, y: 5, data: { x: 1 } }]
    const { container } = renderSvg(<Layer points={points} innerWidth={400} innerHeight={80} />)
    const rect = container.querySelector('rect')
    // ty initial = 5 - 70 - 14 = -79 → flip → 5 + 14 = 19. Mais 19 + 70 = 89 > 80 - 4 = 76
    // → clamp : ty = max(4, 80 - 70 - 4) = max(4, 6) = 6
    expect(rect?.getAttribute('y')).toBe('6')
  })
})

describe('makeMirrorBarLayer', () => {
  it('rend une box centrée sur la barre cible (centre = bar.x + bar.width/2)', () => {
    const Layer = makeMirrorBarLayer({
      matchKey: (b) => b.data.indexValue,
      targetKey: '2020',
      value: 1234,
      color: '#2d5016',
      palette,
      unit: 'espèces',
    })
    const bars = [
      { x: 100, y: 50, width: 40, height: 100, data: { indexValue: '2020' } },
    ]
    const { container } = renderSvg(<Layer bars={bars} innerWidth={400} innerHeight={200} />)
    const rect = container.querySelector('rect')
    // cx = 100 + 20 = 120 → tx = 120 - 90 = 30
    expect(rect?.getAttribute('x')).toBe('30')
    expect(container.textContent).toContain('2020')
    expect(container.textContent).toContain('espèces')
    // Pas de cercle de mise en évidence en mode bar
    expect(container.querySelector('circle')).toBeNull()
    // Format fr-FR de 1234 — assertion robuste cross-ICU (NBSP, narrow NBSP, etc.)
    const expectedFormatted = (1234).toLocaleString('fr-FR')
    expect(container.textContent).toContain(expectedFormatted)
  })

  it('retourne null si targetKey absent des bars', () => {
    const Layer = makeMirrorBarLayer({
      matchKey: (b) => b.data.indexValue,
      targetKey: '2099',
      value: 0,
      color: '#000',
      palette,
    })
    const bars = [{ x: 0, y: 0, width: 10, height: 10, data: { indexValue: '2020' } }]
    const { container } = renderSvg(<Layer bars={bars} innerWidth={400} innerHeight={200} />)
    expect(container.querySelector('rect')).toBeNull()
  })

  it('bar empilé : utilise la bar la plus haute (y minimal) comme point d’ancrage vertical', () => {
    const Layer = makeMirrorBarLayer({
      matchKey: (b) => b.data.indexValue,
      targetKey: '2020',
      value: 5,
      color: '#000',
      palette,
    })
    const bars = [
      { x: 100, y: 80, width: 40, height: 30, data: { indexValue: '2020' } }, // empilé bas
      { x: 100, y: 50, width: 40, height: 30, data: { indexValue: '2020' } }, // empilé haut
      { x: 200, y: 60, width: 40, height: 70, data: { indexValue: '2021' } }, // ignoré
    ]
    const { container } = renderSvg(<Layer bars={bars} innerWidth={400} innerHeight={200} />)
    const rect = container.querySelector('rect')
    // top y = 50 → ty = 50 - 70 - 14 = -34 < 4 → flip → ty = 50 + 14 = 64
    expect(rect?.getAttribute('y')).toBe('64')
  })
})
