// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Partage » (groupe Général) — Server Component léger.
 *
 * Page COMMUNE qui varie selon le monde : elle garde ses sous-onglets « Territoires / Espèces »
 * (`AdminMondeTabs`, 12-1) routés par `?monde=` ; le panneau rendu dépend de l'onglet
 * **effectivement actif** (`resolveActiveMonde`). Story backlog-admin-14a : l'onglet d'un monde
 * non publié disparaît (AC3), et `beta_features` est parti sur « Fonctions en test » (AC10).
 *
 * Les deux mondes rendent le MÊME writer, paramétré par `surface` (story 14-5) : ils écrivent
 * la même clé `admin_config['share_config'] = {territoire, fiche}`, chacun ne mutant que son
 * panneau. Le placeholder « disponible avec l'Epic 14 » (12-6, AC4) a vécu.
 */
import { getAppMode } from '@/lib/appMode'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { AdminPage } from '@/components/admin/kit'
import {
  AdminMondeTabs,
  parseMondeParam,
  resolveActiveMonde,
} from '@/components/admin/AdminMondeTabs'
import PartagePageClient from './PartagePageClient'

export const dynamic = 'force-dynamic'

export default async function PartagePage({
  searchParams,
}: {
  searchParams: Promise<{ monde?: string | string[] }>
}) {
  const sp = await searchParams
  const appMode = await getAppMode()
  const requested = parseMondeParam(sp.monde)
  const active = resolveActiveMonde(requested, appMode)

  return (
    <AdminPage
      titre="Partage"
      href="/admin/partage"
      description="Ce que vos visiteurs voient : les onglets et les options du menu de partage et d’export, page par page."
    >
      <AdminMondeTabs appMode={appMode} activeMonde={requested} />

      {/* `monde` (vocabulaire des sous-onglets admin) → `surface` (vocabulaire de share_config).
          Les deux mondes rendent le même writer : la surface n'est qu'un paramètre. */}
      {/* Story backlog-admin-10 (AC8) : « Prévisualiser » n'existe que si le transport du preview
          est ouvert, c'est-à-dire en bac à sable (Q10-1, réponse (a)) : valeur SERVEUR. */}
      <PartagePageClient
        surface={active === 'especes' ? 'fiche' : 'territoire'}
        previewDisponible={isSandboxAdminEnabled()}
      />
    </AdminPage>
  )
}
