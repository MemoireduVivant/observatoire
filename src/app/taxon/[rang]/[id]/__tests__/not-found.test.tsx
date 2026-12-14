// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.5 (AC5) — **la 404 de fiche taxon se manie au pouce.**
 *
 * Ce fichier n'existait pas : la page était rendue par `e2e/a11y/axe-pages.spec.ts` (audit
 * a11y, « rang hors whitelist → 404 brandée sans DB ») mais aucun test ne regardait la
 * géométrie de son unique contrôle. Mesuré à 390 px le 2026-09-06 (T0) : **153 × 36 px**,
 * sous les 44 px de WCAG 2.5.5.
 *
 * ⚠️ **jsdom n'applique aucun CSS** : ce test prouve que la CLASSE est posée, jamais qu'un
 * pixel est peint. La seconde moitié est `e2e/mobile/pages-service-28-4-5.spec.ts`.
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import TaxonNotFound from '../not-found'

vi.mock('lucide-react', () => ({
  SearchX: ({ size }: { size?: number }) => <span data-testid="search-x" data-size={size} />,
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

describe('taxon/[rang]/[id]/not-found.tsx — page 404 brandée', () => {
  const lien = () => {
    render(<TaxonNotFound />)
    return screen.getByRole('link', { name: /Retour à l'accueil/i })
  }

  it('rend le titre et le lien de retour', () => {
    expect(lien().getAttribute('href')).toBe('/territoires')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Taxon introuvable')
  })

  describe('28-4.5 / AC5 — cible tactile du lien de retour', () => {
    it('porte `min-h-11`, et plus `h-9`', () => {
      const el = lien()
      expect(el.className).toContain('min-h-11')
      // ⛔ REMPLACÉ, pas ajouté à côté : deux règles de hauteur dont l'une est morte.
      expect(el.className).not.toMatch(/(?<!min-)\bh-9\b/)
    })

    it('est pleine largeur sous 640 et redevient une pastille au-dessus', () => {
      expect(lien().className).toContain('w-full sm:w-auto')
    })

    it('conserve son centrage', () => {
      expect(lien().className).toContain('inline-flex items-center justify-center')
    })
  })
})
