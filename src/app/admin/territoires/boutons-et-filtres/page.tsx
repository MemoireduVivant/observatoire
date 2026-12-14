// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Territoires › Boutons et filtres » (story backlog-admin-14a) — Server Component
 * léger. Les actions des pages territoire et leur barre de filtres, venues de l'onglet
 * Territoires de l'ancien écran Fonctionnalités (dissous, AC6).
 *
 * Story `backlog-embed-sites-autorises` (AC12) : la page lit aussi, côté serveur, les sites
 * autorisés à afficher les graphiques (`embed_config`, server-only, absente de
 * `GET /api/admin/config`), leur jeton de version, leur date, et l'état de la barrière d'accès.
 */
import { AdminPage } from '@/components/admin/kit'
import { getAdminConfigReperes } from '@/lib/adminConfig'
import { getEmbedConfigStored } from '@/lib/embed/embedConfig'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { barriereActive } from '@/lib/siteAccessCore'
import { lireEtatSiteAccess } from '@/lib/siteAccessEtat'
import { BoutonsEtFiltresPanel } from './BoutonsEtFiltresPanel'

export const dynamic = 'force-dynamic'

export default async function BoutonsEtFiltresPage() {
  const [embedConfig, reperes, etatBarriere] = await Promise.all([
    getEmbedConfigStored(),
    getAdminConfigReperes(['embed_config']),
    lireEtatSiteAccess(),
  ])
  const repere = reperes?.embed_config

  return (
    <AdminPage
      titre="Boutons et filtres"
      href="/admin/territoires/boutons-et-filtres"
      description="Ce que vos visiteurs voient : les boutons des pages territoire et des graphiques, et les filtres proposés dans la barre de filtres."
    >
      {/* Story backlog-admin-10 (AC8) : « Prévisualiser » seulement si le transport du preview est
          ouvert (bac à sable) : valeur SERVEUR. */}
      <BoutonsEtFiltresPanel
        previewDisponible={isSandboxAdminEnabled()}
        embedConfig={embedConfig}
        // `undefined` quand la base n'a pas répondu : rien à contrôler au lot.
        embedConfigVersion={reperes ? (repere?.version ?? null) : undefined}
        embedConfigModifieLe={repere?.modifieA ? formaterModifieLe(repere.modifieA) : null}
        barriereActive={barriereActive(etatBarriere)}
      />
    </AdminPage>
  )
}
