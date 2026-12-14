// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React, { useContext } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

// ResizeObserver requis par usePanZoom (mesure du viewport).
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

import PanZoomViewport, { PanZoomScaleContext, PanZoomZoomContext } from '../PanZoomViewport'

function ScaleProbe() {
  const scale = useContext(PanZoomScaleContext)
  return <div data-testid="scale-probe">{scale}</div>
}

function ZoomProbe() {
  const z = useContext(PanZoomZoomContext)
  return <div data-testid="zoom-probe">{z === null ? 'null' : z}</div>
}

/**
 * Story 26-8 — jsdom ne fait aucun layout : `clientWidth`/`clientHeight` valent 0 partout, donc
 * l'effet de fit ne s'exécute JAMAIS spontanément (constat hérité de 26-0). Ce helper stubbe la
 * mesure le temps d'un rendu — c'est le SEUL moyen d'exercer la branche « viewport mesuré » du
 * ratio. Il ne remplace pas la revue navigateur (AC-8i), qui reste la seule preuve du barème.
 */
function withMesure(w: number, h: number, fn: () => void) {
  const protoW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  const protoH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => w })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => h })
  try {
    fn()
  } finally {
    if (protoW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', protoW)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
    if (protoH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', protoH)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
  }
}

describe('PanZoomViewport', () => {
  it('monte, rend ses enfants et applique un transform translate/scale', () => {
    const { container } = render(
      <PanZoomViewport contentWidth={800} contentHeight={2000} ariaLabel="viewport-arbre">
        <div data-testid="child">contenu</div>
      </PanZoomViewport>
    )
    // Les enfants sont rendus
    expect(screen.getByTestId('child')).toBeInTheDocument()
    // Le conteneur interne porte un transform translate(...) scale(...) (GPU)
    const transformed = container.querySelector('[style*="transform"]') as HTMLElement
    expect(transformed).not.toBeNull()
    expect(transformed.style.transform).toMatch(/translate\(.*\) scale\(/)
    // La taille naturelle est appliquée (pas de NaN)
    expect(transformed.style.width).toBe('800px')
    expect(transformed.style.height).toBe('2000px')
  })

  it('expose un scale (quantifié) via PanZoomScaleContext aux consommateurs', () => {
    render(
      <PanZoomViewport contentWidth={800} contentHeight={2000}>
        <ScaleProbe />
      </PanZoomViewport>
    )
    const probe = screen.getByTestId('scale-probe')
    // Une valeur numérique finie est fournie (jamais NaN), >= 0.
    const value = Number(probe.textContent)
    expect(Number.isFinite(value)).toBe(true)
    expect(value).toBeGreaterThanOrEqual(0)
  })

  it('porte l’aria-label de navigation sur le conteneur du viewport', () => {
    render(
      <PanZoomViewport contentWidth={800} contentHeight={2000} ariaLabel="viewport-arbre">
        <div>contenu</div>
      </PanZoomViewport>
    )
    expect(screen.getByLabelText('viewport-arbre')).toBeInTheDocument()
  })
})

// ─── Story 26-8 (AC-8g) — zoom RELATIF au fit, second contexte ───────────────

describe('PanZoomViewport — zoom relatif au fit (PanZoomZoomContext)', () => {
  it('viewport NON mesuré ⇒ ratio `null` (aucune décision de LOD sur une absence de mesure)', () => {
    // ⚠️ C'est le régime NOMINAL en test (jsdom ne mesure rien) — et c'est ce qui garde verts, sans
    // qu'une ligne bouge, les tests de fit qui montent les charts hors viewport (D6/AC-8f).
    render(
      <PanZoomViewport contentWidth={800} contentHeight={2000}>
        <ZoomProbe />
      </PanZoomViewport>
    )
    expect(screen.getByTestId('zoom-probe').textContent).toBe('null')
  })

  it('au fit (scale === fitScale) ⇒ ratio `1`, quelle que soit la valeur ABSOLUE du fit', () => {
    // Deux contenus aux fits très différents (0,94 vs ~0,15) doivent publier le MÊME `z = 1` : c'est
    // toute la raison d'être du second contexte (D2). Si un jour ce test rendait deux valeurs
    // différentes, c'est que le ratio a été remplacé par un scale absolu.
    for (const [cw, ch] of [
      [1000, 600],
      [8000, 12000],
    ]) {
      withMesure(1000, 600, () => {
        render(
          <PanZoomViewport contentWidth={cw} contentHeight={ch}>
            <ZoomProbe />
          </PanZoomViewport>
        )
      })
      const probes = screen.getAllByTestId('zoom-probe')
      expect(Number(probes[probes.length - 1].textContent)).toBe(1)
    }
  })

  it('le scale ABSOLU publié reste celui d’avant — les deux contextes ne se confondent pas', () => {
    // `PanZoomScaleContext` doit continuer de publier le scale du viewport (contre-scale de police et
    // seuils de l'Arbre) : au fit d'un contenu 8000×12000 dans 1000×600, il vaut ~0,047 → borné à
    // `minScale` 0,15, très loin du `z = 1` publié à côté.
    withMesure(1000, 600, () => {
      render(
        <PanZoomViewport contentWidth={8000} contentHeight={12000}>
          <ScaleProbe />
          <ZoomProbe />
        </PanZoomViewport>
      )
    })
    expect(Number(screen.getByTestId('scale-probe').textContent)).toBeCloseTo(0.15, 5)
    expect(Number(screen.getByTestId('zoom-probe').textContent)).toBe(1)
  })
})
