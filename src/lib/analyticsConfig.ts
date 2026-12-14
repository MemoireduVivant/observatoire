// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Résolveur serveur du on/off analytics (story analytics-1, AC5). **Helper UNIQUE** de
 * lecture de `admin_config['analytics_config']` — aucun autre call-site ne lit cette clé
 * directement (même discipline que `resolveBetaFeatures` / `getAppMode`).
 *
 * Contrats clés :
 *   - **défaut OFF** : sans ligne DB, sans valeur lisible ⇒ `enabled = false`. Une instance
 *     vierge ne mesure jamais tant que l'admin n'a rien activé (analytics-3).
 *   - **fail-safe = « ne throw jamais », repli OFF** : toute erreur (pool down, `42P01`
 *     table admin absente, valeur illisible, `enabled` non-booléen) retourne le défaut OFF
 *     — SANS throw. Même mécanique qu'`INV-001` (`fetchBetaFeaturesFromDb`), et surtout
 *     **même sens de repli restrictif** : un repli permissif (ON) exposerait la mesure sur
 *     un simple hoquet DB — l'inverse de `getAppMode` (`'dual'`) / `getPhotosNcAllowed`
 *     (`true`), qui replient sur le permissif. Ici on veut le contraire.
 *   - **cache 2 étages** (discipline `resolveBetaFeatures`) : `cache()` React (dédup par
 *     requête) wrappe un cache module-level TTL — la route pixel /api/track ne doit pas
 *     faire un SELECT sur les 5 connexions du pool à chaque event. Le POST /api/admin/config
 *     appelle `invalidateAnalyticsConfigCache()` quand `analytics_config` est écrit.
 *
 * ⚠️ **Server-only** — importe `pool` ⇒ ne JAMAIS importer depuis un Client Component :
 * utiliser `@/lib/analyticsConfigCore` (noyau pur : types, défaut, coercition).
 * `vm('admin_config')` multi-tenant (jamais `web.admin_config`, INV-003).
 */
import { cache } from 'react'
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { vm } from '@/lib/dbSchema'
import {
  DEFAULT_ANALYTICS_CONFIG,
  coerceAnalyticsConfig,
  type AnalyticsConfig,
} from '@/lib/analyticsConfigCore'

/** Durée de vie du cache module-level (process) — aligné sur `BETA_FEATURES_TTL_MS`. */
const ANALYTICS_CONFIG_TTL_MS = 30_000

// ─── Cache module-level (process) + TTL ──────────────────────────────────────

const memoire = etatProcessus('analyticsConfig', () => ({
  analyticsConfigCache: null as { value: AnalyticsConfig; expiry: number } | null,
}))

/**
 * Invalide le cache module-level (process) de `getAnalyticsConfig()`. Appelé par le POST
 * `/api/admin/config` quand `analytics_config` est écrit, co-localisé avec les invalidations
 * existantes (`invalidateBetaFeaturesCache`, etc.). Portée process-local — staleness bornée
 * (≤ TTL) sur un déploiement multi-instances, assumée : l'analytics s'active rarement.
 */
export function invalidateAnalyticsConfigCache(): void {
  memoire.analyticsConfigCache = null
}

/** Lecture DB brute + merge sur le défaut. Fail-safe ⇒ OFF, jamais un throw. */
async function fetchAnalyticsConfigFromDb(): Promise<AnalyticsConfig> {
  try {
    const result = await pool.query(
      `SELECT value FROM ${vm('admin_config')} WHERE key = $1`,
      ['analytics_config'],
    )
    // Clé absente → OFF (instance vierge : cas nominal).
    if (result.rows.length === 0) return { ...DEFAULT_ANALYTICS_CONFIG }
    return { ...DEFAULT_ANALYTICS_CONFIG, ...coerceAnalyticsConfig(result.rows[0].value) }
  } catch {
    // Fail-safe OFF (même discipline qu'INV-001) : pool down, 42P01, timeout… → OFF, jamais
    // un throw. Repli RESTRICTIF (jamais ON) : ne pas exposer la mesure sur un hoquet DB.
    return { ...DEFAULT_ANALYTICS_CONFIG }
  }
}

/**
 * Résout la config analytics (`{ enabled }`). Helper UNIQUE — `cache()` React (dédup par
 * requête) au-dessus d'un cache module-level TTL (30 s).
 */
export const getAnalyticsConfig = cache(async (): Promise<AnalyticsConfig> => {
  const now = Date.now()
  if (memoire.analyticsConfigCache && memoire.analyticsConfigCache.expiry > now) {
    return memoire.analyticsConfigCache.value
  }
  const value = await fetchAnalyticsConfigFromDb()
  memoire.analyticsConfigCache = { value, expiry: now + ANALYTICS_CONFIG_TTL_MS }
  return value
})

/** Raccourci booléen consommé par la route pixel (gate on/off authoritatif serveur). */
export async function getAnalyticsEnabled(): Promise<boolean> {
  return (await getAnalyticsConfig()).enabled
}
