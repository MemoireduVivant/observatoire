// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Fonctions en test » (story backlog-admin-14a, groupe Fonctions et suivi) — Server
 * Component léger. `beta_features`, venu de « Menu de partage » (AC10).
 */
import { AdminPage } from '@/components/admin/kit'
import { getAppMode } from '@/lib/appMode'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { FonctionsEnTestPanel } from './FonctionsEnTestPanel'

export const dynamic = 'force-dynamic'

export default async function FonctionsEnTestPage() {
  // Mode RÉEL, comme le menu (`AdminSidebar`) : la carte « En construction » ne mène qu'aux mondes publiés.
  const appMode = await getAppMode()
  return (
    <AdminPage
      titre="Fonctions en test"
      href="/admin/fonctions-en-test"
      description="Ce que vos visiteurs voient : les capacités encore en finition que vous choisissez de leur ouvrir, sur toutes les pages, et les fonctions encore en construction."
    >
      {/* Story backlog-admin-10 (AC8) : « Prévisualiser » seulement si le transport du preview est
          ouvert (bac à sable) : valeur SERVEUR. */}
      <FonctionsEnTestPanel previewDisponible={isSandboxAdminEnabled()} appMode={appMode} />
    </AdminPage>
  )
}
