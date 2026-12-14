// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Espèces › Page Espèces » (story backlog-admin-14a) — Server Component léger.
 *
 * Ce que la page `/especes` affiche et propose : sa composition, ses filtres de l'arbre du vivant
 * et la pastille de statut de ses cards (`PageEspecesPanel`, venu de l'onglet Espèces de
 * Fonctionnalités), puis les représentations de l'arbre (`ArbreVivantComposer`, venu de l'ancienne
 * page « Arbre du vivant », `representations_config` « Arbre filtré » compris).
 *
 * Story backlog-admin-13c : le panneau rend le composeur avec SON brouillon. Une page, une barre
 * d'enregistrement, un lot : `representations_config` y part sérialisé par `toStatePayload`.
 */
import { AdminPage } from '@/components/admin/kit'
import { getInventaireStatuts } from '@/lib/statutsConfigServer'
import { getRaccourciEeeDisponible } from '@/lib/raccourcisServer'
import { getRegionsLrNonActivees, getRegionsLrPresentes } from '@/lib/regionRefInventaire'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { PageEspecesPanel } from './PageEspecesPanel'

export const dynamic = 'force-dynamic'

export default async function PageEspecesPage() {
  // Story `backlog-statuts-s6` (AC5/AC6) — les MEMBRES réels de la base du tenant (Listes rouges
  // que la pastille peut privilégier), lus ici parce qu'un Client Component ne peut pas les
  // découvrir. Fail-open : inventaire vide ⇒ la section le dit, elle n'invente pas de liste.
  // Story `backlog-filtres-especes-12` (AC3) : sans espèce exotique envahissante dans la base, le
  // raccourci n'est pas proposé ; `null` = non déterminable.
  // Story `backlog-lr-regionale-noms-de-lieux` (lot B, AC9) : les Listes rouges régionales de la
  // base, que la carte « Listes rouges » propose et nomme dans son menu (story `backlog-admin-30`).
  // `null` : illisible, la carte le dit.
  // Story `backlog-lr-region-ref-liste-complete` : les LRR de TaxRef que la base n'a pas activées,
  // montrées grisées. `null` : illisibles, la carte retombe sur les seules activées.
  const [inventaireStatuts, raccourciEeeDisponible, regionsLr, regionsNonActivees] = await Promise.all([
    getInventaireStatuts(),
    getRaccourciEeeDisponible(),
    getRegionsLrPresentes(),
    getRegionsLrNonActivees(),
  ])

  return (
    <AdminPage
      titre="Page Espèces"
      href="/admin/especes"
      description="Ce que vos visiteurs voient : ce que la page Espèces affiche autour de l’arbre du vivant, les filtres qu’elle propose et les vues de l’arbre qu’ils peuvent choisir."
    >
      {/* Story backlog-admin-10 (AC8) : « Prévisualiser » seulement si le transport du preview est
          ouvert (bac à sable) : valeur SERVEUR. */}
      <PageEspecesPanel
        inventaireStatuts={inventaireStatuts}
        raccourciEeeDisponible={raccourciEeeDisponible}
        regionsLr={regionsLr}
        regionsNonActivees={regionsNonActivees}
        previewDisponible={isSandboxAdminEnabled()}
      />
    </AdminPage>
  )
}
