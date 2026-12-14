// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page identité admin — Server Component léger (story 12-4, AC4/INV-B).
 *
 * Lit `getAppMode()` côté serveur (SSR-hint) pour que le composant client
 * puisse griser le bloc Espèces si le monde est désactivé (INV-B) — pattern
 * identique à `admin/page.tsx` et `admin/statistiques/page.tsx`.
 *
 * Story backlog-admin-13a (page pilote) : la page est une `AdminPage` (h1 à l'icône du menu,
 * phrase-contrat, `max-w-5xl`), et « Prévisualiser » n'existe qu'en bac à sable (valeur SERVEUR).
 */
import { getAppMode } from '@/lib/appMode'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { AdminPage } from '@/components/admin/kit'
import IdentitePageClient from './IdentitePageClient'

export const dynamic = 'force-dynamic'

export default async function IdentitePage() {
  const appMode = await getAppMode()
  return (
    <AdminPage
      titre="Identité visuelle"
      href="/admin/identite"
      description="Ce que vos visiteurs voient : le logo, l’icône de l’onglet du navigateur, l’image des liens partagés, et le titre du site dans les moteurs de recherche."
    >
      <IdentitePageClient appMode={appMode} previewDisponible={isSandboxAdminEnabled()} />
    </AdminPage>
  )
}
