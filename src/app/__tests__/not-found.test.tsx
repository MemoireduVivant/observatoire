// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import NotFound from '../not-found'

vi.mock('lucide-react', () => ({
  MapPinOff: ({ size }: { size?: number }) => <span data-testid="map-pin-off" data-size={size} />,
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

describe('app/not-found.tsx — page 404 personnalisée', () => {
  it('rend le titre, le message + lien retour accueil', () => {
    render(<NotFound />)

    expect(screen.getByText(/Page introuvable/i)).toBeTruthy()
    expect(screen.getByText(/n'existe pas ou a été déplacée/i)).toBeTruthy()

    const link = screen.getByRole('link', { name: /Retour à l'accueil/i })
    expect(link.getAttribute('href')).toBe('/territoires')
  })

  /**
   * Story 28-4.5 (AC5) — mesuré à 390 px le 2026-09-06 (T0) : 153 × 36 px, sur le seul écran
   * qu'un lien périmé produise. ⚠️ jsdom n'applique aucun CSS : la classe posée, pas le pixel
   * peint. La seconde moitié est `e2e/mobile/pages-service-28-4-5.spec.ts`.
   */
  describe('28-4.5 / AC5 — cible tactile du lien de retour', () => {
    const lien = () => {
      render(<NotFound />)
      return screen.getByRole('link', { name: /Retour à l'accueil/i })
    }

    it('porte `min-h-11`, et plus `h-9`', () => {
      const el = lien()
      expect(el.className).toContain('min-h-11')
      expect(el.className).not.toMatch(/(?<!min-)\bh-9\b/)
    })

    it('est pleine largeur sous 640 et redevient une pastille au-dessus', () => {
      expect(lien().className).toContain('w-full sm:w-auto')
    })

    it('conserve son centrage', () => {
      expect(lien().className).toContain('inline-flex items-center justify-center')
    })
  })

  it('expose un H1 sémantique pour l\'accessibilité', () => {
    render(<NotFound />)
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.textContent).toContain('Page introuvable')
  })
})
