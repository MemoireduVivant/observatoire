// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — **suggestions taxonomiques unifiées** du choroplèthe
 * (`/api/choropleth/suggestions`, story backlog-choropleth-a).
 *
 * Une seule route, **trois modes** de première classe (« l'état vide n'est
 * pas un vide, c'est la cascade ») :
 *
 *  1. **RECHERCHE** (`?q=<texte>`, ≥ 2 car) — suggère espèces ET taxons supra
 *     dans une réponse **catégorisée par rang** (AC1), chaque item portant son
 *     `rang` et son `parent` (AC2, homonymie inter-rang rendue lisible côté donnée).
 *  2. **DÉCOUVERTE** (`?q=` vide ou < 2 car, AC3) — retourne la liste des
 *     `group2_inpn` du **territoire** (équivalent exact du premier select de la
 *     cascade actuelle). Territoire-scopé, comme l'ancien select.
 *  3. **DESCENTE** (`?parent=<rang>:<valeur>`, AC4) — retourne les **enfants
 *     directs** du taxon désigné (ordres d'une classe, familles d'un ordre,
 *     espèces d'une famille) — de quoi recréer la cascade sans empiler 4 selects.
 *
 * ── Décisions gelées (roundtable 2026-07-21) ────────────────────────────────
 *  - D1 : source des suggestions = `observatoire_especes_catalogue` (~9,5 k
 *    lignes), PAS un `DISTINCT` live sur les VMs territoire (2 M lignes).
 *  - D2 : le catalogue est GLOBAL, la carte territoriale ⇒ on ACCEPTE de suggérer
 *    des taxons à 0 territoire (comportement normal d'une recherche). La descente
 *    et la recherche interrogent donc le catalogue global, pas la VM territoire.
 *  - D3 : `genre` exclu (colonne absente des VMs) — cf. `choroplethTaxo.ts`.
 *  - D4 : grain espèce = `cd_ref_sp` (ADR-20-04) → une sous-espèce et son espèce
 *    ne produisent qu'UN item (fold par représentant et filtre `SQL_EST_ESPECE`,
 *    même règle que `buildTaxonEspecesSql`).
 *
 * ── Multi-tenant (AC8) ──────────────────────────────────────────────────────
 *  Toutes les tables via `vm()` (INV-003) ; jamais `web.*` hardcodé. Le catalogue
 *  est une VM aggregate **optionnelle** : `42P01`/`42703` (instance mdv non
 *  provisionnée) ⇒ **fallback gracieux `{ categories: [] }`**, jamais un 500
 *  (famille INV-005). Le catalogue n'est PAS dans `HEALTH_EXPECTED_VMS`.
 */
// Lot comptage (D8) — les sommes sur le catalogue passent en observations distinctes (grain
// cd_ref, exact sur tout sous-ensemble de taxons), repli sur la somme de zone si NULL. Une VM
// d'ANCIEN schéma (instance mdv, fenêtre entre le déploiement et la bascule) n'a pas la colonne :
// `42703`, et la route rejoue alors ses requêtes avec la somme de zone d'avant le lot, au lieu de
// rendre une autocomplétion vide sans un mot (revue adverse, 2026-09-29).
import { SQL_SOMME_OBS_CATALOGUE } from '@/lib/fiches/comptageObsDistinctes'
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { getTerritoireConfig, type TerritoireConfig } from '@/lib/territoireConfig'
import { CACHE_SUGGESTIONS } from '@/lib/cacheHeaders'
import { PG_UNDEFINED, PG_UNDEFINED_FUNCTION } from '@/lib/pgErrors'
import { toNumber } from '@/lib/taxonStatsQueries'
import { SQL_EST_ESPECE } from '@/lib/especeComptable'
import { especesDontLaSurchargeContient, latinsDontLeNomFrContient } from '@/lib/nomsFr/nomAffichableTaxon'
import {
  CHOROPLETH_DIM_COL,
  CHOROPLETH_DIM_LABEL,
  CHOROPLETH_SEARCH_ORDER,
  childDimOf,
  isChoroplethDim,
  type ChoroplethDim,
  type ChoroplethDimTexte,
} from '@/lib/choroplethTaxo'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { echapperMotifIlike } from '@/lib/especes/anciensNomsCore'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

/** Longueur minimale de `q` pour basculer en mode recherche (sinon découverte, AC3). */
const MIN_Q = 2
/**
 * Longueur maximale de `q`. Le motif est comparé à chaque ligne du catalogue, plusieurs fois par
 * ligne : sans borne, le travail de la base suit la longueur de la saisie. Aucun nom d'espèce ou
 * de rang n'approche cette longueur ; au-delà, la saisie est coupée.
 */
const MAX_Q = 100
const LIMIT_ESPECES = 20
const LIMIT_SUPRA = 10
const LIMIT_DESCENT_ESPECES = 200

interface SuggestionItem {
  /** `cd_ref_sp` (number) pour une espèce ; `lb_nom`/`group2_inpn` (string) pour un supra/groupe. */
  id: number | string
  label: string
  vern?: string | null
  parent?: string | null
}
interface SuggestionCategory {
  rang: ChoroplethDim
  label: string
  items: SuggestionItem[]
}

/** Ligne brute de l'espèce foldée (représentant, D4). */
interface EspeceRow {
  id: string | number | null
  label: string | null
  vern: string | null
  parent: string | null
  nb_obs: string | number | null
}

/**
 * Liste d'espèces **foldées par `cd_ref_sp`** (D4/ADR-20-04) : le représentant est
 * l'espèce elle-même si observée (`cd_ref = cd_ref_sp`), sinon le plus petit `cd_ref`
 * observé, même règle que `buildTaxonEspecesSql`, filtre `SQL_EST_ESPECE` compris. `id =
 * cd_ref_sp` (clé de fold ET clé de filtre choroplèthe côté route
 * `/api/territoires/choropleth`). Le `whereClause` est fourni par l'appelant (recherche par
 * noms OU descente `famille = $1`), ses valeurs restent des paramètres positionnels.
 *
 * ⚠️ [backlog-noms-fr-0] `AND ${SQL_EST_ESPECE}` : sans lui, les lignes non-espèce du
 * catalogue (genres, familles, classes…) tombaient dans un unique groupe `NULL`, servi comme
 * une espèce d'`id` 0 (« Amphibia · espèce », trouvée par son `nom_vern` « Amphibiens,
 * batraciens ») ; la choisir filtrait `cd_ref_sp = 0` et rendait la carte grise.
 */
function especesSql(catalogueVm: string, whereClause: string, limit: number, somme: string): string {
  return `
    SELECT
      cd_ref_sp::int AS id,
      (array_agg(nom_valide ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1] AS label,
      (array_agg(nom_vern   ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1] AS vern,
      (array_agg(famille    ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1] AS parent,
      ${somme}::int AS nb_obs
    FROM ${catalogueVm}
    WHERE ${whereClause} AND ${SQL_EST_ESPECE}
    GROUP BY cd_ref_sp
    ORDER BY ${somme} DESC, cd_ref_sp ASC
    LIMIT ${limit}`
}

/** Colonnes (rang, colonne, colonne parent) des rangs supra pour l'UNION de recherche. */
const SUPRA_SEARCH_RANKS: { rang: TaxonRangSupra; col: string; parentCol: string | null }[] = [
  { rang: 'famille', col: CHOROPLETH_DIM_COL.famille, parentCol: CHOROPLETH_DIM_COL.ordre },
  { rang: 'ordre', col: CHOROPLETH_DIM_COL.ordre, parentCol: CHOROPLETH_DIM_COL.classe },
  { rang: 'classe', col: CHOROPLETH_DIM_COL.classe, parentCol: CHOROPLETH_DIM_COL.phylum },
  { rang: 'phylum', col: CHOROPLETH_DIM_COL.phylum, parentCol: CHOROPLETH_DIM_COL.regne },
  { rang: 'regne', col: CHOROPLETH_DIM_COL.regne, parentCol: null },
]

/**
 * UNION des 5 rangs supra matchant `q` en une requête : par le latin (`ILIKE $1`) OU par le nom
 * français (`= ANY($2…$6)`, un tableau de `lb_nom` par rang, calculé sur le fichier des noms
 * français, backlog-noms-fr-2, D2-3). `GROUP BY (col, parentCol)` → un homonyme inter-règne
 * apparaît en items distincts avec des parents distincts (AC2). Tous les identifiants interpolés
 * sont des constantes serveur whitelistées (`CHOROPLETH_DIM_COL`) ; `q` et les tableaux de
 * latins restent des paramètres positionnels, jamais une chaîne interpolée.
 */
function supraSearchSql(catalogueVm: string, somme: string): string {
  const parts = SUPRA_SEARCH_RANKS.map(
    (r, i) => `
    SELECT '${r.rang}'::text AS rang, ${r.col} AS label,
           ${r.parentCol ?? 'NULL::text'} AS parent, ${somme}::int AS nb_obs
    FROM ${catalogueVm}
    WHERE (${r.col} ILIKE $1 OR ${r.col} = ANY($${i + 2}::text[])) AND ${r.col} IS NOT NULL AND ${r.col} <> ''
    GROUP BY ${r.col}${r.parentCol ? `, ${r.parentCol}` : ''}`,
  )
  return parts.join('\n    UNION ALL\n') + '\n    ORDER BY rang, nb_obs DESC'
}

/** Enfants supra directs d'un parent texte (descente, AC4). `parentCol`/`childCol` whitelistés. */
function supraChildSql(catalogueVm: string, parentCol: string, childCol: string, somme: string): string {
  return `
    SELECT ${childCol} AS label, ${somme}::int AS nb_obs
    FROM ${catalogueVm}
    WHERE ${parentCol} = $1 AND ${childCol} IS NOT NULL AND ${childCol} <> ''
    GROUP BY ${childCol}
    ORDER BY ${somme} DESC`
}

/**
 * Recherche d'espèces par noms, insensible aux accents (backlog-noms-fr-4, suite 2) : « pieride du
 * ner » trouve « Piéride du Nerprun », comme le font déjà le surlignage et la recherche par le
 * fichier des noms. `unaccent` mesurée le 2026-10-22 sur les cinq bases des applications vivantes
 * (schéma `public`, 1.1) et posée par le runbook 11 ; une base `mdv-pipeline` ne l'a pas forcément.
 */
const NOMS_SANS_ACCENT = 'unaccent(nom_valide) ILIKE unaccent($1) OR unaccent(nom_complet) ILIKE unaccent($1) OR unaccent(nom_vern) ILIKE unaccent($1)'
/** La recherche d'avant, sensible aux accents : repli d'une base sans `unaccent` (`42883`). */
const NOMS_AVEC_ACCENT = 'nom_valide ILIKE $1 OR nom_complet ILIKE $1 OR nom_vern ILIKE $1'

/** Somme d'un catalogue d'ancien schéma (sans `nb_obs_distinct`) : rattachements de zone. */
const SOMME_OBS_AVANT_LOT = 'SUM(nb_obs)'

function mapEspeceRow(row: EspeceRow): SuggestionItem {
  const id = toNumber(row.id)
  return { id, label: row.label ?? String(id), vern: row.vern ?? null, parent: row.parent ?? null }
}

/** Espèces servies : une ligne sans `cd_ref_sp` exploitable n'est jamais une espèce, même si la requête la laissait passer. */
function mapEspeces(rows: EspeceRow[]): SuggestionItem[] {
  return rows.filter((r) => toNumber(r.id) > 0).map(mapEspeceRow)
}

function categoriesResponse(categories: SuggestionCategory[]): NextResponse {
  return NextResponse.json({ categories }, { headers: CACHE_SUGGESTIONS })
}

/** Mode DÉCOUVERTE (AC3) — `group2_inpn` distincts du TERRITOIRE (miroir du premier select). */
async function handleDiscovery(config: TerritoireConfig): Promise<NextResponse> {
  const typeFilter = config.typeVal
    ? { clause: `${config.typeCol} = $1 AND `, params: [config.typeVal] }
    : { clause: '', params: [] as string[] }
  const sql = `
    SELECT DISTINCT group2_inpn AS value
    FROM ${config.vm}
    WHERE ${typeFilter.clause}group2_inpn IS NOT NULL AND group2_inpn <> ''
    ORDER BY group2_inpn`
  const { rows } = await pool.query<{ value: string }>(sql, typeFilter.params)
  const items: SuggestionItem[] = rows.map((r) => ({ id: r.value, label: r.value }))
  return categoriesResponse([{ rang: 'groupe', label: CHOROPLETH_DIM_LABEL.groupe, items }])
}

/** Mode RECHERCHE (AC1/AC2) — espèces (fold cd_ref_sp) + supra, catégorisés et ordonnés. */
async function handleSearch(q: string, catalogueVm: string, somme: string): Promise<NextResponse> {
  // Jokers échappés : `%` et `_` saisis se cherchent comme des caractères.
  const like = `%${echapperMotifIlike(q)}%`
  // Noms français (D-N3) : la surcharge éditoriale d'une espèce, le nom d'un rang supra. Calculés
  // sur le fichier des noms (identique sur toutes les instances), passés en tableaux positionnels.
  const surcharges = especesDontLaSurchargeContient(q)
  const latinsParRang = SUPRA_SEARCH_RANKS.map((r) => latinsDontLeNomFrContient(r.rang, q))
  const especesParNoms = (noms: string) =>
    pool.query<EspeceRow>(especesSql(catalogueVm, `(${noms} OR cd_ref_sp = ANY($2::int[]))`, LIMIT_ESPECES, somme), [like, surcharges])
  // Base sans `unaccent` : la recherche d'avant, sensible aux accents, plutôt qu'une autocomplétion
  // en 500. Toute autre erreur remonte au handler (42P01, 42703 et 500 inchangés).
  const especesRecherchees = especesParNoms(NOMS_SANS_ACCENT).catch((error) => {
    if ((error as { code?: string } | null)?.code !== PG_UNDEFINED_FUNCTION) throw error
    return especesParNoms(NOMS_AVEC_ACCENT)
  })
  const [espRes, supraRes] = await Promise.all([
    especesRecherchees,
    pool.query<{ rang: string; label: string; parent: string | null }>(supraSearchSql(catalogueVm, somme), [like, ...latinsParRang]),
  ])

  const especes = mapEspeces(espRes.rows)
  const byRang = new Map<ChoroplethDim, SuggestionItem[]>()
  for (const row of supraRes.rows) {
    if (!isChoroplethDim(row.rang)) continue
    const arr = byRang.get(row.rang) ?? []
    if (arr.length < LIMIT_SUPRA) arr.push({ id: row.label, label: row.label, parent: row.parent ?? null })
    byRang.set(row.rang, arr)
  }

  const categories: SuggestionCategory[] = []
  for (const rang of CHOROPLETH_SEARCH_ORDER) {
    if (rang === 'espece') {
      if (especes.length) categories.push({ rang, label: CHOROPLETH_DIM_LABEL.espece, items: especes })
    } else {
      const items = byRang.get(rang)
      if (items && items.length) categories.push({ rang, label: CHOROPLETH_DIM_LABEL[rang], items })
    }
  }
  return categoriesResponse(categories)
}

/**
 * Mode DESCENTE (AC4) — enfants directs de `<rang>:<valeur>`. Un `parent` malformé ou
 * un rang hors whitelist ⇒ `{ categories: [] }` (200) : la descente est une exploration,
 * pas une écriture — pas de 400 (le 400 anti-interpolation est réservé au FILTRE, AC5).
 */
async function handleDescent(parent: string, catalogueVm: string, somme: string): Promise<NextResponse> {
  const sep = parent.indexOf(':')
  if (sep < 0) return categoriesResponse([])
  const rang = parent.slice(0, sep)
  const valeur = parent.slice(sep + 1)
  if (valeur === '' || !isChoroplethDim(rang)) return categoriesResponse([])

  const child = childDimOf(rang)
  if (!child) return categoriesResponse([]) // espèce = feuille, aucun enfant
  // `rang` est ici forcément une dimension TEXTE (espece n'a pas d'enfant → déjà écarté).
  const parentCol = CHOROPLETH_DIM_COL[rang as ChoroplethDimTexte]

  if (child === 'espece') {
    const { rows } = await pool.query<EspeceRow>(especesSql(catalogueVm, `${parentCol} = $1`, LIMIT_DESCENT_ESPECES, somme), [valeur])
    return categoriesResponse([{ rang: 'espece', label: CHOROPLETH_DIM_LABEL.espece, items: mapEspeces(rows) }])
  }

  const childCol = CHOROPLETH_DIM_COL[child as ChoroplethDimTexte]
  const { rows } = await pool.query<{ label: string }>(supraChildSql(catalogueVm, parentCol, childCol, somme), [valeur])
  const items: SuggestionItem[] = rows.map((r) => ({ id: r.label, label: r.label, parent: valeur }))
  return categoriesResponse([{ rang: child, label: CHOROPLETH_DIM_LABEL[child], items }])
}

// concordance-exempt: SUM(nb_obs) n'y sert qu'à ordonner les suggestions, aucun chiffre n'est renvoyé au visiteur
export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'
  const q = (searchParams.get('q') ?? '').trim().slice(0, MAX_Q)
  const parent = searchParams.get('parent')

  const config = getTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })
  }

  const catalogueVm = vm('observatoire_especes_catalogue')

  const executer = (somme: string) =>
    parent ? handleDescent(parent, catalogueVm, somme) : handleSearch(q, catalogueVm, somme)

  try {
    if (!parent && q.length < MIN_Q) return await handleDiscovery(config)
    try {
      return await executer(SQL_SOMME_OBS_CATALOGUE)
    } catch (error) {
      // Catalogue d'avant le lot : la somme de zone, comme avant. Une VM ABSENTE (42P01) ou sans
      // les colonnes de base relève une seconde fois et tombe dans le dégradé ci-dessous.
      if ((error as { code?: string } | null)?.code !== '42703') throw error
      return await executer(SOMME_OBS_AVANT_LOT)
    }
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    // AC8 — catalogue absent (42P01) / colonne manquante (42703) sur une instance mdv
    // non provisionnée ⇒ dégradé gracieux, jamais un 500 (famille INV-005).
    if (code && PG_UNDEFINED.has(code)) {
      return categoriesResponse([])
    }
    console.error('Erreur API choropleth/suggestions:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
