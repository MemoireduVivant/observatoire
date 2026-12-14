// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecteur SERVEUR de `admin_config['embed_config']` : les sites partenaires autorisés à
 * afficher les graphiques de l'instance (story `backlog-embed-sites-autorises`).
 *
 * Helper **UNIQUE** de lecture de la clé, sur le patron de `perimetreRegnes.ts`. Deux
 * consommateurs : l'écran admin (`getEmbedConfigStored`) et le middleware, qui pose
 * `Content-Security-Policy: frame-ancestors …` sur `/embed/*` (`getEmbedConfig`, chargé par
 * `import()` dynamique sur ce seul chemin).
 *
 * ⚠️ **Server-only** — importe `pool`. L'écran admin importe le noyau pur
 * `embedConfigCore.ts`.
 *
 * ⚠️ **Repli FERMÉ sur toute erreur (D6)** : pool down, `42P01`, JSON illisible ⇒ aucune
 * origine tierce, donc `frame-ancestors 'self'`. L'inverse du repli de `perimetre_regnes`
 * (statu quo ouvert) : ici, ouvrir par défaut serait ouvrir au clickjacking.
 *
 * ⚠️ **Pas de `cache()` React** : le middleware n'est pas un rendu React. Le cache de module
 * suffit, et la promesse en vol est partagée.
 *
 * ⚠️ **Plusieurs copies de ce module, un seul cache par processus** : routes et proxy ont
 * chacun leur copie, mais le cache vit dans l'état du processus, et `invaliderApresEcriture`
 * atteint les deux. Sur un autre processus (second conteneur, fonctions Netlify), il expire par
 * TTL seul : un changement s'applique sous 30 s (AC11), et un partenaire retiré peut encore
 * encadrer pendant 30 s. Assumé, affiché à l'écran et documenté.
 */
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { vm } from '@/lib/dbSchema'
import { resolveEmbedConfig, type EmbedConfig } from '@/lib/embed/embedConfigCore'

/** Clé `admin_config` — jamais recopiée en littéral ailleurs. */
export const EMBED_CONFIG_KEY = 'embed_config'

/** TTL du cache de module : c'est aussi le délai de propagation côté middleware (AC11). */
export const EMBED_CONFIG_TTL_MS = 30_000

const memoire = etatProcessus('embedConfig', () => ({
  cacheValeur: null as { value: unknown; expiry: number } | null,
  enVol: null as Promise<unknown> | null,
  /** Avance à chaque invalidation : une lecture partie avant ne réécrit pas le cache. */
  generation: 0,
}))

/** Vide le cache du processus. Appelé par `invaliderApresEcriture`. */
export function invalidateEmbedConfigCache(): void {
  memoire.generation++
  memoire.cacheValeur = null
  memoire.enVol = null
}

/** Lecture brute, cachée par TTL, une seule requête en vol. Toute erreur ⇒ `null`. */
async function lireValeurBrute(): Promise<unknown> {
  const now = Date.now()
  if (memoire.cacheValeur && memoire.cacheValeur.expiry > now) return memoire.cacheValeur.value
  if (memoire.enVol) return memoire.enVol
  const gen = memoire.generation
  const lecture = (async () => {
    let value: unknown = null
    try {
      const r = await pool.query(`SELECT value FROM ${vm('admin_config')} WHERE key = $1`, [
        EMBED_CONFIG_KEY,
      ])
      value = r.rows.length === 0 ? null : r.rows[0].value
    } catch {
      // Pool down, 42P01, timeout… ⇒ repli fermé (D6), jamais un throw.
      value = null
    }
    // Une invalidation survenue pendant la lecture l'emporte : ne pas réécrire le cache.
    if (gen === memoire.generation) {
      memoire.cacheValeur = { value, expiry: Date.now() + EMBED_CONFIG_TTL_MS }
      memoire.enVol = null
    }
    return value
  })()
  memoire.enVol = lecture
  return lecture
}

/** Valeur RÉSOLUE : celle que le middleware sérialise dans l'en-tête. */
export async function getEmbedConfig(): Promise<EmbedConfig> {
  return resolveEmbedConfig(await lireValeurBrute())
}

/**
 * Valeur STOCKÉE : `null` quand la clé n'a jamais été écrite (ou que la base ne répond
 * pas). Réservée à l'écran admin, comme `getPerimetreRegnesStored`.
 */
export async function getEmbedConfigStored(): Promise<EmbedConfig | null> {
  const brut = await lireValeurBrute()
  if (brut === null || brut === undefined) return null
  return resolveEmbedConfig(brut)
}
