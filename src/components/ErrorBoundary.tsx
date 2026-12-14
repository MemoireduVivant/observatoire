// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * DashboardErrorBoundary — filet de sécurité UX critique R7 AC1.
 *
 * React class component qui capture les erreurs synchrones de render dans le
 * sous-arbre `children` et bascule vers `<DashboardErrorFallback>` au lieu de
 * laisser Next.js retomber sur une page blanche (prod) ou stacktrace (dev).
 *
 * Périmètre : un dashboard Nivo qui throw (data undefined inattendu, schéma
 * API qui dérive, etc.) doit être isolé dans la grille — les autres dashboards
 * continuent de rendre normalement et la page reste utilisable.
 *
 * Limites connues : `componentDidCatch` ne capture pas les erreurs asynchrones
 * (Promise rejected, callbacks setTimeout, event handlers). Les erreurs réseau
 * de `useTerritoireData` restent gérées par les catch existants côté hook.
 */

import React from 'react'
import { AlertTriangle } from 'lucide-react'

interface DashboardErrorBoundaryProps {
  /** Clé du graphique (stat.key) — utilisée pour le log et l'affichage du fallback. */
  statKey: string
  children: React.ReactNode
}

interface DashboardErrorBoundaryState {
  hasError: boolean
  error?: Error
  /**
   * Compteur de retry incrémenté à chaque clic sur "Réessayer". Utilisé comme
   * `key` sur le wrapper children pour forcer un **remount complet** du sous-arbre
   * (cf. story backlog-cleanup-a11y-residuel AC1). Un simple `setState({hasError:false})`
   * réutilisait la même instance et déclenchait un re-throw immédiat si l'erreur venait
   * d'une prop value invalide (ex. `data={undefined}`).
   */
  errorKey: number
}

export class DashboardErrorBoundary extends React.Component<
  DashboardErrorBoundaryProps,
  DashboardErrorBoundaryState
> {
  state: DashboardErrorBoundaryState = { hasError: false, errorKey: 0 }

  static getDerivedStateFromError(error: Error): Partial<DashboardErrorBoundaryState> {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error(`[DashboardErrorBoundary] ${this.props.statKey}:`, error, errorInfo)
  }

  handleRetry = (): void => {
    this.setState((prev) => ({
      hasError: false,
      error: undefined,
      errorKey: prev.errorKey + 1,
    }))
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <DashboardErrorFallback
          statKey={this.props.statKey}
          onRetry={this.handleRetry}
        />
      )
    }
    return (
      <React.Fragment key={this.state.errorKey}>
        {this.props.children}
      </React.Fragment>
    )
  }
}

interface DashboardErrorFallbackProps {
  statKey: string
  onRetry: () => void
}

export function DashboardErrorFallback({ statKey, onRetry }: DashboardErrorFallbackProps) {
  return (
    <div
      role="alert"
      aria-live="polite"
      className="h-full w-full flex flex-col items-center justify-center gap-3 p-6 text-center text-gray-600"
    >
      <AlertTriangle size={32} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} />
      <p className="text-sm font-medium text-gray-700">
        Ce graphique n&apos;a pas pu s&apos;afficher
      </p>
      <p className="text-xs text-gray-500">
        Identifiant : <span className="font-mono">{statKey}</span>
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center justify-center h-8 px-3 text-xs font-medium rounded-full text-(--color-on-accent) transition-opacity hover:opacity-90"
        style={{ backgroundColor: 'var(--color-accent)' }}
      >
        Réessayer
      </button>
    </div>
  )
}
