// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page 404 brandée — fiche espèce introuvable. Story 8-1 (UX §6.1, archi §3.6).
 *
 * Server Component. Pattern miroir de [src/app/not-found.tsx](../../not-found.tsx)
 * mais avec icône et libellé adaptés au contexte espèce. Aucun cd_ref n'est
 * affiché en clair pour éviter de divulguer la valeur recherchée (limit info
 * leak en cas d'attaque énumération).
 */

import LienInterne from '@/components/LienInterne'
import { SearchX } from 'lucide-react'

export default function EspeceNotFound() {
  return (
    <main className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="modern-card max-w-lg w-full p-8 flex flex-col items-center gap-4 text-center">
        <SearchX size={40} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} />
        <h1 className="text-2xl font-bold text-gradient">
          Espèce introuvable
        </h1>
        <p className="text-sm text-gray-600">
          Cette espèce n&apos;est pas répertoriée dans l&apos;observatoire ou
          l&apos;identifiant utilisé n&apos;est pas valide. Vous pouvez retourner
          aux territoires pour reprendre votre exploration.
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
