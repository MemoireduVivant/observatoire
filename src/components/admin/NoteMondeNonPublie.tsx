// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// preview-lien-exempt: lien de NAVIGATION ADMIN vers `/admin/perimetre` — l'écran admin lit la
// configuration RÉELLE, jamais un preview (BAS-0, décision 5 ; `avecPreview` refuse `/admin*`).
import Link from 'next/link'
import { mondePublie, type MondeNavAdmin } from './adminNav'
import type { AppMode } from '@/lib/appModeCore'

const NOM_MONDE: Record<MondeNavAdmin, string> = {
  territoire: 'Territoires',
  espece: 'Espèces',
}

/**
 * Note de tête d'une page d'un monde que l'instance ne publie pas (story backlog-admin-14a, AC4).
 *
 * Le menu n'y mène plus (le groupe disparaît), mais l'URL répond toujours 200 : un favori, un lien
 * de documentation ou la redirection d'une ancienne URL y conduisent. La page reste éditable, et
 * c'est vrai : les réglages d'un monde masqué sont conservés en base et reprennent effet à sa
 * republication (`app_mode` n'écrit que lui-même, INV-A).
 *
 * Rendue par le layout du groupe (`src/app/admin/territoires/layout.tsx`, `…/especes/layout.tsx`),
 * jamais recopiée page par page. Ne rend rien quand le monde est publié.
 */
export function NoteMondeNonPublie({
  monde,
  appMode,
  verrouille = false,
}: {
  monde: MondeNavAdmin
  appMode: AppMode
  /** `APP_MODE` posé dans l'environnement : l'admin ne peut pas republier, la note ne promet pas ce geste. */
  verrouille?: boolean
}) {
  if (mondePublie(monde, appMode)) return null
  if (verrouille) {
    return (
      <p role="note" className="max-w-5xl mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800">
        Le monde {NOM_MONDE[monde]} n’est pas publié : le mode de l’observatoire est fixé par la
        configuration du serveur. Ces réglages sont conservés.
      </p>
    )
  }
  return (
    <p role="note" className="max-w-5xl mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800">
      Le monde {NOM_MONDE[monde]} n’est pas publié sur votre observatoire : ces réglages sont
      conservés et reprendront effet si vous le republiez.{' '}
      <Link href="/admin/perimetre" className="font-medium underline">
        Périmètre et accueil
      </Link>
    </p>
  )
}
