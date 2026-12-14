// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: gardé par NextAuth dans src/proxy.ts, 401 sans session ; l'anonyme du bac à sable n'obtient qu'un 401 ou un 403, sans donnée (réévalué par backlog-revue-demo, AC4).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
import { sessionAdmin } from '@/lib/sessionAdmin'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await sessionAdmin()
  // ⛔ **Story BAS-3 (AC8) — reste FERMÉE au bac à sable.** Route MORTE : aucun consommateur
  // dans `src/**` au 2026-09-03 (G9, mesuré). La laisser fermée ne casse rien ; l'ouvrir
  // « pour être cohérent avec les trois autres lectures » n'apporterait rien et élargirait la
  // surface exposée de l'instance de démonstration. Sa suppression est un autre sujet (elle
  // demande sa propre vérification côté instances déployées) — hors périmètre de BAS-3.
  if (!session) return Response.json({ error: 'Non autorisé' }, { status: 401 })

  const result = await pool.query(
    `SELECT DISTINCT code_zone, nom_zone FROM ${vm('observatoire_commune')} LIMIT 1`
  )
  if (result.rows.length === 0) {
    return Response.json({ error: 'Aucun territoire disponible' }, { status: 404 })
  }
  return Response.json({
    type: 'com',
    code: result.rows[0].code_zone as string,
    nom:  result.rows[0].nom_zone  as string,
  })
}
