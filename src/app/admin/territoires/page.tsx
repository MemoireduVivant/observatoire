// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Territoires › Types de territoire » — Server Component léger. Les types proposés
 * dans le sélecteur et leur ordre ; l'écran vit dans `TypesTerritoirePanel` (story
 * backlog-admin-13c : le brouillon et la barre d'enregistrement).
 *
 * Story `backlog-territoires-5-registre-admin-chevron` (D5-1, AC4) : la liste des types vient de
 * la base (les 7 historiques et les types du registre publié, avec leur état), résolue ici, côté
 * serveur, et passée au panneau ; aucun composant client ne lit le registre.
 */
import { AdminPage } from '@/components/admin/kit'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { getAdminConfigCached } from '@/lib/adminConfig'
import { getTypesTerritoire } from '@/lib/territoireConfigServeur'
import { TypesTerritoirePanel } from './TypesTerritoirePanel'

export const dynamic = 'force-dynamic'

export default async function TerritoiresPage() {
  const config = await getAdminConfigCached() // preview-cablage-exempt: l'ecran admin lit la config REELLE de la base, jamais un preview (BAS-0, decision 5)
  const types = await getTypesTerritoire(config.territories_config)
  return (
    <AdminPage
      titre="Types de territoire"
      description="Ce que vos visiteurs voient : les types de territoire proposés dans le sélecteur, et leur ordre."
      href="/admin/territoires"
    >
      {/* Story backlog-admin-10 (AC8) : « Prévisualiser » seulement si le transport du preview est
          ouvert (bac à sable) : valeur SERVEUR. */}
      <TypesTerritoirePanel previewDisponible={isSandboxAdminEnabled()} types={types} />
    </AdminPage>
  )
}
