// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Service d'exécution du contrat « grain-ligne fiche » `/observations-filtrables`
 * (story 17-2, Epic 17). Sibling de `territoiresService.ts` (15-5) : orchestration
 * I/O partagée par les routes espèce et taxon supra (DRY — un seul point d'entrée
 * `(whereCol, whereParam)`). La construction SQL **pure** vit dans
 * `observationsFiltrablesQuery.ts` ; ce module ajoute `pool.query` + le garde-seuil
 * **nb_obs** (AC-2.3) + le fallback 42P01 par type (AC-2.5) + l'ETag proxy
 * refresh-VM avec court-circuit `If-None-Match` → 304 (AC-2.4).
 *
 * Stratégie (garde nb_obs d'abord — A3) :
 *   1. **Garde cheap** : `SUM(nb_obs)` + `MIN/MAX(an_obs)` sur la seule VM grain fin
 *      `observatoire_commune` (couvre toute la base) — **sans** matérialiser l'UNION
 *      lourde. Tolérante : VM absente (mdv minimale) → `nb_obs = 0`.
 *   2. **ETag** dérivé de `(périmètre + nb_obs + an_min + an_max)` — déterministe par
 *      périmètre, change au REFRESH (les agrégats bougent), stable entre. Calculable
 *      depuis la garde → un `If-None-Match` correspondant répond **304** AVANT tout
 *      fetch lourd.
 *   3. **Mode dégradé** : `nb_obs ≥ seuil tenant` (résolu via getDonneesVolumineusesThreshold,
 *      story opt-in #2 — abaissable sous 60 000, clampé + fallback 60 000) →
 *      `{ rows: [], statutsParEspece: {}, donneesPartielles: true, count }` en 200,
 *      sans matérialiser.
 *   4. **Fetch** sinon : UNION cross-VM (fallback 42P01 par type) + 2ᵉ passe statuts
 *      (`v_bdc_status` absente → `statutsParEspece: {}`) → `{ rows, statutsParEspece }`.
 *
 * Fallback cross-VM (AC-2.5) : repris **à l'identique** de `territoiresService` —
 * l'UNION est tentée d'un bloc ; un `42P01`/`42703` (instance `mdv` partielle)
 * bascule en exécution par type, chaque branche `try/catch` indépendante. Toutes
 * absentes → `{ rows: [] }`. Jamais de 500 sur VM/relation manquante.
 */
import pool, { POOL_MAX } from '@/lib/db'
import { mapAvecConcurrence } from '@/lib/concurrence'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { getTerritoireConfig } from '@/lib/territoireConfig'
import { buildAggregateETag } from '@/lib/cacheHeaders'
import { getRegionRefCdSig } from '@/lib/regionRef'
// Story `backlog-statuts-s6` — Liste rouge préférée du tenant, déjà gatée (AC8/D4).
import { getListeLrPreferee } from '@/lib/statutsConfigServer'
import { getDonneesVolumineusesThreshold } from '@/lib/adminConfig'
import { buildTaxonStatutsSql, toNumber, type TaxonStatutRow } from '@/lib/taxonStatsQueries'
import {
  buildObservationsFiltrablesAggQuery,
  buildObservationsFiltrablesGardeQuery,
  composeStatutsParEspece,
  mapObservationFiltrableRows,
  resolveBreakdownEntries,
  type BreakdownEntry,
  type ObservationFiltrableDbRow,
  type ObservationFiltrableRow,
  type ObservationsFiltrablesPayload,
  type ObservationsGardeDbRow,
} from './observationsFiltrablesQuery'

/**
 * Résultat du service. `notModified` court-circuite le body (304) ; sinon `payload`
 * est servi. `etag` est **toujours** présent (posé sur la réponse 200 comme 304).
 */
export interface ObservationsFiltrablesResult {
  notModified: boolean
  etag: string
  payload?: ObservationsFiltrablesPayload
}

/** L'erreur PostgreSQL désigne-t-elle une VM/colonne absente (fallback cross-VM) ? */
function isUndefinedRelation(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code
  return code !== undefined && PG_UNDEFINED.has(code)
}

/** FETCH mono-type tolérant : VM absente → [], sinon propage l'erreur. */
async function fetchOneType(
  entry: BreakdownEntry,
  whereCol: string,
  whereParam: string | number
): Promise<ObservationFiltrableRow[]> {
  try {
    const { sql, params } = buildObservationsFiltrablesAggQuery([entry], whereCol, whereParam)
    const r = await pool.query<ObservationFiltrableDbRow>(sql, params)
    return mapObservationFiltrableRows(r.rows)
  } catch (error) {
    if (isUndefinedRelation(error)) return []
    throw error
  }
}

/** Récupère la matière (UNION d'un bloc ; fallback par type si VM absente). */
async function fetchRows(
  entries: BreakdownEntry[],
  whereCol: string,
  whereParam: string | number
): Promise<ObservationFiltrableRow[]> {
  try {
    const { sql, params } = buildObservationsFiltrablesAggQuery(entries, whereCol, whereParam)
    const r = await pool.query<ObservationFiltrableDbRow>(sql, params)
    return mapObservationFiltrableRows(r.rows)
  } catch (error) {
    if (!isUndefinedRelation(error)) throw error
    // ⚠️ **Troisième repli cross-VM de la fiche, borné comme les deux autres** (revue de code de
    // `backlog-perf-concurrence-bornee-pool`, 2026-09-13). Il avait d'abord été laissé sous valve au
    // motif de D2 (« les deux `Promise.all` de `territoiresService.ts`, et rien d'autre ») : la revue
    // a défait l'argument, et il faut écrire pourquoi. ⛔ **L'énoncé de la story parle du repli
    // cross-VM DE LA FICHE**, pas de deux fichiers nommés ; le laisser non borné rendait cet énoncé
    // faux après le diff censé le réaliser. Et le coût invoqué était inversé : la valve pèse neuf
    // lignes, le remède deux. Même `catch 42P01`, mêmes 7 types, même pool — c'est le chemin
    // NOMINAL des instances `mdv` partielles, et c'est le service qui sert le feed
    // d'observations de la fiche, la surface prioritaire.
    const perType = await mapAvecConcurrence(entries, POOL_MAX - 1, (e) =>
      fetchOneType(e, whereCol, whereParam),
    )
    return perType.flat()
  }
}

/** Garde nb_obs cheap (`observatoire_commune` seule) — tolérante à la VM absente. */
async function fetchGarde(
  whereCol: string,
  whereParam: string | number
): Promise<{ nbObs: number; anMin: number | null; anMax: number | null }> {
  const comConfig = getTerritoireConfig('com')
  if (!comConfig) return { nbObs: 0, anMin: null, anMax: null }
  try {
    const r = await pool.query<ObservationsGardeDbRow>(
      buildObservationsFiltrablesGardeQuery(comConfig.vm, whereCol),
      [whereParam]
    )
    const row = r.rows[0]
    return {
      nbObs: toNumber(row?.nb_obs),
      anMin: row?.an_min ?? null,
      anMax: row?.an_max ?? null,
    }
  } catch (error) {
    if (isUndefinedRelation(error)) return { nbObs: 0, anMin: null, anMax: null }
    throw error
  }
}

/** 2ᵉ passe statuts (`v_bdc_status`) — tolérante : relation absente → []. */
async function fetchStatuts(cdRefs: number[]): Promise<TaxonStatutRow[]> {
  if (cdRefs.length === 0) return []
  try {
    const r = await pool.query<TaxonStatutRow>(buildTaxonStatutsSql(), [cdRefs])
    return r.rows
  } catch (error) {
    if (isUndefinedRelation(error)) return []
    throw error
  }
}

/**
 * Point d'entrée unique des deux routes. `whereCol`/`whereParam` encapsulent la
 * seule différence espèce ↔ taxon :
 *   - espèce : `whereCol = 'cd_ref'`, `whereParam = cdRef` (entier)
 *   - taxon  : `whereCol = RANG_COL[rang]`, `whereParam = lbNom` (via `perimetreSupra`)
 *
 * `ifNoneMatch` (header `If-None-Match` de la requête) permet le court-circuit 304.
 */
export async function fetchObservationsFiltrables(
  whereCol: string,
  whereParam: string | number,
  ifNoneMatch?: string | null
): Promise<ObservationsFiltrablesResult> {
  // 1. Garde nb_obs cheap (AC-2.3) — connue avant tout fetch lourd.
  const { nbObs, anMin, anMax } = await fetchGarde(whereCol, whereParam)

  // 2. ETag proxy refresh-VM (AC-2.4) — dérivé du périmètre + agrégats garde.
  //
  // ⚠️ **La préférence de Liste rouge du tenant EN FAIT PARTIE** (story `backlog-statuts-s6`),
  // et l'oublier réinstallait la divergence card ↔ fiche d'INV-007 par la porte du cache HTTP :
  // elle change le `lrCode` de `statutsParEspece` sans toucher ni le périmètre, ni `nbObs`, ni
  // les bornes d'années. L'admin changeait sa préférence, les cards se revalidaient, et cette
  // réponse-ci restait servie en `304` — jusqu'à 24 h de `s-maxage`. Résolue AVANT le
  // court-circuit, donc : c'est un `cache()` React sur `admin_config` déjà en mémoire, pas une
  // requête de plus. Relevé en revue adverse de S6.
  const listePreferee = await getListeLrPreferee()
  const etag = buildAggregateETag([whereCol, whereParam, nbObs, anMin, anMax, listePreferee])
  if (ifNoneMatch && ifNoneMatch === etag) {
    return { notModified: true, etag }
  }

  // 3. Seuil tenant (story opt-in #2) — résolu APRÈS le court-circuit 304 (un
  //    If-None-Match correspondant répond sans aucun autre travail) et AVANT la
  //    décision de matérialiser. Clampé + fallback 60 000 dans le getter. Même seuil
  //    résolu que la route /stats → cohérence client/serveur de la bascule volume.
  const seuilVolumineux = await getDonneesVolumineusesThreshold()

  // 4. Mode dégradé (AC-2.3, défense en profondeur ; seuil tenant story opt-in #2) —
  //    sans matérialiser.
  if (nbObs >= seuilVolumineux) {
    return {
      notModified: false,
      etag,
      payload: { rows: [], statutsParEspece: {}, donneesPartielles: true, count: nbObs },
    }
  }

  // 5. Matière : UNION cross-VM + statuts par cd_ref.
  const entries = resolveBreakdownEntries()
  const rows = await fetchRows(entries, whereCol, whereParam)

  const cdRefs = [...new Set(rows.map((r) => Number(r.cd_ref)).filter((n) => Number.isFinite(n)))]
  const [statutRows, regionRef] = await Promise.all([fetchStatuts(cdRefs), getRegionRefCdSig()])
  const statutsParEspece = composeStatutsParEspece(statutRows, regionRef, listePreferee)

  return { notModified: false, etag, payload: { rows, statutsParEspece } }
}
