// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: gardé par NextAuth dans src/proxy.ts, 401 sans session ; l'anonyme du bac à sable n'obtient qu'un 401 ou un 403, sans donnée (réévalué par backlog-revue-demo, AC4).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
import { sessionAdmin } from '@/lib/sessionAdmin'
import { ecrireLotAdmin } from '@/lib/adminConfigEcriture'
import { requireCsrfHeader } from '@/lib/csrf'
import { refusEcritureSandbox } from '@/lib/sandboxAdminGuards'

/**
 * **`POST /api/admin/config/batch` : un enregistrement, une transaction** (story
 * `backlog-admin-06-enregistrement-atomique`).
 *
 * Corps : `{ changes: [{ key, data, version? }] }`. Tout le lot est écrit, ou rien : un écran qui
 * enregistre sept réglages ne peut plus laisser une configuration à moitié écrite. Une `version`
 * (jeton servi par `GET /api/admin/config`) qui ne correspond plus à la base rend **409**
 * `{ error: 'conflit_version', cles }` sans rien écrire ; une `version` absente ne contrôle rien
 * (écrans non migrés, résorbés par les stories 13a à 13c).
 *
 * Le noyau (validation, transaction, invalidations) vit dans `@/lib/adminConfigEcriture`, partagé
 * avec la route unitaire : il n'existe qu'une logique d'écriture.
 */
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const csrfError = requireCsrfHeader(req)
  if (csrfError) return csrfError

  const session = await sessionAdmin()
  if (!session) {
    // Ordre canonique de BAS-3 (D3) : CSRF, puis `auth()`, puis le refus du bac à sable, puis le
    // 401. ⛔ Aucun accès à la base avant ces portes : le refus du bac à sable précède même la
    // lecture du corps, et la capture du lot se fait côté client (`useAdminConfig.saveMany`).
    const refus = refusEcritureSandbox()
    if (refus) return refus
    return Response.json({ error: 'Non autorisé' }, { status: 401 })
  }

  let body: { changes?: unknown }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { statut, corps } = await ecrireLotAdmin(body?.changes)
  return Response.json(corps, { status: statut })
}
