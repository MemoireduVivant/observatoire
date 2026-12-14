// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Résolveur SERVEUR du périmètre taxonomique d'instance (story
 * `backlog-perimetre-regnes-admin`) — quels RÈGNES l'observatoire expose.
 *
 * Helper **UNIQUE** de lecture de `admin_config['perimetre_regnes']` : aucun
 * autre call-site ne lit cette clé, même discipline que `getAppMode()`,
 * `resolveBetaFeatures()` et `getDefaultWorld()`.
 *
 * ⚠️ **Server-only** — importe `pool`. Un Client Component (l'écran admin)
 * importe `@/lib/perimetreRegnesCore` (noyau pur : type, défaut, prédicats,
 * fragments SQL), réexporté ci-dessous pour que ce module reste le point
 * d'entrée unique côté serveur. Même partition que `betaFlags` / `betaFeatures`.
 *
 * ⚠️ **`fail-open` = « ne throw jamais », repli sur le STATU QUO (tout passe)** :
 * pool down, `42P01` (table admin absente sur une instance non provisionnée),
 * JSON illisible ⇒ périmètre LIBRE. C'est l'inverse du repli de
 * `resolveBetaFeatures` (OFF) et ce n'est pas un oubli : un hoquet DB ne doit
 * jamais faire disparaître des données publiques d'un observatoire.
 *
 * ⚠️ **Deux lectures distinctes, comme `default_world`** :
 *   - `getPerimetreRegnes(apercu)` — valeur RÉSOLUE, pour filtrer (tous les call-sites),
 *     la valeur prévisualisée par le bac à sable en argument (story `backlog-admin-04b`) ;
 *   - `getPerimetreRegnesStored()` — valeur STOCKÉE brute (`null` si la clé n'a
 *     jamais été écrite), pour le seul écran admin, qui doit distinguer « le
 *     tenant a choisi tous les règnes » de « le tenant n'a jamais rien réglé ».
 *
 * ⚠️ **Ce résolveur ne couvre PAS les VMs pré-agrégées sans colonne `regne`**
 * (`home_global_stats`, `territoire_stats_summary`, `home_commune_stats`) : leur
 * grain ne porte pas le règne, donc aucun filtre runtime ne peut s'y appliquer.
 * Leurs compteurs restent ceux de la base entière jusqu'au prochain refresh —
 * écart assumé et documenté dans la story, PAS un oubli de câblage.
 */
import { SQL_SOMME_OBS_CATALOGUE } from '@/lib/fiches/comptageObsDistinctes'
import { cache } from 'react'
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { vm } from '@/lib/dbSchema'
import {
  PERIMETRE_REGNES_DEFAUT,
  resolvePerimetreRegnes,
  type PerimetreRegnes,
  type RegnePresent,
} from '@/lib/perimetreRegnesCore'

// Noyau PUR réexporté — les call-sites serveur n'importent que ce module.
export {
  PERIMETRE_REGNES_DEFAUT,
  resolvePerimetreRegnes,
  estPerimetreRestreint,
  estRegneInclus,
  sqlFiltreRegne,
  sqlPerimetreRegne,
  type PerimetreRegnes,
  type RegnePresent,
} from '@/lib/perimetreRegnesCore'

/** Clé `admin_config` — jamais recopiée en littéral ailleurs. */
export const PERIMETRE_REGNES_KEY = 'perimetre_regnes'

/** TTL du cache module-level (process) — aligné sur `APP_MODE_TTL_MS`. */
const PERIMETRE_REGNES_TTL_MS = 30_000

const memoire = etatProcessus('perimetreRegnes', () => ({
  perimetreCache: null as { value: unknown; expiry: number } | null,
}))

/**
 * Invalide le cache module-level. Appelé par le POST `/api/admin/config` quand
 * `perimetre_regnes` est écrit, à côté des invalidations existantes.
 *
 * ⚠️ Portée **process-local** — même staleness bornée (≤ TTL) que
 * `invalidateAppModeCache` sur un déploiement multi-instances (lambdas Netlify,
 * plusieurs containers Coolify). Assumé : un périmètre se règle une fois.
 */
export function invalidatePerimetreRegnesCache(): void {
  memoire.perimetreCache = null
}

/** Lecture DB brute (valeur JSON telle quelle), cachée par TTL. Fail-open ⇒ `null`. */
async function lireValeurBrute(): Promise<unknown> {
  const now = Date.now()
  if (memoire.perimetreCache && memoire.perimetreCache.expiry > now) return memoire.perimetreCache.value
  let value: unknown = null
  try {
    const r = await pool.query(`SELECT value FROM ${vm('admin_config')} WHERE key = $1`, [
      PERIMETRE_REGNES_KEY,
    ])
    value = r.rows.length === 0 ? null : r.rows[0].value
  } catch {
    // Pool down, 42P01, timeout… ⇒ statu quo (périmètre libre), jamais un throw.
    value = null
  }
  memoire.perimetreCache = { value, expiry: now + PERIMETRE_REGNES_TTL_MS }
  return value
}

/**
 * Périmètre RÉSOLU — la valeur que tout filtre doit consommer.
 * Wrappé `cache()` React (dédup par requête) au-dessus du cache TTL process.
 *
 * Priorité : **preview > base > défaut** (story `backlog-admin-04b`, S3-B3).
 *
 * ⛔ `apercu` est la valeur prévisualisée par le lien du bac à sable, tirée de
 * `getPerimetrePrevisualise()` (`@/lib/adminConfigEffective`) par l'appelant. Elle arrive EN
 * ARGUMENT et sort AVANT le cache de module, sans jamais y entrer : lire le header ici ferait
 * servir le périmètre d'un prospect à tous les visiteurs du process pendant 30 s (garde AC5ter de
 * `previewCablage.test.ts`). `null` / absent ⇒ la base décide. `{ regnes: [] }` est une vraie
 * valeur (« aucun filtre ») et l'emporte sur une base restreinte.
 *
 * ⚠️ Tout appelant d'une surface publique passe l'argument : la garde
 * `perimetreRegnesCablage.test.ts` rougit sur un appel nu. Seul l'admin, où le middleware efface
 * le header de preview, appelle sans (valve motivée).
 */
export const getPerimetreRegnes = cache(
  async (apercu?: PerimetreRegnes | null): Promise<PerimetreRegnes> => {
    if (apercu) return resolvePerimetreRegnes(apercu)
    return resolvePerimetreRegnes(await lireValeurBrute())
  }
)

/**
 * Périmètre STOCKÉ — `null` quand la clé n'a jamais été écrite. Réservé à
 * l'écran admin : il doit pouvoir dire « aucun réglage » plutôt que d'afficher
 * un choix que le tenant n'a pas fait (même raison que `getDefaultWorldStored`).
 */
export const getPerimetreRegnesStored = cache(async (): Promise<PerimetreRegnes | null> => {
  const brut = await lireValeurBrute()
  if (brut === null || brut === undefined) return null
  return resolvePerimetreRegnes(brut)
})

/**
 * Règnes réellement présents dans la base de CETTE instance, du plus volumineux
 * au plus petit — pour que l'écran admin propose des cases à cocher tirées de la
 * base, jamais une liste de règnes codée en dur (le produit est générique : une
 * instance flore doit voir ses règnes à elle).
 *
 * Montrer les volumes AVANT de couper est délibéré : c'est la différence entre
 * « décocher Plantae » et « décocher 2 espèces / 12 observations ».
 *
 * Lit la VM catalogue (~9,5 k lignes, lookup rapide) et retombe sur
 * `observatoire_commune` si elle est absente (instance mdv non provisionnée).
 * Fail-open ⇒ `[]` : l'écran affiche alors « périmètre non déterminable » plutôt
 * que de casser la page d'accueil admin.
 *
 * ⚠️ `nbEspeces` compte `cd_ref_sp` (INV-004 / ADR-20-04), jamais `cd_ref` : sans
 * ça le chiffre montré à l'admin serait celui, sur-compté, que la story
 * `backlog-comptage-especes-rangs-supra` a précisément corrigé.
 */
export async function getRegnesPresents(): Promise<RegnePresent[]> {
  // Lot comptage (D8) — le volume montré à l'admin avant un décochage est en observations
  // DISTINCTES sur le catalogue ; le repli live (instance sans la VM) reste au grain zone.
  const projection = (somme: string) => `
      COALESCE(NULLIF(regne, ''), '') AS regne,
      COUNT(DISTINCT cd_ref)::int     AS nb_taxons,
      COUNT(DISTINCT cd_ref_sp)::int  AS nb_especes,
      ${somme}::bigint AS nb_obs`
  const requetes = [
    `SELECT ${projection(SQL_SOMME_OBS_CATALOGUE)} FROM ${vm('observatoire_especes_catalogue')} GROUP BY 1 ORDER BY 4 DESC`,
    `SELECT ${projection('COALESCE(SUM(nb_obs), 0)')} FROM ${vm('observatoire_commune')} GROUP BY 1 ORDER BY 4 DESC`,
  ]
  for (const sql of requetes) {
    try {
      const r = await pool.query<{
        regne: string
        nb_taxons: number
        nb_especes: number
        nb_obs: string
      }>(sql)
      return r.rows.map((row) => ({
        regne: row.regne,
        nbTaxons: Number(row.nb_taxons),
        nbEspeces: Number(row.nb_especes),
        nbObs: Number(row.nb_obs),
      }))
    } catch {
      // VM absente / colonne manquante → on tente la source suivante.
    }
  }
  return []
}

/** Le défaut, réexporté pour les appelants qui n'ont pas d'accès DB (tests, E2E). */
export const PERIMETRE_LIBRE = PERIMETRE_REGNES_DEFAUT
