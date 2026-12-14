// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-carte-fiche-sans-grille-maille` (D1-D3) : la base sert-elle la grille de mailles
 * des fiches ? Ferme l'item différé `B10-mailles-indisponibles`.
 *
 * Depuis B10, la carte de fiche s'ouvre en « Répartition » (`CARTE_FICHE_DEFAUT`). Sur une base
 * sans mailles `M10` (copie du PNR Livradois-Forez, qui les a abandonnées), la route rend
 * `200 { features: [] }` et la carte reste vide et muette. Le signal est lu ICI, une fois par
 * processus, avant le rendu : ⛔ jamais déduit d'une réponse vide, qui peut être légitime (filtre
 * de période, `cd_refs=[]` de 18-37) et chargerait des points inutiles.
 *
 * Server-only : importe `pool`. Le module pur `grilleMailles.ts` reste sans accès base ; la page
 * passe la valeur à `GrilleMaillesProvider`, et `modeCarteFiche` (`carteFicheDefaut.ts`) en tire
 * le mode.
 *
 * ⚠️ Aucune clé `admin_config` : la base sait, le gestionnaire n'a rien à régler.
 */
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { vm, USE_GEOM_SIMPLIFIED } from '@/lib/dbSchema'
import { sqlGrilleMailleServie } from '@/lib/grilleMailles'
import { PG_UNDEFINED } from '@/lib/pgErrors'

/**
 * D3 : la grille ne bouge que par `psql` ou refresh de VM, jamais par l'application. Une requête
 * `EXISTS` toutes les 5 minutes par processus, pas une par fiche.
 */
const TTL_MS = 5 * 60_000

const memoire = etatProcessus('grilleMaillesServeur', () => ({
  grilleCache: null as { value: boolean; expiry: number } | null,
}))

/** Pour les tests : vide le cache de processus. */
export function viderCacheGrilleMailles(): void {
  memoire.grilleCache = null
}

/**
 * Les deux conditions dont la route des mailles a besoin pour rendre une maille : des lignes dans
 * la VM, et des contours de la grille servie dans `geom_simplified`.
 */
export const SQL_GRILLE_MAILLE_SERVIE = `SELECT
    EXISTS (SELECT 1 FROM ${vm('observatoire_mailles')} LIMIT 1)
    AND EXISTS (SELECT 1 FROM ${vm('geom_simplified')} g WHERE ${sqlGrilleMailleServie('g')} LIMIT 1) AS presente`

/**
 * `true` si la carte de fiche peut dessiner des mailles. `USE_GEOM_SIMPLIFIED=false` ⇒ `false`
 * sans requête. VM ou colonne absente (`42P01`, `42703`) ⇒ `false`. Toute autre erreur ⇒ `true`,
 * le statu quo (D2) : une base injoignable casse la page par ailleurs, la carte n'a pas à changer
 * de mode seule sur une panne. Ce repli n'est pas mis en cache.
 */
export async function grilleMailleServiePresente(): Promise<boolean> {
  if (!USE_GEOM_SIMPLIFIED) return false
  const now = Date.now()
  if (memoire.grilleCache && memoire.grilleCache.expiry > now) return memoire.grilleCache.value
  let value: boolean
  try {
    const r = await pool.query(SQL_GRILLE_MAILLE_SERVIE)
    value = r.rows[0]?.presente === true
  } catch (err) {
    if (!PG_UNDEFINED.has((err as { code?: string })?.code ?? '')) {
      console.error('[grilleMailleServiePresente] lecture impossible, statu quo :', err)
      return true
    }
    value = false
  }
  // `expiry` après l'await : la latence de la requête n'est pas déduite du TTL.
  memoire.grilleCache = { value, expiry: Date.now() + TTL_MS }
  return value
}
