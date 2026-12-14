// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { getAppMode, appModeVerrouilleParEnv } from '@/lib/appMode'
import { NoteMondeNonPublie } from '@/components/admin/NoteMondeNonPublie'

/**
 * Layout du groupe Territoires (story backlog-admin-14a, AC4) : toutes ses pages portent en tête la
 * note « monde non publié » quand l'instance ne publie pas ce monde. Le mode est la configuration
 * RÉELLE (`getAppMode()` sans aperçu), jamais un preview (BAS-0, décision 5).
 */
export default async function LayoutGroupeTerritoires({ children }: { children: React.ReactNode }) {
  const appMode = await getAppMode()
  return (
    <>
      <NoteMondeNonPublie monde="territoire" appMode={appMode} verrouille={appModeVerrouilleParEnv()} />
      {children}
    </>
  )
}
