// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: gardé par NextAuth dans src/proxy.ts, 401 sans session ; l'anonyme du bac à sable n'obtient qu'un 401 ou un 403, sans donnée (réévalué par backlog-revue-demo, AC4).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
/**
 * Route admin — invalidation du cache du catalogue d'espèces global.
 *
 * Story backlog-robustesse-fallback-catalogue (T2). Le cache `unstable_cache`
 * de `/api/especes/catalogue` (revalidate 24 h, tag `especes-catalogue`) n'est
 * sinon invalidé que par expiration → staleness jusqu'à 24 h après le refresh
 * nocturne de la VM `observatoire_especes_catalogue`. Cette route POST permet à
 * l'opérateur de forcer le rafraîchissement du badge LR / catalogue juste après
 * un `REFRESH MATERIALIZED VIEW` (cron de refresh ou action manuelle runbook 01).
 *
 * Sécurité identique aux autres mutations admin (cf. `/api/admin/reset`) :
 * header CSRF `X-Requested-With` + session NextAuth requise.
 */
import { revalidateTag } from 'next/cache'
import { sessionAdmin } from '@/lib/sessionAdmin'
import { requireCsrfHeader } from '@/lib/csrf'
import { refusEcritureSandbox } from '@/lib/sandboxAdminGuards'
import { CATALOGUE_CACHE_TAG } from '@/lib/cacheTags'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const csrfError = requireCsrfHeader(req)
  if (csrfError) return csrfError

  const session = await sessionAdmin()
  if (!session) {
    // Story BAS-3 (D3, AC3) — ordre canonique : CSRF, puis `auth()`, puis le refus du bac à
    // sable, puis le 401 habituel. ⛔ Écrire le refus AVANT `auth()` fermerait l'écriture à
    // l'exploitant lui-même, sur sa propre instance de démonstration, sans message
    // compréhensible (AC6). Le prédicat est « PAS de session ET sandbox », jamais « sandbox ».
    const refus = refusEcritureSandbox()
    if (refus) return refus
    return Response.json({ error: 'Non autorisé' }, { status: 401 })
  }

  revalidateTag(CATALOGUE_CACHE_TAG, { expire: 0 })
  return Response.json({ ok: true, tag: CATALOGUE_CACHE_TAG })
}
