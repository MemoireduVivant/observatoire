// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page 404 personnalisée (Next.js 15 App Router) — R7 AC4.
 *
 * Remplace le fallback générique Next.js par une page brandée avec lien retour
 * vers l'accueil. Server Component léger : pas de logique client, lit le
 * branding via `globals.css` (palette `--color-primary` / `--color-accent`).
 */

import LienInterne from '@/components/LienInterne'
import { MapPinOff } from 'lucide-react'

export default function NotFound() {
  return (
    <main className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="modern-card max-w-lg w-full p-8 flex flex-col items-center gap-4 text-center">
        <MapPinOff size={40} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} />
        <h1 className="text-2xl font-bold text-gradient">
          Page introuvable
        </h1>
        <p className="text-sm text-gray-600">
          Cette adresse n&apos;existe pas ou a été déplacée. Vérifiez l&apos;URL ou retournez à l&apos;accueil pour reprendre votre exploration.
        </p>
        <LienInterne
          href="/territoires"
          className="inline-flex items-center justify-center min-h-11 w-full sm:w-auto px-4 mt-2 text-sm font-medium rounded-full text-(--color-on-accent) transition-opacity hover:opacity-90"
          style={{ backgroundColor: 'var(--color-accent)' }}
        >
          Retour à l&apos;accueil
        </LienInterne>
      </div>
    </main>
  )
}
