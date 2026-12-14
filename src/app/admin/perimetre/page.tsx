// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Périmètre et accueil » (story backlog-admin-14a, groupe Général) — Server
 * Component léger.
 *
 * Ce que l'observatoire publie : le type d'application (`app_mode`), le monde d'ouverture
 * (`default_world`) et les règnes affichés (`perimetre_regnes`). Sections 1 et 3 de l'ancienne
 * page d'accueil admin, déplacées telles quelles ; le tableau de bord de l'Accueil est la story 15.
 *
 * Pas de garde `auth()` propre (classement `ouverte-sans-garde`, `sandboxPagesAdmin.bas3.test.ts`) :
 * la page dépend du middleware, et le bac à sable l'ouvre. L'écran lit le bac à sable par
 * `useAdminConfig().sandbox`, la porte déclarée, jamais par une session lue ici.
 *
 * Story backlog-admin-13b : l'écran s'enregistre par la barre. Ces trois réglages ne passent pas par
 * `GET /api/admin/config` (server-only, D7) : la page lit donc aussi leurs jetons de version (portés
 * par chaque entrée du lot) et leurs dates (« Modifié le », une par carte).
 */
import {
  getAppMode,
  getDefaultWorld,
  getDefaultWorldStored,
  appModeVerrouilleParEnv,
  defaultWorldVerrouilleParEnv,
} from '@/lib/appMode'
import { getPerimetreRegnesStored, getRegnesPresents } from '@/lib/perimetreRegnes'
import { CLES_REGLAGES_SERVEUR, getAdminConfigReperes } from '@/lib/adminConfig'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { isSandboxAdminEnabled } from '@/lib/sandboxAdmin'
import { AdminPage } from '@/components/admin/kit'
import { PerimetreAccueilClient } from '@/components/admin/PerimetreAccueilClient'

export const dynamic = 'force-dynamic'

export default async function PerimetrePage() {
  // `getDefaultWorldStored()` (valeur STOCKÉE brute, `Monde | null`) et non `getDefaultWorld()`
  // (valeur résolue) : l'écran doit pouvoir distinguer « le tenant a choisi Territoires » de « le
  // tenant n'a jamais rien choisi », sinon la phrase de mémoire (D10) inventerait un choix.
  // `getPerimetreRegnesStored()` (valeur STOCKÉE, `null` si jamais réglée) pour la même raison.
  // `getRegnesPresents()` lit les règnes RÉELS de cette base : jamais de liste codée en dur.
  const [appMode, defaultWorldStored, perimetreStored, regnesPresents, reperes] = await Promise.all([
    getAppMode(),
    getDefaultWorldStored(),
    getPerimetreRegnesStored(),
    getRegnesPresents(),
    getAdminConfigReperes(CLES_REGLAGES_SERVEUR),
  ])
  // `undefined` quand la base n'a pas répondu : rien à contrôler au lot (le lot rendra sa propre erreur).
  const version = (cle: (typeof CLES_REGLAGES_SERVEUR)[number]) => (reperes ? reperes[cle].version : undefined)
  /** La plus récente des dates des clés qu'une carte écrit. */
  const modifieLe = (...cles: (typeof CLES_REGLAGES_SERVEUR)[number][]) => {
    const dates = cles.map((cle) => reperes?.[cle].modifieA).filter((d): d is Date => d instanceof Date)
    return dates.length > 0 ? formaterModifieLe(new Date(Math.max(...dates.map((d) => d.getTime())))) : null
  }

  // Story backlog-admin-04a (AC9) — verrous d'environnement. `getDefaultWorld()` sans argument
  // rend `APP_DEFAULT_WORLD` en premier : appelé seulement sous verrou, il ne lit jamais la base.
  const mondeImposeParEnv = defaultWorldVerrouilleParEnv() ? await getDefaultWorld() : null

  return (
    <AdminPage
      titre="Périmètre et accueil"
      href="/admin/perimetre"
      description="Ce que vos visiteurs voient : les mondes publiés, celui qui s’ouvre en premier, et les règnes affichés."
    >
      <PerimetreAccueilClient
        initialMode={appMode}
        initialDefaultWorld={defaultWorldStored}
        initialPerimetreRegnes={perimetreStored}
        regnesPresents={regnesPresents}
        modeVerrouille={appModeVerrouilleParEnv()}
        mondeImposeParEnv={mondeImposeParEnv}
        versions={{
          app_mode: version('app_mode'),
          default_world: version('default_world'),
          perimetre_regnes: version('perimetre_regnes'),
        }}
        modifieLe={{ typeApplication: modifieLe('app_mode', 'default_world'), regnes: modifieLe('perimetre_regnes') }}
        previewDisponible={isSandboxAdminEnabled()}
      />
    </AdminPage>
  )
}
