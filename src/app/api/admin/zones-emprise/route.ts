// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: gardé par NextAuth dans src/proxy.ts, 401 sans session ; l'anonyme du bac à sable reçoit le verdict de la barrière par refusLectureAdmin (backlog-revue-demo, AC4).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
/**
 * Les parts de surface des zones d'un type dans l'emprise de l'instance, pour l'aperçu de l'écran
 * « Zones montrées autour du territoire » (story `backlog-territoires-6`, D6-5, AC7).
 *
 * Lecture seule, ouverte au bac à sable comme les autres lectures de l'admin. Ne rend pas toutes les
 * zones : le nombre de zones par genre de part, toutes les zones de bord (seules à changer de côté avec le
 * seuil), les zones à part nulle les plus observées et les zones nommées en exception (`?codes=`).
 * L'écran en tire un compte exact par `apercuType` (`@/lib/seuilEmpriseApercu`).
 *
 * Fail-open : sans emprise publiée, `zones: null` ; base indisponible, `indisponible: true`. Jamais
 * un 500 : l'écran dit alors que l'aperçu n'est pas disponible, l'enregistrement reste possible.
 */
import { sessionAdmin } from '@/lib/sessionAdmin'
import pool from '@/lib/db'
import { refusLectureAdmin } from '@/lib/sandboxAdminGuards'
import { filtreEmpriseActif, lireEtatEmprise } from '@/lib/seuilEmprise'
import { type DonneesZonesType, type ZoneApercu } from '@/lib/seuilEmpriseApercu'
import { SEUIL_EMPRISE_MAX_EXCEPTIONS } from '@/lib/seuilEmpriseCore'
import { SQL_COMPTES_EMPRISE, SQL_ZONES_EMPRISE } from '@/lib/zonesEmpriseSql'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'

export const dynamic = 'force-dynamic'

const zone = (r: { code: string; libelle: string; part: number | string | null; nb_obs: number | string | null }): ZoneApercu => ({
  code: r.code,
  libelle: r.libelle,
  part: r.part === null ? null : Number(r.part),
  nbObs: r.nb_obs === null ? null : Number(r.nb_obs),
})

// concordance-exempt: aperçu de l'écran admin, relit nb_obs de territoire_stats_summary tel que la liste de l'accueil l'affiche, sans calcul propre ni surface publique
export async function GET(req: Request) {
  const session = await sessionAdmin()
  const refusLecture = await refusLectureAdmin(session, req)
  if (refusLecture) return refusLecture

  const params = new URL(req.url).searchParams
  const type = (params.get('type') ?? '').toLowerCase()
  const config = await resolveTerritoireConfig(type)
  if (!config) return Response.json({ error: 'Type non supporté' }, { status: 400 })
  const codes = [...new Set((params.get('codes') ?? '').split(',').map((c) => c.trim()).filter(Boolean))]
    .slice(0, 2 * SEUIL_EMPRISE_MAX_EXCEPTIONS)

  const emprise = await lireEtatEmprise()
  if (!filtreEmpriseActif(emprise)) return Response.json({ emprise, type, zones: null })

  try {
    const valeurs = [config.areaTypeCode, type, codes]
    const [lignes, comptes] = await Promise.all([
      pool.query(SQL_ZONES_EMPRISE, valeurs),
      pool.query(SQL_COMPTES_EMPRISE, valeurs.slice(0, 2)),
    ])
    const zones: DonneesZonesType = {
      comptes: { contenue: 0, bord: 0, nulle: 0, inconnue: 0 },
      bord: [],
      nulles: [],
      exceptions: [],
    }
    for (const c of comptes.rows as { genre: keyof DonneesZonesType['comptes']; zones: number }[]) {
      zones.comptes[c.genre] = Number(c.zones)
    }
    for (const l of lignes.rows) {
      const cible = l.genre === 'bord' ? zones.bord : l.genre === 'nulle' ? zones.nulles : zones.exceptions
      cible.push(zone(l))
    }
    return Response.json({ emprise, type, zones })
  } catch (e) {
    console.error('[admin/zones-emprise GET] lecture impossible :', e)
    return Response.json({ emprise, type, zones: null, indisponible: true })
  }
}
