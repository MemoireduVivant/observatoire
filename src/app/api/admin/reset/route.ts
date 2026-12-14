// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: gardé par NextAuth dans src/proxy.ts, 401 sans session ; l'anonyme du bac à sable n'obtient qu'un 401 ou un 403, sans donnée (réévalué par backlog-revue-demo, AC4).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
import { revalidateTag } from 'next/cache'
import { sessionAdmin } from '@/lib/sessionAdmin'
import { DEFAULT_ADMIN_CONFIG, saveAdminSection, type AdminConfigKey } from '@/lib/adminConfig'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { requireCsrfHeader } from '@/lib/csrf'
import { refusEcritureSandbox } from '@/lib/sandboxAdminGuards'

const RESET_KEYS: AdminConfigKey[] = [
  'theme', 'stats_config', 'territories_config', 'basemaps',
  'features', 'filters_config', 'editorial', 'logo', 'favicon', 'og_image', 'seo',
]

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

  for (const key of RESET_KEYS) {
    const result = await saveAdminSection(key, DEFAULT_ADMIN_CONFIG[key as keyof typeof DEFAULT_ADMIN_CONFIG])
    if (!result.success) {
      console.error('[admin/reset] saveAdminSection failed', { key, error: result.error })
      return Response.json({ error: 'Erreur de sauvegarde' }, { status: 500 })
    }
  }
  // Story `backlog-sommaire-5-ecriture-layout-par-monde` (AC14) : la ligne `layout_config` est
  // EFFACÉE, les deux mondes : l'absence vaut la dérivation de l'ordre historique. Geste explicite
  // de l'admin, le refus d'écraser un monde illisible ne s'y applique pas. Le reste de cette route
  // (11 clés sur les clés écrivables, hors transaction) est un item différé de la même story.
  try {
    // preview-cablage-exempt: suppression par la réinitialisation admin, pas une lecture ; un `?preview=` n atteint jamais une écriture.
    await pool.query(`DELETE FROM ${vm('admin_config')} WHERE key = $1`, ['layout_config'])
  } catch (e) {
    console.error('[admin/reset] suppression de layout_config impossible', e)
    return Response.json({ error: 'Erreur de sauvegarde' }, { status: 500 })
  }
  revalidateTag('admin-config', { expire: 0 })
  return Response.json({ ok: true })
}
