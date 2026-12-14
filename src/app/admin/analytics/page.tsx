// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page admin « Fréquentation » (story analytics-3, AC5) — Server Component léger.
 *
 * ⚠️ **Le libellé est « Fréquentation », jamais « Statistiques »** (§Décision 1) :
 * `/admin/statistiques` existe déjà (story 12-2) et désigne la **configuration de visibilité
 * des visualisations** du site public. Deux entrées homonymes dans la même sidebar, l'une
 * réglant les graphiques publics et l'autre montrant l'audience, est une collision de sens
 * irréparable pour un chargé de mission — il cliquerait au hasard.
 *
 * Route **unique** : la consultation (vitrine) et le réglage on/off vivent sur le même
 * écran. L'UI de réglage a été explicitement renvoyée ici par analytics-1 (§AC5).
 *
 * Ce Server Component ne lit que ce qui n'est pas fetchable côté client : l'état on/off
 * résolu (`getAnalyticsConfig`, server-only car il importe `pool`) et le titre du site. Les
 * chiffres, eux, viennent de `GET /api/admin/analytics` (qui déclenche le rollup paresseux).
 */
import { AdminPage } from '@/components/admin/kit'
import { sessionAdmin } from '@/lib/sessionAdmin'
import { redirect } from 'next/navigation'
import { getAnalyticsConfig } from '@/lib/analyticsConfig'
import { getAdminConfigCached, getAdminConfigReperes } from '@/lib/adminConfig'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { moisParis } from '@/lib/analytics/jour'
import { SERIE_MOIS } from '@/lib/analytics/rollup'
import { AnalyticsPageClient } from './AnalyticsPageClient'

export const dynamic = 'force-dynamic'

/** Les `SERIE_MOIS` derniers mois, ordre chronologique — calculés SERVEUR (fuseau unique). */
function derniersMois(moisCourant: string): string[] {
  const [a, m] = moisCourant.split('-').map(Number)
  const base = a * 12 + (m - 1)
  const out: string[] = []
  for (let i = SERIE_MOIS - 1; i >= 0; i--) {
    const total = base - i
    out.push(`${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`)
  }
  return out
}

export default async function AnalyticsAdminPage() {
  const session = await sessionAdmin()
  if (!session) redirect('/admin/login')

  // `getAnalyticsConfig()` est le résolveur UNIQUE (fail-safe OFF, jamais un throw) : une
  // instance vierge ou une DB en hoquet rend `enabled: false`, et l'écran montre
  // l'interrupteur — jamais une vitrine à zéros.
  // Story backlog-admin-13c : la version ET la date de `analytics_config`, lues ensemble
  // (`getAdminConfigReperes`, clé publique) ; `null` (base injoignable) ⇒ rien à contrôler.
  const [analytics, config, reperes] = await Promise.all([getAnalyticsConfig(), getAdminConfigCached(), getAdminConfigReperes(['analytics_config'])]) // preview-cablage-exempt: l'ecran admin lit la config REELLE de la base, jamais un preview (BAS-0, decision 5)
  const moisCourant = moisParis()

  // Story backlog-admin-13c : `AdminPage`. Fréquentation ne change rien au site public, elle garde
  // sa propre phrase (guide de rédaction, règle 4).
  return (
    <AdminPage
      titre="Fréquentation"
      href="/admin/analytics"
      description={`Ce que le public consulte sur ${config.seo?.title || 'votre observatoire'}, mesuré sans cookie et sans donnée personnelle.`}
    >
      <AnalyticsPageClient
        initialEnabled={analytics.enabled}
        // Story backlog-admin-10 (AC9) : la version lue avec la valeur, pour le contrôle 409 du lot.
        initialVersion={reperes === null ? undefined : reperes.analytics_config.version}
        initialModifieLe={formaterModifieLe(reperes?.analytics_config.modifieA)}
        moisCourant={moisCourant}
        moisDisponibles={derniersMois(moisCourant)}
      />
    </AdminPage>
  )
}
