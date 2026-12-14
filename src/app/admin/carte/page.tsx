// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Cartes » (groupe Général) — Server Component léger. Ce qui vaut pour TOUTES les
 * cartes de l'observatoire : fonds de plan, panneau « Couches », contraintes de navigation. L'écran
 * vit dans `CartesPageClient` (story backlog-admin-13c : le kit et la barre d'enregistrement).
 */
import { AdminPage } from '@/components/admin/kit'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { CartesPageClient } from './CartesPageClient'

export const dynamic = 'force-dynamic'

export default function CartePage() {
  return (
    <AdminPage
      titre="Cartes"
      href="/admin/carte"
      description="Ce que vos visiteurs voient : les fonds de plan de toutes les cartes, le panneau « Couches » de la carte d’accueil et les limites de navigation."
    >
      {/* Story backlog-admin-10 (AC8) : « Prévisualiser » seulement si le transport du preview est
          ouvert (bac à sable) : valeur SERVEUR. */}
      <CartesPageClient previewDisponible={isSandboxAdminEnabled()} />
    </AdminPage>
  )
}
