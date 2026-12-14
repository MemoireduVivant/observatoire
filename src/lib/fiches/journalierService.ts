// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Service du grain journalier du calendrier fiche (Epic 17, story 17-4).
 * Sibling léger de `observationsFiltrablesService.ts` (17-2) : orchestration I/O
 * partagée par les **deux** routes `/journalier` (espèce + taxon supra), un seul
 * point d'entrée `(whereCol, param)`. La construction SQL **pure** vit dans
 * `taxonStatsQueries.ts` (`buildJournalierDensiteVmSql`) et, pour le repli, dans l'accesseur
 * des observations (`sqlJournalierCouche`, `src/lib/sensibilite/lectureObservations.ts`).
 *
 * Stratégie **VM-first → fallback live** (mirror `fetchTaxonKpi`, story stats) :
 *   1. Lit la VM précalculée `observatoire_calendrier_densite` (lookup index vs
 *      scan live 7,9 s mesuré au spike 17-3 sur le supra témoin Phylloscopidae).
 *   2. **Fallback gracieux** sur `42P01`/`42703` (`PG_UNDEFINED` — VM absente sur
 *      une instance mdv) → lecture de la couche de diffusion par l'accesseur, aux règles de
 *      la VM (`COUNT(*)`, `date_min IS NOT NULL` seul : parité de sortie AC-4.3, C5 de la
 *      story `backlog-sensibilite-5b`). ⛔ Couche absente : `CoucheIndisponibleError`, que la
 *      route sert en 503 nommé, jamais un repli vers la source.
 *
 * Le fallback ne se déclenche QUE sur VM absente : un résultat VM **vide** (0 obs)
 * est une réponse valide (le calendrier est de toute façon masqué par
 * `<DonneesLimitees>` sous le seuil `DONNEES_LIMITEES_THRESHOLD`) — on ne
 * double-interroge pas inutilement.
 *
 * Si **même le repli** lève `42P01` sur une relation hors couche (instance sans
 * `taxonomie.taxref`, improbable), l'erreur remonte à la route qui retombe sur
 * `{ journalier: [] }` (comportement conservé). Toute autre erreur est propagée (un vrai bug
 * ne doit pas être masqué).
 *
 * Isolation (AD1/CS4) : aucun store Zustand, aucune slice territoire — I/O pur.
 */
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { buildJournalierBySetSql, buildJournalierDensiteVmSql, toNumber } from '@/lib/taxonStatsQueries'
import { getPerimetreRegnes } from '@/lib/perimetreRegnes'
import { getPerimetrePrevisualise } from '@/lib/adminConfigEffective'
import {
  interrogerCouche,
  sqlJournalierCouche,
  type ColonneRangSupra,
  type PredicatTaxon,
} from '@/lib/sensibilite/lectureObservations'

/** Point journalier servi au calendrier (contrat `{ journalier: [...] }` inchangé). */
export interface JournalierPoint {
  date_iso: string
  nb_obs: number
}

/** Ligne brute renvoyée par la VM densité OU la requête live. */
interface JournalierDbRow {
  date_iso: string
  nb_obs: string | number
}

/** L'erreur PostgreSQL désigne-t-elle une VM/colonne absente (fallback live) ? */
function isUndefinedRelation(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code
  return code !== undefined && PG_UNDEFINED.has(code)
}

/** Le taxon du service `(whereCol, param)` dans la forme de l'accesseur (colonne vérifiée là-bas). */
function predicatDe(whereCol: string, param: string | number | number[]): PredicatTaxon {
  if (whereCol === 'cd_ref') return { kind: 'espece', groupe: Array.isArray(param) ? param : [Number(param)] }
  return { kind: 'supra', colonne: whereCol as ColonneRangSupra, valeur: String(param) }
}

function mapRows(rows: JournalierDbRow[]): JournalierPoint[] {
  return rows.map((row) => ({ date_iso: row.date_iso, nb_obs: toNumber(row.nb_obs) }))
}

