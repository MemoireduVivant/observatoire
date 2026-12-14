// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecteur SERVEUR de la clé `admin_config['zones_affichees']` (story
 * `backlog-zones-vides-1-reglage`, AC2) : l'accueil Territoire montre-t-il aussi les zones sans
 * observation ?
 *
 * Helper UNIQUE de lecture de la clé : aucun autre call-site ne la lit (même discipline que
 * `getPerimetreRegnes`). Server-only : importe `pool`. Un Client Component importe le noyau pur
 * `@/lib/zonesAffichees`.
 *
 * Repli : statu quo `observees` (aucune ligne, valeur illisible, base indisponible). Sur le schéma
 * `mdv`, `observees` sans lire la base : aucune instance vivante n'est en `mdv` (registre
 * `docs/instances/parc.yaml`).
 *
 * Non prévisualisable (décision de la story `backlog-zones-vides-2-communes`) : le cache des
 * géométries de l'accueil sépare les deux modes par `?zv=1`, mais rien ne le demande, et le refus
 * garde la clé hors de l'en-tête de l'aperçu.
 *
 * Story `backlog-zones-vides-2-communes` : `zonesVidesPretes` (la page d'accueil) et
 * `zonesVidesDeRequete` (les routes) disent si l'accueil montre les zones sans observation, avec
 * leurs deux replis vers le statu quo : la table `zones_referentiel` sans ses contours (script non
 * rejoué), et, avec une emprise publiée, la couche construite sans la part des zones hors liens
 * (`diffusion.zonage_part_hors_liens`) : sans elle, les zones vides hors du territoire seraient
 * montrées.
 */
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { DB_SCHEMA, diffusion, vm } from '@/lib/dbSchema'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { filtreEmpriseActif, lireEtatEmprise, type FiltreAccueil } from '@/lib/seuilEmprise'
import { resolveZonesAffichees, typeAvecZonesVides, type ZonesAffichees } from '@/lib/zonesAffichees'

export { ZONES_AFFICHEES_DEFAUT, resolveZonesAffichees, type ZonesAffichees } from '@/lib/zonesAffichees'

/** Clé `admin_config`, jamais recopiée en littéral ailleurs. */
export const ZONES_AFFICHEES_KEY = 'zones_affichees'

/** TTL du cache de module (process), aligné sur `perimetreRegnes.ts`. */
const TTL_MS = 30_000

const memoire = etatProcessus('zonesAfficheesServeur', () => ({
  valeurCache: null as { value: unknown; expiry: number } | null,
  etatCache: null as { value: EtatZonesVides; expiry: number } | null,
}))

/**
 * Invalide le cache de la clé. Appelé par l'écriture de `zones_affichees`
 * (`invaliderApresEcriture`). Portée process-local : une autre instance du serveur reste en retard
 * au plus `TTL_MS`.
 */
export function invalidateZonesAfficheesCache(): void {
  memoire.valeurCache = null
}

/** Lecture directe, sans cache : lève si la base est indisponible. */
async function lireLigne(): Promise<unknown> {
  const r = await pool.query(`SELECT value FROM ${vm('admin_config')} WHERE key = $1`, [ZONES_AFFICHEES_KEY])
  return r.rows.length === 0 ? null : r.rows[0].value
}

async function lireValeurBrute(): Promise<unknown> {
  const now = Date.now()
  if (memoire.valeurCache && memoire.valeurCache.expiry > now) return memoire.valeurCache.value
  try {
    const value = await lireLigne()
    memoire.valeurCache = { value, expiry: now + TTL_MS }
    return value
  } catch {
    // Base indisponible, 42P01 : la valeur est inconnue, le résolveur rend le statu quo.
    // Une erreur n'est jamais mise en cache : elle ne doit pas passer pour « clé absente ».
    return null
  }
}

/** Le réglage RÉSOLU : base > défaut ; `observees` sur le schéma `mdv`. */
export async function getZonesAffichees(): Promise<ZonesAffichees> {
  if (DB_SCHEMA !== 'web') return resolveZonesAffichees(null)
  return resolveZonesAffichees(await lireValeurBrute())
}

/** Ce que la base dit des objets dont les zones vides ont besoin. */
export interface EtatZonesVides {
  /** `zones_referentiel` porte ses contours simplifiés (script rejoué depuis la story 2). */
  contours: boolean
  /**
   * … ceux des sept types historiques, et `touche_commune` des mailles (script rejoué depuis la
   * story `backlog-zones-vides-3-autres-types`). La colonne est le témoin du script : rejoué par la
   * story 2 seule, la table n'a que les contours des communes.
   */
  contoursTousTypes: boolean
  /** `diffusion.zonage_part_hors_liens` existe (couche construite depuis la story 2). */
  partsHorsLiens: boolean
}

const ETAT_ZONES_VIDES_ABSENT: EtatZonesVides = { contours: false, contoursTousTypes: false, partsHorsLiens: false }

/** Pour les tests : vide les caches de module. */
export function viderCachesZonesAffichees(): void {
  memoire.valeurCache = null
  memoire.etatCache = null
}

export const SQL_ETAT_ZONES_VIDES = `SELECT
    EXISTS (SELECT 1 FROM pg_attribute a
             WHERE a.attrelid = to_regclass($1) AND a.attname = 'geometry_json' AND NOT a.attisdropped) AS contours,
    EXISTS (SELECT 1 FROM pg_attribute a
             WHERE a.attrelid = to_regclass($1) AND a.attname = 'touche_commune' AND NOT a.attisdropped) AS contours_tous_types,
    to_regclass($2) IS NOT NULL AS parts_hors_liens`

/**
 * L'état, en une requête, caché `TTL_MS`. Une erreur n'est jamais mise en cache et vaut « absent » :
 * le statu quo, sans 500.
 */
export async function lireEtatZonesVides(): Promise<EtatZonesVides> {
  const now = Date.now()
  if (memoire.etatCache && memoire.etatCache.expiry > now) return memoire.etatCache.value
  try {
    const { rows } = await pool.query(SQL_ETAT_ZONES_VIDES, [vm('zones_referentiel'), diffusion('zonage_part_hors_liens')])
    const value = {
      contours: rows[0]?.contours === true,
      contoursTousTypes: rows[0]?.contours_tous_types === true,
      partsHorsLiens: rows[0]?.parts_hors_liens === true,
    }
    memoire.etatCache = { value, expiry: now + TTL_MS }
    return value
  } catch (error) {
    const code = (error as { code?: string }).code
    if (!code || !PG_UNDEFINED.has(code)) console.error('État des zones vides illisible, statu quo :', error)
    return ETAT_ZONES_VIDES_ABSENT
  }
}

/**
 * L'accueil montre-t-il les zones sans observation ? Réglage `referentiel`, contours présents, et,
 * avec une emprise publiée, ses parts ET celles des zones hors liens. Toute autre combinaison, et
 * un état d'emprise illisible : le statu quo. Le type n'entre pas ici (`typeAvecZonesVides`).
 */
export async function zonesVidesPretes(): Promise<boolean> {
  if ((await getZonesAffichees()).mode !== 'referentiel') return false
  if (!(await lireEtatZonesVides()).contours) return false
  const emprise = await lireEtatEmprise()
  if (emprise.indeterminee) return false
  if (emprise.publiee && !(emprise.partsCalculees && (await lireEtatZonesVides()).partsHorsLiens)) return false
  return true
}

/**
 * Les contours du type sont-ils dans `zones_referentiel` ? Les communes depuis la story 2, les
 * autres types depuis la story `backlog-zones-vides-3-autres-types`. Server-only.
 */
export async function contoursDuTypePrets(type: string): Promise<boolean> {
  if (!typeAvecZonesVides(type)) return false
  const etat = await lireEtatZonesVides()
  return type === 'com' ? etat.contours : etat.contours && etat.contoursTousTypes
}

/**
 * Le point d'entrée des routes de l'accueil. Sans `?accueil=1`, ou pour un type que l'accueil ne
 * sait pas montrer vide, rien n'est lu : la réponse est celle d'avant la story. Un type dont les
 * contours manquent (script de la story 2 seule) : le statu quo, hors du cache partagé si l'URL
 * dit `zv=1`. La route ne croit
 * pas `?zv=1` : elle relit le réglage, et sort du cache partagé quand l'URL dit autre chose (une
 * page servie avant le changement de réglage), comme pour l'empreinte `se` (D6-7).
 */
export async function zonesVidesDeRequete(
  params: URLSearchParams,
  type: string,
  filtre: FiltreAccueil | null,
): Promise<{ actif: boolean; horsCachePartage: boolean }> {
  if (params.get('accueil') !== '1' || !typeAvecZonesVides(type)) return { actif: false, horsCachePartage: false }
  const actif = (await zonesVidesPretes()) && (await contoursDuTypePrets(type))
  // Fail-closed : une emprise publiée sans filtre résolu (`?se=` mal formé) servirait tout le
  // référentiel, hors du territoire compris. Le statu quo, hors du cache partagé.
  if (actif && !filtre && filtreEmpriseActif(await lireEtatEmprise())) return { actif: false, horsCachePartage: true }
  return { actif, horsCachePartage: actif !== (params.get('zv') === '1') }
}

/**
 * Le réglage STOCKÉ, `null` si la clé n'a jamais été écrite : pour le seul écran admin.
 * Lu SANS cache et sans repli : une valeur périmée à côté d'un jeton de version frais laisserait
 * écraser un réglage sans 409, et une base en panne ne doit pas s'afficher comme « jamais écrit ».
 */
export async function getZonesAfficheesStored(): Promise<unknown | null> {
  const brut = await lireLigne()
  return brut === null || brut === undefined ? null : brut
}
