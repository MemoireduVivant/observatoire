// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Route segment error fallback (Next.js 15 App Router) — R7 AC2.
 *
 * Capture les erreurs de render des Client Components du segment courant,
 * remplace la page blanche par défaut Next.js par un fallback brandé avec
 * boutons « Réessayer » et « Retour à l'accueil ».
 *
 * Les erreurs serveur (Server Components throw) ne propagent ici que si elles
 * remontent jusqu'au client. Les erreurs au niveau du root layout sont
 * capturées par `app/global-error.tsx` à la place.
 */

import { useEffect } from 'react'
import LienInterne from '@/components/LienInterne'
import { AlertTriangle } from 'lucide-react'

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[app/error]', error)
  }, [error])

  return (
    <main
      role="alert"
      className="min-h-[60vh] flex items-center justify-center p-6"
    >
      <div className="modern-card max-w-lg w-full p-8 flex flex-col items-center gap-4 text-center">
        <AlertTriangle size={40} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} />
        <h2 className="text-xl font-bold text-gradient">
          Une erreur s&apos;est produite
        </h2>
        <p className="text-sm text-gray-600">
          Cette page n&apos;a pas pu s&apos;afficher correctement.
        </p>
        {error.digest && (
          <p className="text-xs text-gray-400 font-mono">
            Référence : {error.digest}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center justify-center min-h-11 w-full sm:w-auto px-4 text-sm font-medium rounded-full text-(--color-on-accent) transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--color-accent)' }}
          >
            Réessayer
          </button>
          <LienInterne
            href="/territoires"
            className="inline-flex items-center justify-center min-h-11 w-full sm:w-auto px-4 text-sm font-medium rounded-full border transition-colors hover:bg-black/5"
            style={{ color: 'var(--color-primary-ink-site)', borderColor: 'var(--color-primary)' }}
          >
            Retour à l&apos;accueil
          </LienInterne>
        </div>
      </div>
    </main>
  )
}
