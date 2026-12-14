// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { CACHE_AGGREGATES } from '@/lib/cacheHeaders'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import type { ListeRouge, Statut } from '@/types'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

interface LigneLrRow {
  cd_ref: string
  code_statut: string
  label_statut: string
  lb_adm_tr: string
  lb_type_statut: string
  cd_type_statut: string
  regroupement_type: string
  cd_doc?: string | null
}

/**
 * Requête des lignes Liste rouge CANDIDATES du territoire (story
 * `backlog-lr-territoire-verdict-partage`, AC1).
 *
 * ⚠️ **Elle n'en choisit aucune, et c'est INV-007.** La sélection se fait côté client, dans
 * `joinSpeciesData`, par `classifyStatuts` (préférence du tenant, portée, gravité, départage).
 * La choisir ici ferait entrer la préférence du tenant dans la clé du cache partagé
 * (`CACHE_AGGREGATES`) et dans les en-têtes de preview, pour un gain nul. ⛔ Donc ni
 * `ORDER BY`, ni `DISTINCT ON`, ni `min/max(code_statut)`.
 *
 * ⚠️ **La projection porte toute colonne que lit la sélection** : `cd_type_statut` et
 * `regroupement_type` (`isLR`, `porteeLr`), `cd_doc` (`cleDepartage`). Sans les deux premières,
 * `isLR` rejette TOUTES les lignes : plus aucun badge sur aucune page territoire, sans erreur.
 * Garde auto-découvrante : `lrSelectionSourceUnique.test.ts`.
 *
 * `avecCdDoc = false` : repli pour une `v_bdc_status` ancienne ou custom sans `cd_doc`
 * (même doctrine que `/api/especes/[cd_ref]/identite`). Le départage final y perd un segment,
 * la sélection reste celle de la règle partagée.
 */
// INV-007 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-007
const sqlListesRouges = (territoryCte: string, avecCdDoc: boolean): string =>
  territoryCte + `
        SELECT DISTINCT
          v.cd_ref::text                      AS cd_ref,
          COALESCE(v.code_statut,      '')    AS code_statut,
          COALESCE(v.label_statut,     '')    AS label_statut,
          COALESCE(v.cd_sig,           '')    AS lb_adm_tr,
          COALESCE(v.lb_type_statut,   '')    AS lb_type_statut,
          COALESCE(v.cd_type_statut,   '')    AS cd_type_statut,
          COALESCE(v.regroupement_type, '')   AS regroupement_type${avecCdDoc ? `,
          v.cd_doc::text                      AS cd_doc` : ''}
        FROM taxonomie.v_bdc_status v
        JOIN territory_species ts ON ts.cd_ref = v.cd_ref
        WHERE (v.cd_type_statut LIKE 'LR%' OR v.regroupement_type ILIKE '%rouge%')
      `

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

  // Sécurité : config.vm / config.codeCol / config.typeCol sont des identifiants SQL provenant de
  // TERRITOIRE_CONFIG (constante statique serveur) — ne peuvent pas être paramétrés en PostgreSQL.
  // config.typeVal est une valeur et est passé en paramètre positionnel ($2).
  const typeFilter = config.typeVal ? ` AND ${config.typeCol} = $2` : ''
  const territoryCte = `
    WITH territory_species AS (
      SELECT DISTINCT cd_ref FROM ${config.vm}
      WHERE ${config.codeCol} = $1${typeFilter}
    )
  `

  const params = config.typeVal ? [code, config.typeVal] : [code]
  const queryListesRouges = async () => {
    try {
      return await pool.query<LigneLrRow>(sqlListesRouges(territoryCte, true), params)
    } catch (error) {
      const codeErreur = (error as { code?: string } | null)?.code
      // ⚠️ Toute autre erreur est relancée : un vrai bug ne doit jamais être masqué.
      if (!codeErreur || !PG_UNDEFINED.has(codeErreur)) throw error
      // Seule l'absence de `cd_doc` justifie le repli : une autre colonne ou table absente échouerait
      // deux fois, avec un diagnostic trompeur.
      if (!/cd_doc/i.test((error as { message?: string }).message ?? '')) throw error
      // `console.error` : `build:prod` retire `console.warn`, et le repli dégrade le départage (INV-007).
      console.error('territoires/statuts: v_bdc_status sans cd_doc, repli sans la colonne')
      return pool.query<LigneLrRow>(sqlListesRouges(territoryCte, false), params)
    }
  }

  try {
    const [lrResult, statutsResult] = await Promise.all([
      queryListesRouges(),
      pool.query<{
        cd_ref: string
        cd_type_statut: string
        code_statut: string
        label_statut: string
        lb_type_statut: string
        regroupement_type: string
      }>(territoryCte + `
        SELECT DISTINCT
          v.cd_ref::text                      AS cd_ref,
          COALESCE(v.cd_type_statut,   '')    AS cd_type_statut,
          COALESCE(v.code_statut,      '')    AS code_statut,
          COALESCE(v.label_statut,     '')    AS label_statut,
          COALESCE(v.lb_type_statut,   '')    AS lb_type_statut,
          COALESCE(v.regroupement_type, '')   AS regroupement_type
        FROM taxonomie.v_bdc_status v
        JOIN territory_species ts ON ts.cd_ref = v.cd_ref
        WHERE v.cd_type_statut NOT LIKE 'LR%'
          AND (v.regroupement_type IS NULL OR v.regroupement_type NOT ILIKE '%rouge%')
      `, config.typeVal ? [code, config.typeVal] : [code]),
    ])

    const listesRouges: ListeRouge[] = lrResult.rows.map(row => ({
      'CD NOM (lists!rouges)': row.cd_ref,
      'Code Statut': row.code_statut,
      'Label Statut': row.label_statut,
      'Lb Adm Tr': row.lb_adm_tr,
      'Lb Type Statut': row.lb_type_statut,
      'CD TYPE STATUT (lists!rouges)': row.cd_type_statut,
      'REGROUPEMENT TYPE (lists!rouges)': row.regroupement_type,
      'CD DOC (lists!rouges)': row.cd_doc ?? null,
    }))

    const statuts: Statut[] = statutsResult.rows.map(row => ({
      'CD NOM (statuts)': row.cd_ref,
      'CD TYPE STATUT (statuts)': row.cd_type_statut,
      'CODE STATUT (statuts)': row.code_statut,
      'LABEL STATUT (statuts)': row.label_statut,
      'LB TYPE STATUT (statuts)': row.lb_type_statut,
      'REGROUPEMENT TYPE (statuts)': row.regroupement_type,
    }))

    return NextResponse.json({ listesRouges, statuts }, { headers: CACHE_AGGREGATES })
  } catch (error) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(error, { route: 'territoires/statuts', type, code })
    if (coupure) return coupure
    console.error('Erreur API territoires/statuts:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
