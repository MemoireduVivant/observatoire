// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Couleurs » (groupe Apparence), Server Component léger.
 *
 * Story backlog-admin-13a : la page est une `AdminPage` (h1 à l'icône du menu, phrase-contrat,
 * `max-w-5xl`), et « Prévisualiser » n'existe qu'en bac à sable (valeur SERVEUR).
 */
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { AdminPage } from '@/components/admin/kit'
import CouleursPageClient from './CouleursPageClient'

export const dynamic = 'force-dynamic'

export default function CouleursPage() {
  return (
    <AdminPage
      titre="Couleurs"
      href="/admin/couleurs"
      description="Ce que vos visiteurs voient : les couleurs de l’interface et des graphiques, le fond des pages, et les contours des territoires sur la carte."
    >
      <CouleursPageClient previewDisponible={isSandboxAdminEnabled()} />
    </AdminPage>
  )
}
