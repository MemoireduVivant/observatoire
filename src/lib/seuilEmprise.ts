// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecteur SERVEUR de la clé `admin_config['seuil_emprise']` (story `backlog-territoires-6`) et du
 * filtre qu'elle pose sur les zones de l'accueil Territoire.
 *
 * Helper UNIQUE de lecture de la clé : aucun autre call-site ne la lit (même discipline que
 * `getPerimetreRegnes`). Server-only : importe `pool`. Un Client Component importe le noyau pur
 * `@/lib/seuilEmpriseCore`.
 *
 * Deux étages de repli (D6-3) :
 *   - sans emprise publiée, ou sans la colonne `part_emprise` (couche construite avant la story),
 *     ou état illisible : AUCUN filtre, SQL et URLs identiques à avant la story ;
 *   - avec une emprise : valeur illisible ou base indisponible ⇒ défaut de la clé (« dès qu'elle
 *     déborde »). L'écart à l'anatomie est nommé : le défaut rompt le statu quo, mais seulement
 *     après un geste de fabrication (déclarer l'emprise, puis construire la couche).
 *
 * Le réglage choisit les zones affichées, jamais un chiffre (D6-4) : seules les routes de l'accueil
 * appelées avec `?accueil=1` le lisent.
 */
import { cache } from 'react'
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { getSeuilEmprisePrevisualise, requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { diffusion, vm } from '@/lib/dbSchema'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { TYPE_EMPRISE } from '@/lib/zonage/contratZonage'
import {
  empreinteSeuilEmprise,
  exceptionsDuType,
  resolveSeuilEmprise,
  type SeuilEmprise,
} from '@/lib/seuilEmpriseCore'

export {
  SEUIL_EMPRISE_DEFAUT,
  empreinteSeuilEmprise,
  resolveSeuilEmprise,
  zoneAffichee,
  type SeuilEmprise,
} from '@/lib/seuilEmpriseCore'

/** Clé `admin_config`, jamais recopiée en littéral ailleurs. */
export const SEUIL_EMPRISE_KEY = 'seuil_emprise'

/** TTL des caches de module (process), aligné sur `perimetreRegnes.ts`. */
const TTL_MS = 30_000

const memoire = etatProcessus('seuilEmprise', () => ({
  valeurCache: null as { value: unknown; expiry: number } | null,
  etatCache: null as { value: EtatEmprise; expiry: number } | null,
}))

/**
 * Invalide le cache de la clé. Appelé par l'écriture de `seuil_emprise`
 * (`invaliderApresEcriture`). Portée process-local : une autre instance du serveur reste en retard
 * au plus `TTL_MS`, et D6-7 l'empêche de remplir le cache partagé pendant ce temps.
 */
export function invalidateSeuilEmpriseCache(): void {
  memoire.valeurCache = null
}

/** Pour les tests : vide aussi le cache de l'état d'emprise. */
export function viderCachesSeuilEmprise(): void {
  memoire.valeurCache = null
  memoire.etatCache = null
}

async function lireValeurBrute(fraiche = false): Promise<unknown> {
  const now = Date.now()
  if (!fraiche && memoire.valeurCache && memoire.valeurCache.expiry > now) return memoire.valeurCache.value
  let value: unknown = null
  try {
    const r = await pool.query(`SELECT value FROM ${vm('admin_config')} WHERE key = $1`, [SEUIL_EMPRISE_KEY])
    value = r.rows.length === 0 ? null : r.rows[0].value
  } catch {
    // Base indisponible, 42P01 : la valeur est inconnue, le résolveur rend le défaut de la clé.
    value = null
  }
  memoire.valeurCache = { value, expiry: now + TTL_MS }
  return value
}

/**
 * Le réglage RÉSOLU. Priorité : preview > base > défaut. `apercu` vient de
 * `getSeuilEmprisePrevisualise()` (`@/lib/adminConfigEffective`), passé EN ARGUMENT par l'appelant,
 * jamais lu ici : il ne doit jamais entrer dans le cache de module.
 */
export const getSeuilEmprise = cache(async (apercu?: unknown): Promise<SeuilEmprise> => {
  if (apercu) return resolveSeuilEmprise(apercu)
  return resolveSeuilEmprise(await lireValeurBrute())
})

/** Le réglage relu sans cache de module (D6-7, empreinte de l'URL différente de l'effective). */
export async function getSeuilEmpriseFrais(apercu?: unknown): Promise<SeuilEmprise> {
  if (apercu) return resolveSeuilEmprise(apercu)
  return resolveSeuilEmprise(await lireValeurBrute(true))
}

/** Le réglage STOCKÉ, `null` si la clé n'a jamais été écrite : pour le seul écran admin. */
export const getSeuilEmpriseStored = cache(async (): Promise<unknown | null> => {
  const brut = await lireValeurBrute()
  return brut === null || brut === undefined ? null : brut
})

/** Ce que la base dit de l'emprise (D6-3). */
export interface EtatEmprise {
  /** Une zone `EMPRISE` est publiée dans `diffusion.zonage_zone`. */
  publiee: boolean
  /** La colonne `part_emprise` existe (couche construite depuis la story). */
  partsCalculees: boolean
  /** La lecture a échoué pour une autre cause qu'une relation absente : l'état est inconnu, pas absent. */
  indeterminee?: boolean
}

export const ETAT_EMPRISE_ABSENTE: EtatEmprise = { publiee: false, partsCalculees: false }

export const SQL_ETAT_EMPRISE = `SELECT
    EXISTS (SELECT 1 FROM pg_attribute a
             WHERE a.attrelid = to_regclass($1) AND a.attname = 'part_emprise' AND NOT a.attisdropped) AS parts,
    EXISTS (SELECT 1 FROM ${diffusion('zonage_zone')} z WHERE z.code_source = $2) AS publiee`

/**
 * L'état de l'emprise, en une requête, caché `TTL_MS`. Fail-open à « aucune emprise » sur toute
 * erreur (relation absente sur une instance sans zonage, base indisponible) : aucun filtre.
 */
export async function lireEtatEmprise(): Promise<EtatEmprise> {
  const now = Date.now()
  if (memoire.etatCache && memoire.etatCache.expiry > now) return memoire.etatCache.value
  let value = ETAT_EMPRISE_ABSENTE
  try {
    const { rows } = await pool.query(SQL_ETAT_EMPRISE, [diffusion('zonage_zone'), TYPE_EMPRISE.code_source])
    value = { publiee: rows[0]?.publiee === true, partsCalculees: rows[0]?.parts === true }
  } catch (error) {
    const code = (error as { code?: string }).code
    if (!code || !PG_UNDEFINED.has(code)) {
      console.error('État de l’emprise illisible, aucun filtre de zones :', error)
      // Panne transitoire (pool saturé, socket morte) : jamais mise en cache, et la réponse non filtrée
      // ne doit pas partir au CDN sous l'URL filtrée.
      return { ...ETAT_EMPRISE_ABSENTE, indeterminee: true }
    }
    value = ETAT_EMPRISE_ABSENTE
  }
  memoire.etatCache = { value, expiry: now + TTL_MS }
  return value
}

/** Le filtre est-il actif pour cette base ? (emprise publiée ET parts calculées) */
export const filtreEmpriseActif = (etat: EtatEmprise): boolean => etat.publiee && etat.partsCalculees

/**
 * L'empreinte que la page d'accueil passe à ses loaders, ou `null` quand le filtre est inactif
 * (les loaders n'ajoutent alors aucun paramètre : URLs et entrées de cache d'avant la story).
 */
export async function empreinteAccueil(apercu?: unknown): Promise<string | null> {
  const etat = await lireEtatEmprise()
  if (!filtreEmpriseActif(etat)) return null
  return empreinteSeuilEmprise(await getSeuilEmprise(apercu))
}

/** Le filtre résolu d'une requête de l'accueil, ou `null` (aucun filtre). */
export interface FiltreAccueil {
  reglage: SeuilEmprise
  /** L'empreinte de l'URL diffère du réglage effectif, même relu : réponse `private, no-store` (D6-7). */
  enRetard: boolean
}

/**
 * Le filtre d'une requête : actif seulement avec `?accueil=1` ET une emprise publiée avec ses parts.
 * L'empreinte `?se=` de l'URL n'est jamais crue pour filtrer : si elle diffère du réglage relu,
 * le réglage est relu sans cache, puis la réponse sort du cache partagé si l'écart demeure.
 */
export async function resoudreFiltreAccueil(params: URLSearchParams, apercu?: unknown): Promise<FiltreAccueil | null> {
  if (params.get('accueil') !== '1') return null
  // Une empreinte mal formée n'est pas une empreinte : pas de relecture du réglage sans cache pour elle.
  const forme = params.get('se')
  if (forme !== null && !/^[0-9a-z]{1,32}$/.test(forme)) return null
  if (!filtreEmpriseActif(await lireEtatEmprise())) return null
  const demandee = params.get('se')
  let reglage = await getSeuilEmprise(apercu)
  if (demandee === empreinteSeuilEmprise(reglage)) return { reglage, enRetard: false }
  reglage = await getSeuilEmpriseFrais(apercu)
  return { reglage, enRetard: demandee !== empreinteSeuilEmprise(reglage) }
}

/**
 * Le filtre de l'accueil hors d'une requête de l'accueil (la page d'une zone, story
 * `backlog-zones-vides-2-communes`, AC8) : le réglage effectif quand l'emprise est publiée avec ses
 * parts, `null` sinon. La valeur prévisualisée passe en argument.
 */
export async function filtreAccueilCourant(apercu?: unknown): Promise<FiltreAccueil | null> {
  if (!filtreEmpriseActif(await lireEtatEmprise())) return null
  return { reglage: await getSeuilEmprise(apercu), enRetard: false }
}

/**
 * Le point d'entrée des routes de l'accueil : le filtre de la requête, et si la réponse doit sortir
 * du cache partagé (aperçu du bac à sable, ou empreinte de l'URL en retard sur le réglage, D6-7).
 * Sans `?accueil=1`, rien n'est lu, pas même l'en-tête de l'aperçu : la réponse est celle d'avant
 * la story, avec son régime de cache.
 *
 * ⚠️ Une route qui l'appelle passe `horsCachePartage` à `entetesSelonPreview` (garde
 * `previewCacheCablage`).
 */
export async function filtreAccueilDeRequete(
  params: URLSearchParams,
): Promise<{ filtre: FiltreAccueil | null; horsCachePartage: boolean }> {
  if (params.get('accueil') !== '1') return { filtre: null, horsCachePartage: false }
  const filtre = await resoudreFiltreAccueil(params, await getSeuilEmprisePrevisualise())
  if (!filtre) return { filtre: null, horsCachePartage: (await lireEtatEmprise()).indeterminee === true }
  return { filtre, horsCachePartage: filtre.enRetard || (await requetePorteUnPreview()) }
}

/**
 * Fragment SQL à coller après une condition d'un `WHERE` déjà ouvert : cache les zones que le
 * réglage cache (D6-2). Sans filtre : `clause` et `params` VIDES, SQL identique octet pour octet.
 *
 * Ne cache que sur une ligne publiée qui le dit : une zone sans ligne dans `diffusion.zonage_zone`
 * (génération en cours de bascule, code de VM différent du code publié) reste montrée. La zone se
 * joint par son identité (code source du type, code ; D1-3), jamais par `id_zone`.
 *
 * @param colonneCode expression SQL du code de la zone chez l'appelant (`g.area_code`, `code`) :
 *        constante serveur du call-site, jamais une valeur HTTP.
 * @param numeroParam numéro du prochain `$N` libre chez l'appelant.
 * @param type `id_type` du type servi (clé des exceptions).
 * @param codeSource code source du type (`config.areaTypeCode`).
 */
export function sqlFiltreEmprise(
  filtre: FiltreAccueil | null,
  colonneCode: string,
  numeroParam: number,
  type: string,
  codeSource: string,
): { clause: string; params: Array<string | number | string[]> } {
  if (!filtre) return { clause: '', params: [] }
  const { toujours, jamais } = exceptionsDuType(filtre.reglage, type)
  const [pJ, pT, pC, pS] = [numeroParam, numeroParam + 1, numeroParam + 2, numeroParam + 3]
  const clause =
    ` AND NOT (${colonneCode} = ANY($${pJ}::text[]))` +
    ` AND (${colonneCode} = ANY($${pT}::text[]) OR NOT EXISTS (SELECT 1 FROM ${diffusion('zonage_zone')} ze` +
    ` WHERE ze.code_source = $${pC} AND ze.code = ${colonneCode} AND ze.part_emprise IS NOT NULL` +
    ` AND NOT (ze.part_emprise > 0 AND ze.part_emprise * 100 >= $${pS}::int)))`
  return { clause, params: [jamais, toujours, codeSource, filtre.reglage.seuil_pct] }
}

/**
 * Le même filtre quand l'accueil montre aussi les zones sans observation (`zones_affichees =
 * referentiel`, story `backlog-zones-vides-2-communes`). Une zone sans observation n'a pas de ligne
 * dans `diffusion.zonage_zone` : sa part se lit dans `diffusion.zonage_part_hors_liens` (DZV-1).
 *
 * Règle, après les exceptions : la zone est montrée si l'une de ses lignes (publiée, ou hors liens)
 * la montre, part inconnue comprise ; **une zone sans aucune ligne est cachée** (hors de la boîte
 * de l'emprise). C'est l'écart à `sqlFiltreEmprise`, où une zone sans ligne reste montrée : ici la
 * liste porte tout le référentiel, et « sans ligne » y veut dire « hors du territoire ».
 *
 * `observee` : expression SQL (constante serveur) « la zone porte des données publiques ». Une zone
 * observée garde la règle de `sqlFiltreEmprise` (sans ligne, montrée) : le durcissement ne vaut que
 * pour les zones vides, sinon une commune observée sans ligne publiée disparaîtrait en `referentiel`
 * et resterait visible en `observees`. Absente, toute zone suit la règle des zones vides.
 *
 * Mêmes autres arguments et paramètres que `sqlFiltreEmprise`. Sans filtre : clause vide.
 */
export function sqlFiltreEmpriseAvecVides(
  filtre: FiltreAccueil | null,
  colonneCode: string,
  numeroParam: number,
  type: string,
  codeSource: string,
  observee?: string,
): { clause: string; params: Array<string | number | string[]> } {
  if (!filtre) return { clause: '', params: [] }
  const { toujours, jamais } = exceptionsDuType(filtre.reglage, type)
  const [pJ, pT, pC, pS] = [numeroParam, numeroParam + 1, numeroParam + 2, numeroParam + 3]
  const regleObservee = observee
    ? ` OR (${observee} AND NOT EXISTS (SELECT 1 FROM ${diffusion('zonage_zone')} ze` +
      ` WHERE ze.code_source = $${pC} AND ze.code = ${colonneCode} AND ze.part_emprise IS NOT NULL` +
      ` AND NOT (ze.part_emprise > 0 AND ze.part_emprise * 100 >= $${pS}::int)))`
    : ''
  const clause =
    ` AND NOT (${colonneCode} = ANY($${pJ}::text[]))` +
    ` AND (${colonneCode} = ANY($${pT}::text[])${regleObservee} OR EXISTS (SELECT 1 FROM (` +
    `SELECT ze.part_emprise FROM ${diffusion('zonage_zone')} ze WHERE ze.code_source = $${pC} AND ze.code = ${colonneCode}` +
    ` UNION ALL SELECT zh.part_emprise FROM ${diffusion('zonage_part_hors_liens')} zh WHERE zh.code_source = $${pC} AND zh.code = ${colonneCode}` +
    `) zp WHERE zp.part_emprise IS NULL OR (zp.part_emprise > 0 AND zp.part_emprise * 100 >= $${pS}::int)))`
  return { clause, params: [jamais, toujours, codeSource, filtre.reglage.seuil_pct] }
}
