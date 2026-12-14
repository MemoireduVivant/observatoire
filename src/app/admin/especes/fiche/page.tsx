// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Espèces › Fiche espèce et taxon » (story backlog-admin-14a) — Server Component
 * léger. Ce que les fiches espèce et taxon affichent et permettent : actions des graphiques,
 * filtres, comportement sur les gros taxons et statuts affichés, venus de l'onglet Espèces de
 * l'ancien écran Fonctionnalités. Tout l'écran vit dans `FicheEspecePanel`.
 */
import { AdminPage } from '@/components/admin/kit'
import { getInventaireStatuts } from '@/lib/statutsConfigServer'
import { getRegionsLrPresentes } from '@/lib/regionRefInventaire'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { FicheEspecePanel } from './FicheEspecePanel'

export const dynamic = 'force-dynamic'

export default async function FicheEspecePage() {
  // Story `backlog-statuts-s6` (AC5/AC6) — les MEMBRES réels de la base du tenant. ⚠️ La requête
  // agrège `v_bdc_status` sur le catalogue (~700 ms mesurées sur une base réelle) : lue ici et sur « Page
  // Espèces » seulement. Fail-open : inventaire vide ⇒ la section le dit.
  // Story `backlog-admin-30` (AC2) : les régions des Listes rouges régionales, pour nommer chacune
  // dans le masque. En parallèle, jamais en série ; `null` (illisible) garde le libellé d'avant.
  const [inventaireStatuts, regionsLr] = await Promise.all([getInventaireStatuts(), getRegionsLrPresentes()])
  return (
    <AdminPage
      titre="Fiche espèce et taxon"
      href="/admin/especes/fiche"
      description="Ce que vos visiteurs voient : les actions des graphiques d’une fiche, ses filtres, son comportement sur les gros taxons et les statuts qu’elle détaille."
    >
      {/* Story backlog-admin-10 (AC8) : « Prévisualiser » seulement si le transport du preview est
          ouvert (bac à sable) : valeur SERVEUR. */}
      <FicheEspecePanel
        inventaireStatuts={inventaireStatuts}
        regionsLr={regionsLr}
        previewDisponible={isSandboxAdminEnabled()}
      />
    </AdminPage>
  )
}
