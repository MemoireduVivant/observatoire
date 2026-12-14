// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page 404 brandée — taxon supra introuvable. Story 9-5 (AC5, UX §7.1).
 *
 * Server Component. Miroir de `src/app/espece/[cd_ref]/not-found.tsx`.
 * Affiche un message contextualisé rang+cd_ref : ces valeurs viennent de
 * l'URL (déjà publiques) et non de la base, donc pas de fuite de données.
 */

import LienInterne from '@/components/LienInterne'
import { SearchX } from 'lucide-react'

export default function TaxonNotFound() {
  return (
    <main className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="modern-card max-w-lg w-full p-8 flex flex-col items-center gap-4 text-center">
        <SearchX size={40} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} />
        <h1 className="text-2xl font-bold text-gradient">
          Taxon introuvable
        </h1>
        <p className="text-sm text-gray-600">
          Le rang et le code TaxRef indiqués ne correspondent à aucun taxon
          connu, ou le code ne désigne pas un taxon de ce rang.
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
