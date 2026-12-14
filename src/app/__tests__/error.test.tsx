// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import ErrorPage from '../error'

vi.mock('lucide-react', () => ({
  AlertTriangle: ({ size }: { size?: number }) => <span data-testid="alert-triangle" data-size={size} />,
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

describe('app/error.tsx — fallback Client Component', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('rend le titre, le message + bouton Réessayer + lien retour accueil', () => {
    const reset = vi.fn()
    const error = new Error('boom') as Error & { digest?: string }
    render(<ErrorPage error={error} reset={reset} />)

    expect(screen.getByText(/Une erreur s'est produite/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Réessayer/i })).toBeTruthy()
    const link = screen.getByRole('link', { name: /Retour à l'accueil/i })
    expect(link.getAttribute('href')).toBe('/territoires')
  })

  it('appelle reset() au clic sur Réessayer', () => {
    const reset = vi.fn()
    const error = new Error('boom') as Error & { digest?: string }
    render(<ErrorPage error={error} reset={reset} />)

    fireEvent.click(screen.getByRole('button', { name: /Réessayer/i }))
    expect(reset).toHaveBeenCalledTimes(1)
  })

  it('affiche le digest si fourni (référence Next.js)', () => {
    const reset = vi.fn()
    const error = Object.assign(new Error('boom'), { digest: 'NEXT_DIGEST_42' })
    render(<ErrorPage error={error} reset={reset} />)

    expect(screen.getByText(/NEXT_DIGEST_42/)).toBeTruthy()
  })

  /**
   * Story 28-4.5 (AC5) — **les deux contrôles du cul-de-sac se manient au pouce.**
   *
   * Mesuré à 390 px le 2026-09-06 (T0) : 104 × 36 px pour « Réessayer », 155 × 36 px pour le
   * lien de retour — sous les 44 px de WCAG 2.5.5 sur les deux, et sur la SEULE page qui
   * s'affiche quand plus rien d'autre ne s'affiche.
   *
   * ⚠️ **jsdom n'applique aucun CSS** : ce test prouve que la CLASSE est posée, jamais qu'un
   * pixel est peint. La seconde moitié de la preuve est l'E2E des trois 404 (`error.tsx` n'en
   * a pas : le déclencher demanderait de câbler une panne pour la mesurer).
   */
  describe('28-4.5 / AC5 — cibles tactiles des deux contrôles', () => {
    const controles = () => {
      const reset = vi.fn()
      render(<ErrorPage error={new Error('boom')} reset={reset} />)
      return {
        bouton: screen.getByRole('button', { name: /Réessayer/i }),
        lien: screen.getByRole('link', { name: /Retour à l'accueil/i }),
      }
    }

    it('les deux portent `min-h-11`, et plus `h-9`', () => {
      const { bouton, lien } = controles()
      for (const el of [bouton, lien]) {
        expect(el.className).toContain('min-h-11')
        // ⛔ REMPLACÉ, pas ajouté à côté : deux règles de hauteur sur le même nœud, dont
        // l'une est morte, est exactement le genre de ligne qu'on relit à tort dans six mois.
        expect(el.className).not.toMatch(/(?<!min-)\bh-9\b/)
      }
    })

    it('les deux sont pleine largeur sous 640 et redeviennent des pastilles au-dessus', () => {
      const { bouton, lien } = controles()
      // Le `flex-wrap` du conteneur les empile alors proprement : rien d'autre à écrire.
      for (const el of [bouton, lien]) expect(el.className).toContain('w-full sm:w-auto')
    })

    it('les deux conservent leur centrage (le plancher ne doit pas décoller le libellé)', () => {
      const { bouton, lien } = controles()
      for (const el of [bouton, lien]) {
        expect(el.className).toContain('inline-flex items-center justify-center')
      }
    })
  })

  it('logue l\'erreur via console.error pour traçabilité prod', () => {
    const reset = vi.fn()
    const error = new Error('boom')
    render(<ErrorPage error={error} reset={reset} />)
    expect(consoleErrorSpy).toHaveBeenCalledWith('[app/error]', error)
  })
})
