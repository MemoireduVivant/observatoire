// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Root error fallback (Next.js 15 App Router) — R7 AC3.
 *
 * Capture les erreurs survenues *avant* que `app/layout.tsx` ne se charge,
 * ou les erreurs throw dans le layout root lui-même. Doit fournir son propre
 * `<html>` + `<body>` car le layout racine n'est pas garanti (contrainte
 * App Router).
 *
 * À ce stade `globals.css` peut ne pas être appliqué — on utilise du style
 * inline pour rester lisible quel que soit l'état du chargement.
 */

import { useEffect } from 'react'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[app/global-error]', error)
  }, [error])

  return (
    <html lang="fr">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
          background: '#f3f4f6',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          color: '#374151',
        }}
      >
        <div
          role="alert"
          style={{
            maxWidth: '32rem',
            width: '100%',
            background: '#ffffff',
            borderRadius: '0.75rem',
            padding: '2rem',
            boxShadow: '0 10px 25px rgba(0, 0, 0, 0.1)',
            textAlign: 'center',
          }}
        >
          <h1 style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: 0, marginBottom: '0.5rem', color: '#2d5016' }}>
            Erreur critique
          </h1>
          <p style={{ fontSize: '0.875rem', color: '#6b7280', marginTop: 0 }}>
            L&apos;application n&apos;a pas pu démarrer correctement.
          </p>
          {error.digest && (
            <p style={{ fontSize: '0.75rem', color: '#9ca3af', fontFamily: 'monospace' }}>
              Référence : {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: '1rem',
              padding: '0.5rem 1rem',
              // Story 28-4.5 (AC6) — 104 × 37 px mesurés à 390 px : le seul contrôle de la
              // seule page qui s'affiche quand plus rien d'autre ne s'affiche.
              // ⛔ EN INLINE, jamais une classe Tailwind : `globals.css` peut ne pas être
              // appliqué à ce stade (l'erreur précède le chargement du layout racine), c'est
              // la raison d'être des styles inline de ce fichier. Une classe serait un
              // correctif inapplicable exactement quand la page sert.
              minHeight: '44px',
              fontSize: '0.875rem',
              fontWeight: 500,
              color: '#ffffff',
              background: '#a76528',
              border: 'none',
              borderRadius: '9999px',
              cursor: 'pointer',
            }}
          >
            Réessayer
          </button>
        </div>
      </body>
    </html>
  )
}
