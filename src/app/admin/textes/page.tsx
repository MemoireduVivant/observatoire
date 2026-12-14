// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Textes et messages » (ex-« Éditorial », story 12-5 ; renommée et déplacée de
 * `/admin/editorial` par la story backlog-admin-14a, S3-D5) — Server Component léger.
 *
 * Lit `getAppMode()` (configuration RÉELLE, jamais un preview) : quand le monde Espèces n'est pas
 * publié (`app_mode='territoire'`), le bloc « Pop'up /especes » n'est pas rendu (AC3 de 14a ;
 * INV-B, « grisé, pas caché », est RETIRÉ pour cette page). Sa configuration reste intacte (INV-A).
 *
 * Tout le formulaire (2 blocs par surface + case « même contenu » + textes footer/legal) vit dans
 * `EditorialPageClient` ('use client').
 * ⚠️ La Zone dangereuse a été déplacée vers l'onglet Sécurité (`/admin/securite`, composant
 * `DangerZone`) par la story 12-6 — elle ne vit plus ici.
 */
import { getAppMode } from '@/lib/appMode'
import { AdminPage } from '@/components/admin/kit'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import EditorialPageClient from './EditorialPageClient'

export const dynamic = 'force-dynamic'

export default async function TextesPage() {
  const appMode = await getAppMode()
  return (
    <AdminPage
      titre="Textes et messages"
      href="/admin/textes"
      description="Ce que vos visiteurs voient : la fenêtre d’accueil de chaque monde, le pied de page et les mentions légales."
    >
      {/* Story backlog-admin-10 (AC8) : « Prévisualiser » seulement si le transport du preview est
          ouvert (bac à sable) : valeur SERVEUR. */}
      <EditorialPageClient mondeEspecesPublie={appMode !== 'territoire'} previewDisponible={isSandboxAdminEnabled()} />
    </AdminPage>
  )
}
