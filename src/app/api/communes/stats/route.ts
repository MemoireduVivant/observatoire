// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { vm } from '@/lib/dbSchema'
import { coldVmFirstRows } from '@/lib/fiches/coldVmFirst'
import { buildHomeCommuneStatsSql } from '@/lib/homeCommuneStatsQuery'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface CommuneStatsRow {
  insee: string
  nom: string
  nb_obs: number
  nb_esp: number
}

export const GET = withSiteAccess(async function GET() {
  try {
    // Chemin VM-first (story backlog-perf-accueil-stats-vm) : lit la VM
    // pré-agrégée home_commune_stats (2 457 lignes, < 100 ms) ; fallback gracieux
    // vers la requête live ci-dessus si la VM est absente (42P01) OU renvoie
    // 0 ligne — patron coldVmFirstRows, jamais de 500. Via vm() (multi-tenant).
    const rows = await coldVmFirstRows<CommuneStatsRow>(
      {
        sql: `
          SELECT
            insee,
            nom_commune  AS nom,
            nb_obs::int  AS nb_obs,
            nb_especes   AS nb_esp
          FROM ${vm('home_commune_stats')}
          ORDER BY nom_commune, insee
        `,
        params: [],
      },
      { sql: buildHomeCommuneStatsSql(), params: [] },
    )

    return NextResponse.json(rows, { headers: CACHE_AGGREGATES })
  } catch (error) {
    console.error('Erreur API communes/stats:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
