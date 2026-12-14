// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { vm } from '@/lib/dbSchema'
import { coldVmFirstRows } from '@/lib/fiches/coldVmFirst'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import pool from '@/lib/db'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { TYPE_EMPRISE } from '@/lib/zonage/contratZonage'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

/**
 * ⛔ POINT DE PASSAGE UNIQUE DU GRAND COMPTEUR DE L'ACCUEIL
 * (story `backlog-comptage-obs-distinctes-2-accueil`).
 *
 * ⛔ DEUX MESURES PORTENT LE MOT « OBSERVATIONS », ET LE MÉLANGE EST MUET.
 *
 *  `total_obs`          — somme de `nb_obs` sur la VM de zone. Compte des RATTACHEMENTS
 *                         observation ↔ territoire. Elle FRANCHIT la frontière de zone
 *                         (aucun `GROUP BY`), donc elle sur-compte : une observation dont
 *                         la géométrie couvre huit communes y pèse huit. Mesuré sur une base réelle
 *                         le 2026-09-21 : 6 359 611 affichés pour 5 040 485 observations
 *                         réelles (+26,2 % sur `com`, et jusqu'à +158,8 % sur `ens`).
 *                         ⛔ ELLE RESTE, et elle est JUSTE pour la question qu'elle pose
 *                         (D1) — c'est le même `nb_obs` qui sert la carte choroplèthe, où
 *                         la somme ne franchit aucune frontière.
 *
 *  `total_obs_distinct` — `COUNT(DISTINCT id_synthese)` au périmètre de chaque type de
 *                         territoire. Compte des OBSERVATIONS. C'est elle que l'accueil sert.
 *
 * Les deux sont des `bigint`, les deux s'affichent sous le libellé « Observations », et
 * cette route les sert sous la même clé (`totalObs`). Lire la mauvaise ne lève aucune
 * erreur, ne rougit aucun type : cela remet simplement le chiffre gonflé à l'endroit le
 * plus vu du site.
 *
 * ⚠️ LE REPLI NE DESCEND JAMAIS À ZÉRO (D4), et il a DEUX moitiés, qui couvrent deux
 * pannes différentes :
 *   - le `COALESCE` SQL ci-dessous couvre « colonne présente, valeur NULL » (script tenant
 *     adapté sans le COALESCE de la VM) — aucune erreur n'est levée dans ce cas ;
 *   - le repli `coldVmFirstRows` couvre « colonne absente » (`42703`, VM en retard).
 * Dans les deux cas l'accueil revoit SON CHIFFRE D'AVANT LA STORY : gonflé, mais plausible.
 * Un accueil qui annonce « 0 observation » est une panne visible, là où le gonflement était
 * invisible.
 *
 * ⚠️ La VM elle-même reste un prérequis de déploiement à 500 bruyant (exception nommée
 * d'INV-005) : si `home_global_stats` est ABSENTE, les deux requêtes échouent en
 * `PG_UNDEFINED`, `coldVmFirstRows` relance, et la route rend le 500 d'avant la story. Ce
 * qui devient gracieux ici est la COLONNE, pas la VM.
 *
 * Multi-tenant : accès par `vm()` uniquement (INV-003), jamais `web.` en dur.
 *
 * EMPRISE DE L'INSTANCE (story `backlog-territoires-3-emprise-instance`, D3-5, D3-6). Quand la
 * fabrication a publié une emprise, l'accueil sert UN chiffre pour tous les types : les
 * observations rattachées à l'emprise, comptées une fois (`home_emprise`, une ligne). Sans
 * emprise (VM absente, vide, valeurs nulles, ou lecture en échec), le chemin ci-dessus est joué
 * tel quel : même SQL, mêmes paramètres, même réponse. Contrairement à `home_global_stats`,
 * `home_emprise` est une VM d'agrégat à repli gracieux (INV-005) : son absence est l'état normal
 * d'une instance qui n'a rien déclaré.
 */
export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'

  // Whitelist défensive : la VM `home_global_stats` filtre déjà via WHERE area_type = $1,
  // mais on garde la validation pour rejeter en 400 toute valeur non listée dans TERRITOIRE_CONFIG.
  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })
  }

  const emprise = await lireCompteursEmprise()
  if (emprise) return NextResponse.json(emprise)

  try {
    // Lecture VM précalculée (1 ligne par type) — cf. scripts/create_web_mv_home_aggregates.sql.
    // Chemin nominal : la colonne de comptage distinct. Repli (colonne absente sur une
    // instance en retard) : le `total_obs` d'avant la story, via `coldVmFirstRows`.
    const rows = await coldVmFirstRows<{ total_obs: string | null; total_esp: string | null }>(
      {
        sql: `SELECT COALESCE(total_obs_distinct, total_obs)::text AS total_obs, total_esp::text
                FROM ${vm('home_global_stats')} WHERE area_type = $1`,
        params: [type],
      },
      {
        sql: `SELECT total_obs::text, total_esp::text
                FROM ${vm('home_global_stats')} WHERE area_type = $1`,
        params: [type],
      },
    )

    // Defense-in-depth contre 2 cas de NULL :
    //   (a) row absente — peut arriver si le type est valide côté whitelist mais que
    //       le UNION ALL de `home_global_stats` n'a pas de ligne pour ce type
    //       (mdv partiel, story future qui désactiverait un type).
    //   (b) row présente mais colonnes NULL — éliminé côté SQL via COALESCE(SUM(...), 0)
    //       dans scripts/create_web_mv_home_aggregates.sql, mais on garde le `?? '0'`
    //       comme verrou si une instance mdv-backend oublie le COALESCE dans son
    //       script adapté.
    const row = rows[0]
    return NextResponse.json({
      totalObs: parseInt(row?.total_obs ?? '0') || 0,
      totalEsp: parseInt(row?.total_esp ?? '0') || 0,
    })
  } catch (error) {
    console.error('Erreur API global-stats:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)

/**
 * Les compteurs de l'emprise, ou `null` pour jouer le chemin d'avant la story. Les colonnes sont
 * aliasées autrement que celles de `home_global_stats` : une ligne de l'une ne passe jamais pour
 * une ligne de l'autre. Une VM ou une colonne absente est l'état normal d'une instance sans
 * emprise et ne journalise rien ; toute autre erreur est journalisée, puis le repli est servi.
 */
async function lireCompteursEmprise(): Promise<{ totalObs: number; totalEsp: number } | null> {
  try {
    const { rows } = await pool.query<{ obs_emprise: string | null; esp_emprise: string | null }>(
      `SELECT total_obs_distinct::text AS obs_emprise, total_esp::text AS esp_emprise
         FROM ${vm('home_emprise')} WHERE code_source = $1`,
      [TYPE_EMPRISE.code_source],
    )
    const ligne = rows[0]
    if (!ligne || ligne.obs_emprise == null || ligne.esp_emprise == null) return null
    const totalObs = Number.parseInt(ligne.obs_emprise, 10)
    const totalEsp = Number.parseInt(ligne.esp_emprise, 10)
    if (!Number.isFinite(totalObs) || !Number.isFinite(totalEsp)) return null
    return { totalObs, totalEsp }
  } catch (error) {
    const code = (error as { code?: string }).code
    if (!code || !PG_UNDEFINED.has(code)) console.error('Erreur API global-stats (emprise), repli sur le compteur par type :', error)
    return null
  }
}
