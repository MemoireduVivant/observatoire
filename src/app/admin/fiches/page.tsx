// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Présentation des fiches » (story backlog-admin-14a, groupe Général) — Server
 * Component léger. Les réglages qui gouvernent les fiches des deux mondes : année de début et année
 * en cours. Tout l'écran vit dans `PresentationFichesPanel`.
 */
import { AdminPage } from '@/components/admin/kit'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { PresentationFichesPanel } from './PresentationFichesPanel'

export const dynamic = 'force-dynamic'

export default function PresentationFichesPage() {
  return (
    <AdminPage
      titre="Présentation des fiches"
      href="/admin/fiches"
      description="Ce que vos visiteurs voient : la période affichée à l’ouverture d’une fiche, sur les pages territoire comme sur les fiches espèce et taxon."
    >
      {/* Story backlog-admin-10 (AC8) : « Prévisualiser » seulement si le transport du preview est
          ouvert (bac à sable) : valeur SERVEUR. */}
      <PresentationFichesPanel previewDisponible={isSandboxAdminEnabled()} />
    </AdminPage>
  )
}