/**
 * Récupère la densité journalière d'un périmètre (espèce ou taxon supra).
 *
 * @param whereCol colonne de filtre whitelistée : `'cd_ref'` (espèce) ou
 *   `RANG_COL[rang]` (supra, via `perimetreSupra`). Interpolée — JAMAIS un
 *   paramètre HTTP.
 * @param param    valeur positionnelle `$1` : `cd_ref` (entier) ou `lb_nom` (supra).
 *
 * Lève (et laisse remonter à la route) si la requête **live** elle-même échoue —
 * la route gère le `42P01` final → `{ journalier: [] }`.
 */
export async function fetchJournalier(
  whereCol: string,
  param: string | number | number[]
): Promise<JournalierPoint[]> {
  // Story `backlog-fiche-espece-perimetre-sous-especes` : un tableau = le groupe d'une espèce et de
  // ses sous-espèces (`cd_ref = ANY($1::int[])`, VM comme repli live). Scalaire ⇒ SQL inchangé.
  const groupe = Array.isArray(param)
  // 1. VM-first : densité précalculée.
  try {
    const r = await pool.query<JournalierDbRow>(
      buildJournalierDensiteVmSql(vm('observatoire_calendrier_densite'), whereCol, groupe),
      [param]
    )
    return mapRows(r.rows)
  } catch (error) {
    if (!isUndefinedRelation(error)) throw error
    // VM absente (instance mdv) → fallback live ci-dessous.
  }

  // 2. Repli : la couche de diffusion, par l'accesseur, aux règles de la VM.
  // Périmètre taxonomique du tenant (story backlog-perimetre-regnes-admin) : le repli lit les
  // observations en direct, donc c'est ICI que le périmètre doit s'appliquer. Le chemin nominal
  // (VM densité) est filtré en amont par la garde d'identité de la fiche.
  const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
  const q = sqlJournalierCouche({ predicat: predicatDe(whereCol, param), perimetre })
  const r = await interrogerCouche(() => pool.query<JournalierDbRow>(q.sql, q.params), { requeteMixte: true })
  return mapRows(r.rows)
}

/**
 * Récupère la densité journalière d'un SOUS-ENSEMBLE de `cd_ref` d'un taxon supra
 * (story 18-59, re-query SUPRA discriminant). Sœur de {@link fetchJournalier} : même
 * orchestration I/O (aucun store), mais agrège la VM densité sur un set de `cd_ref`
 * (résolu CLIENT depuis les filtres LR/réglementaire/groupe) borné au périmètre du taxon.
 *
 * Le spike AC-S1 impose l'agrégation SERVEUR (`SUM(nb_obs)/jour`) : le grain par-espèce
 * envoyé au client explose (Animalia 8,3 Mo). On ne lit donc QUE l'agrégé (36–78 Ko).
 *
 * @param whereCol colonne-rang whitelistée (`RANG_COL[rang]` via `perimetreSupra`) — interpolée.
 * @param param    `$2` : `lb_nom` du taxon (ceinture-bretelles anti set cross-taxon, décision H).
 * @param cdRefs   `$1` : set de `cd_ref` matchant les filtres discriminants. Vide ⇒ `[]` (calendrier
 *                 vide honnête, pas de requête ni d'erreur).
 *
 * Fallback : sur `42P01`/`42703` (VM densité absente — instance mdv) → `[]` DOCUMENTÉ (risque
 * accepté 18-59). On ne tente PAS de scan live grain-jour par set (le live supra dépasse le SLO,
 * spike 17-3) ni de servir le journalier du taxon entier (qui mentirait sur le sous-ensemble) :
 * un calendrier vide est plus honnête. Les instances mdv provisionnent la VM via `mdv-pipeline`.
 */
export async function fetchJournalierBySet(
  whereCol: string,
  param: string | number,
  cdRefs: number[]
): Promise<JournalierPoint[]> {
  if (cdRefs.length === 0) return []
  try {
    const r = await pool.query<JournalierDbRow>(
      buildJournalierBySetSql(vm('observatoire_calendrier_densite'), whereCol),
      [cdRefs, param]
    )
    return mapRows(r.rows)
  } catch (error) {
    if (!isUndefinedRelation(error)) throw error
    // VM densité absente (instance mdv) → calendrier vide honnête (cf. JSDoc).
    return []
  }
}
