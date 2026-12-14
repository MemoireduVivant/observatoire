// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import type { Taxonomie } from '@/types'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'
  const code = searchParams.get('code') ?? null
  // Story backlog-revue-demo (AC6, constat B2-A-03) : sans `code`, la route lisait toute la VM du
  // type, sous un cache public de 24 h. Tous les appelants envoient la zone (`src/utils/csvLoader.ts`).
  if (!code) {
    return NextResponse.json({ error: 'Code de zone requis' }, { status: 400 })
  }

  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })
  }

  try {
    // Sécurité : config.vm / config.codeCol / config.typeCol sont des identifiants SQL provenant de
    // TERRITOIRE_CONFIG (constante statique serveur) — ne peuvent pas être paramétrés en PostgreSQL.
    // config.typeVal est une valeur et est passé en paramètre positionnel ($2).
    const typeFilter = config.typeVal ? ` AND ${config.typeCol} = $2` : ''
    const result = await pool.query<{
      cd_ref: string
      nom_valide: string
      nom_complet: string
      nom_vern: string
      group1_inpn: string
      group2_inpn: string
      ordre: string
      famille: string
      classe: string
      phylum: string
      regne: string
    }>(`
      SELECT
        t.cd_ref::text                        AS cd_ref,
        t.lb_nom                              AS nom_valide,
        COALESCE(t.nom_complet, t.lb_nom)     AS nom_complet,
        COALESCE(t.nom_vern, '')              AS nom_vern,
        COALESCE(t.group1_inpn, '')           AS group1_inpn,
        COALESCE(t.group2_inpn, '')           AS group2_inpn,
        COALESCE(t.ordre, '')                 AS ordre,
        COALESCE(t.famille, '')               AS famille,
        COALESCE(t.classe, '')                AS classe,
        COALESCE(t.phylum, '')                AS phylum,
        COALESCE(t.regne, '')                 AS regne
      FROM taxonomie.taxref t
      WHERE t.cd_nom = t.cd_ref
        AND t.cd_ref IN (
          SELECT DISTINCT cd_ref
          FROM ${config.vm}
          WHERE ${config.codeCol} = $1${typeFilter}
        )
      ORDER BY t.cd_ref
    `, config.typeVal ? [code, config.typeVal] : [code])

    const data: Taxonomie[] = result.rows.map(row => ({
      'Cd Nom': row.cd_ref,
      'CD REF (taxonomie)': row.cd_ref,
      'Nom Valide': row.nom_valide || '',
      'Nom Complet': row.nom_complet || '',
      'Nom Vern': row.nom_vern || '',
      'Group1 Inpn': row.group1_inpn || '',
      'Group2 Inpn': row.group2_inpn || '',
      'Group3 Inpn': '',
      'Ordre': row.ordre || '',
      'Famille': row.famille || '',
      'Classe': row.classe || '',
      'Phylum': row.phylum || '',
      'Regne': row.regne || '',
      'Rang': '',
      'Sous Famille': '',
      'Tribu': '',
      'URL': '',
      'Gbif Id': '',
      'Afficher Niveau': '',
      'Afficher Niveau good': '',
      'Habitat': '',
    }))

    return NextResponse.json(data, { headers: CACHE_AGGREGATES })
  } catch (error) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(error, { route: 'territoires/taxonomie', type })
    if (coupure) return coupure
    console.error('Erreur API territoires/taxonomie:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
