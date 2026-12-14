// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Espèces › Graphiques » (ex-« Statistiques », onglet Espèces ; story
 * backlog-admin-14a, S3-D5) — Server Component léger.
 *
 * `visu_config` (writer UNIQUE, INV-F), `kpi_placement` (surface fiche) et les explications.
 * Le panneau est partagé avec « Territoires › Graphiques » (`src/app/admin/_graphiques`),
 * paramétré par la surface.
 *
 * Story backlog-admin-13b : la page s'enregistre par la barre ; « Prévisualiser » n'existe qu'en
 * bac à sable (valeur SERVEUR).
 */
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { AdminPage } from '@/components/admin/kit'
import { StatistiquesPanel } from '../../_graphiques/StatistiquesPanel'

export const dynamic = 'force-dynamic'

export default function GraphiquesEspecesPage() {
  return (
    <AdminPage
      titre="Graphiques"
      href="/admin/especes/graphiques"
      description="Ce que vos visiteurs voient : les graphiques des fiches espèce et taxon, leur ordre, ceux qui s’ouvrent d’office, et leurs explications."
    >
      <StatistiquesPanel context="fiche" previewDisponible={isSandboxAdminEnabled()} />
    </AdminPage>
  )
}
