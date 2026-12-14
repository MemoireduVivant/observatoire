// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — sous-taxa enfants directs (rang R+1) d'un taxon supra
 * (`/api/taxons/[rang]/[cd_ref]/enfants`).
 *
 * Story prep-postepic17-8 (D-NAV.1). Alimente le bloc « Sous-groupes de
 * ce(tte) {rang} » (navigation DESCENDANTE in-fiche) : une liste de liens vers
 * la fiche de chaque enfant direct (classe → ordres, ordre → familles, …).
 *
 * Source = VM catalogue `observatoire_especes_catalogue` (Epic 10-1), qui porte
 * déjà le `cd_ref` de chaque rang supra dénormalisé (`cd_ref_{rang}`). La
 * descente n'a donc besoin d'AUCUNE énumération neuve ni jointure TaxRef au
 * chemin nominal : un simple `GROUP BY` par la colonne `cd_ref_{childRang}`
 * renvoie ~30 lignes max `{ nom, cdRef, nbObs, nbEspeces }`. Payload minuscule,
 * cachable CDN — miroir exact de la famille `/api/taxons/[rang]/[cd_ref]/*`. On
 * NE charge JAMAIS le catalogue complet (~9 543 lignes) sur la fiche (D-NAV.1).
 *
 * Plafond famille (D-NAV.2) : `rang = 'famille'` → court-circuit `{ enfants: [] }`
 * (l'enfant serait `genre`, non routable, archi D1) AVANT toute requête.
 *
 * Fallback gracieux `42P01` (VM catalogue absente, instance mdv) → live GROUP BY
 * sur `observatoire_commune` (toujours présente), avec résolution du `cd_ref`
 * enfant via `taxonomie.taxref` (parité [catalogue/route.ts:195]). Jamais 500
 * pour une VM manquante.
 *
 * SQL sûr : `rang` validé `isTaxonRangSupra` AVANT toute construction ; noms de
 * colonnes uniquement via whitelist `catalogueRangCol`/`RANG_COL` (constantes
 * serveur interpolables) ; `cd_ref` parent / `id_rang` enfant en paramètres
 * positionnels `$N`. `vm()` multi-tenant partout.
 */
import { SQL_SOMME_OBS_CATALOGUE } from '@/lib/fiches/comptageObsDistinctes'
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { parseCdRef } from '@/lib/validateCdRef'
import {
  isTaxonRangSupra,
  catalogueRangCol,
  RANG_COL,
  RANG_ID,
  RANG_ORDER,
  type TaxonRangSupra,
} from '@/lib/taxonRang'
import { getTaxonLbNom } from '@/lib/especeServerData'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ rang: string; cd_ref: string }>
}

/** Un enfant direct (rang R+1) du taxon supra courant. */
export interface TaxonEnfant {
  nom: string
  cdRef: number
  nbObs: number
  nbEspeces: number
}

/** Ligne brute pg (entiers possiblement en string selon le driver/cast). */
interface EnfantRow {
  nom: string | null
  cd_ref: string | number | null
  nb_obs: string | number | null
  nb_especes: string | number | null
}

function toInt(value: string | number | null): number {
  if (value === null || value === undefined) return 0
  const n = typeof value === 'string' ? Number(value) : value
  return Number.isFinite(n) ? n : 0
}

/**
 * Mappe les lignes pg → `TaxonEnfant`, en filtrant les enfants sans `cd_ref`
 * résolu (non cliquables — pas de fiche cible) ou sans nom. Le `cd_ref` nul est
 * exclu en SQL au chemin nominal ; ce filet JS couvre aussi le fallback live
 * (résolution TaxRef pouvant renvoyer `NULL`).
 */
function mapRows(rows: EnfantRow[]): TaxonEnfant[] {
  const enfants: TaxonEnfant[] = []
  for (const row of rows) {
    const nom = row.nom?.trim()
    const cdRef = row.cd_ref === null || row.cd_ref === undefined ? null : Number(row.cd_ref)
    if (!nom || cdRef === null || !Number.isFinite(cdRef)) continue
    enfants.push({ nom, cdRef, nbObs: toInt(row.nb_obs), nbEspeces: toInt(row.nb_especes) })
  }
  return enfants
}

/**
 * SQL nominal — GROUP BY sur la VM catalogue par la colonne `cd_ref_{childRang}`.
 * `$1` = cd_ref parent (entier positionnel). Colonnes whitelistées interpolées.
 */
