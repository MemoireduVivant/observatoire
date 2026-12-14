// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.5 (AC6) — **le seul contrôle de la page d'erreur critique atteint 44 px.**
 *
 * Ce fichier n'existait pas : `global-error.tsx` n'avait AUCUN test, et son bouton
 * « Réessayer » portait le même sous-dimensionnement que les quatre autres culs-de-sac —
 * mais en styles **inline**, donc invisible à tout grep de classe Tailwind. Mesuré à 390 px
 * le 2026-09-06 (T0) : **104 × 37 px**.
 *
 * ⛔ **Pas de classe Tailwind sur ce bouton, et ce n'est pas une inconséquence.** L'en-tête du
 * fichier documente que `globals.css` **peut ne pas être appliqué** à ce stade (l'erreur
 * survient avant le chargement du layout racine) : c'est la raison d'être de ses styles
 * inline. Une classe y serait un correctif qui ne s'applique pas exactement quand la page
 * sert, c'est-à-dire le pire des deux mondes.
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import GlobalError from '../global-error'

describe('app/global-error.tsx — page d’erreur critique', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  const bouton = () => {
    render(<GlobalError error={new Error('boom')} reset={vi.fn()} />)
    return screen.getByRole('button', { name: /Réessayer/i })
  }

  it('rend le titre et le bouton de reprise', () => {
    expect(bouton()).toBeTruthy()
    expect(screen.getByText(/Erreur critique/i)).toBeTruthy()
  })

  it('28-4.5 / AC6 — le bouton porte `minHeight: 44px` EN INLINE', () => {
    expect(bouton().style.minHeight).toBe('44px')
  })

  it('⛔ le remède reste inline : aucune classe Tailwind n’est posée sur ce bouton', () => {
    // Une classe ici serait un correctif inapplicable au moment précis où la page sert.
    expect(bouton().className).toBe('')
  })

  it('logue l’erreur via console.error pour traçabilité prod', () => {
    render(<GlobalError error={new Error('boom')} reset={vi.fn()} />)
    expect(consoleErrorSpy).toHaveBeenCalled()
  })
})
