// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { DashboardErrorBoundary, DashboardErrorFallback } from '../ErrorBoundary'

// lucide-react mock — rendu léger
vi.mock('lucide-react', () => ({
  AlertTriangle: ({ size }: { size?: number }) => <span data-testid="alert-triangle" data-size={size} />,
}))

function ThrowingChild({ message }: { message: string }) {
  throw new Error(message)
}

function NormalChild() {
  return <div data-testid="normal-child">contenu nominal</div>
}

describe('DashboardErrorBoundary', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    // React imprime systématiquement l'erreur capturée par le boundary —
    // on mute pour garder les logs de test propres.
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('rend les children quand aucune erreur n\'est levée', () => {
    render(
      <DashboardErrorBoundary statKey="redListBar">
        <NormalChild />
      </DashboardErrorBoundary>
    )

    expect(screen.getByTestId('normal-child')).toBeTruthy()
    expect(screen.queryByText(/n'a pas pu s'afficher/i)).toBeNull()
  })

  it('affiche le fallback avec statKey + bouton Réessayer quand un child throw', () => {
    render(
      <DashboardErrorBoundary statKey="redListBar">
        <ThrowingChild message="boom" />
      </DashboardErrorBoundary>
    )

    expect(screen.getByText(/n'a pas pu s'afficher/i)).toBeTruthy()
    expect(screen.getByText('redListBar')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Réessayer/i })).toBeTruthy()
    expect(consoleErrorSpy).toHaveBeenCalled()
  })

  it('reset l\'état d\'erreur quand on clique sur Réessayer', () => {
    let shouldThrow = true
    function ConditionalThrow() {
      if (shouldThrow) {
        throw new Error('boom')
      }
      return <div data-testid="recovered">recovered</div>
    }

    render(
      <DashboardErrorBoundary statKey="phenoLine">
        <ConditionalThrow />
      </DashboardErrorBoundary>
    )

    expect(screen.getByText(/n'a pas pu s'afficher/i)).toBeTruthy()

    // Le child cessera de throw au prochain render
    shouldThrow = false
    fireEvent.click(screen.getByRole('button', { name: /Réessayer/i }))

    expect(screen.getByTestId('recovered')).toBeTruthy()
    expect(screen.queryByText(/n'a pas pu s'afficher/i)).toBeNull()
  })

  it('story backlog-cleanup-a11y-residuel AC1 — remount complet des children au retry (errorKey bump)', () => {
    let shouldThrow = true
    let mountCount = 0

    function CountingChild() {
      React.useEffect(() => {
        mountCount += 1
      }, [])
      if (shouldThrow) {
        throw new Error('boom')
      }
      return <div data-testid="counted">mounted {mountCount}</div>
    }

    render(
      <DashboardErrorBoundary statKey="counter">
        <CountingChild />
      </DashboardErrorBoundary>
    )

    expect(screen.getByText(/n'a pas pu s'afficher/i)).toBeTruthy()
    // Initial throw : l'effect de mount n'a jamais joué
    expect(mountCount).toBe(0)

    shouldThrow = false
    fireEvent.click(screen.getByRole('button', { name: /Réessayer/i }))

    // Après retry, l'enfant rend normalement et son useEffect a tourné
    // exactement une fois → confirme un mount neuf (et donc un remount via
    // bump de la key portée par le Fragment wrapper).
    expect(screen.getByTestId('counted')).toBeTruthy()
    expect(mountCount).toBe(1)
  })

  it('story backlog-cleanup-a11y-residuel AC1 — prop value invalide persistante : retry rejoue le throw (le retry n\'absorbe pas une erreur permanente)', () => {
    function PersistentlyThrowing() {
      throw new Error('persistant')
    }

    render(
      <DashboardErrorBoundary statKey="persistant">
        <PersistentlyThrowing />
      </DashboardErrorBoundary>
    )

    expect(screen.getByText(/n'a pas pu s'afficher/i)).toBeTruthy()

    // Click retry — l'enfant throw à nouveau, le fallback doit réapparaître
    fireEvent.click(screen.getByRole('button', { name: /Réessayer/i }))

    expect(screen.getByText(/n'a pas pu s'afficher/i)).toBeTruthy()
    expect(screen.getByText('persistant')).toBeTruthy()
    // Le bouton Réessayer reste cliquable (ne disparaît pas)
    expect(screen.getByRole('button', { name: /Réessayer/i })).toBeTruthy()
  })

  it('isole les erreurs : un child crash ne supprime pas un sibling boundary', () => {
    render(
      <div>
        <DashboardErrorBoundary statKey="crashing">
          <ThrowingChild message="boom" />
        </DashboardErrorBoundary>
        <DashboardErrorBoundary statKey="ok">
          <NormalChild />
        </DashboardErrorBoundary>
      </div>
    )

    expect(screen.getByText('crashing')).toBeTruthy()
    expect(screen.getByTestId('normal-child')).toBeTruthy()
  })
})

describe('DashboardErrorFallback', () => {
  it('rend role="alert" + aria-live="polite" + statKey + bouton Réessayer', () => {
    const onRetry = vi.fn()
    render(<DashboardErrorFallback statKey="bumpFamilles" onRetry={onRetry} />)

    const alert = screen.getByRole('alert')
    expect(alert).toBeTruthy()
    expect(alert.getAttribute('aria-live')).toBe('polite')
    expect(screen.getByText('bumpFamilles')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Réessayer/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