function buildCatalogueSql(parentCdRefCol: string, childNameCol: string, childCdRefCol: string): string {
  // [20-2b / AC14] Le catalogue est au grain 1 ligne/cd_ref INCLUANT les sous-espèces (dérivé
  // d'observatoire_commune GROUP BY cd_ref) → `COUNT(*)` sur-compterait SSES + espèce parente.
  // On dénombre COUNT(DISTINCT cd_ref_sp) (colonne posée par 20-2b sur le catalogue) pour replier.
  // Si la VM catalogue est antérieure (sans cd_ref_sp) → 42703 attrapé → fallback live (qui replie aussi).
  // D8 (lot comptage) — observations DISTINCTES : le catalogue est au grain cd_ref, sans zone,
  // donc la somme est exacte. Le fallback live ci-dessous reste au grain zone (ancien comptage).
  return `SELECT ${childNameCol} AS nom,
       ${childCdRefCol} AS cd_ref,
       ${SQL_SOMME_OBS_CATALOGUE}::int AS nb_obs,
       COUNT(DISTINCT cd_ref_sp)::int AS nb_especes
  FROM ${vm('observatoire_especes_catalogue')}
 WHERE ${parentCdRefCol} = $1
   AND ${childCdRefCol} IS NOT NULL
   AND ${childNameCol} <> ''
 GROUP BY ${childNameCol}, ${childCdRefCol}
 ORDER BY nb_obs DESC`
}

/**
 * SQL fallback live (`42P01`) — GROUP BY sur `observatoire_commune` (sans colonne
 * `cd_ref_{rang}`), filtre par le NOM du taxon parent (`$1` = lb_nom résolu), et
 * résolution du `cd_ref` enfant via `taxonomie.taxref` (`$2` = id_rang enfant) —
 * parité stricte avec le fallback du catalogue. Chemin dégradé mdv (petites bases).
 */
function buildFallbackSql(parentNameCol: string, childNameCol: string): string {
  return `SELECT
       b.nom,
       (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
          WHERE t.lb_nom = b.nom AND t.cd_nom = t.cd_ref AND t.id_rang = $2) AS cd_ref,
       b.nb_obs,
       b.nb_especes
  FROM (
    SELECT ${childNameCol} AS nom,
           SUM(nb_obs)::int              AS nb_obs,
           COUNT(DISTINCT cd_ref_sp)::int AS nb_especes
      FROM ${vm('observatoire_commune')}
     WHERE ${parentNameCol} = $1
       AND ${childNameCol} <> ''
     GROUP BY ${childNameCol}
  ) b
 ORDER BY b.nb_obs DESC`
}

export const GET = withSiteAccess(async function GET(_request: Request, { params }: RouteContext) {
  // backlog-admin-04b : cette route lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`).
  const enPreview = await requetePorteUnPreview()
  const { rang, cd_ref } = await params
  if (!isTaxonRangSupra(rang)) {
    return NextResponse.json({ error: 'rang invalide' }, { status: 400 })
  }
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  // Plafond famille (D-NAV.2) : l'enfant serait `genre` (non routable, archi D1).
  // Court-circuit AVANT toute requête — aucun enfant supra à descendre.
  const childRang: TaxonRangSupra | undefined =
    RANG_ORDER[RANG_ORDER.indexOf(rang) + 1]
  if (!childRang) {
    return NextResponse.json({ enfants: [] }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
  }

  const parentCdRefCol = catalogueRangCol(rang)
  const childCdRefCol = catalogueRangCol(childRang)
  const childNameCol = RANG_COL[childRang]

  try {
    const res = await pool.query<EnfantRow>(
      buildCatalogueSql(parentCdRefCol, childNameCol, childCdRefCol),
      [cdRef]
    )
    return NextResponse.json({ enfants: mapRows(res.rows) }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (!code || !PG_UNDEFINED.has(code)) {
      console.error('Erreur API taxons/enfants:', error)
      return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
    }
    // 42P01 / 42703 = VM catalogue absente (instance mdv) → fallback live.
    try {
      const lbNom = await getTaxonLbNom(rang, cdRef)
      if (lbNom === null) {
        return NextResponse.json({ enfants: [] }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
      }
      const parentNameCol = RANG_COL[rang]
      const res = await pool.query<EnfantRow>(
        buildFallbackSql(parentNameCol, childNameCol),
        [lbNom, RANG_ID[childRang]]
      )
      return NextResponse.json({ enfants: mapRows(res.rows) }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
    } catch (fallbackError) {
      // Double état transitoire : catalogue ET observatoire_commune sans cd_ref_sp (colonne 20-2b
      // pas encore posée sur les DEUX VMs) → le fallback live relève lui aussi 42703. Dégrader
      // gracieusement (comme la VM absente) plutôt qu'un 500. (Review 20-2b)
      const fbCode = (fallbackError as { code?: string } | null)?.code
      if (fbCode && PG_UNDEFINED.has(fbCode)) {
        return NextResponse.json({ enfants: [] }, { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) })
      }
      console.error('Erreur API taxons/enfants (fallback live):', fallbackError)
      return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
    }
  }
}, ACCES)
