// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau PUR de l'analytics maison (story analytics-1) — types, liste des event types,
 * défaut on/off + coercition. **Zéro dépendance** (pas de `pool`, pas de `crypto`).
 *
 * ⚠️ **Pourquoi ce module existe séparément de `analyticsConfig.ts`.**
 * `analyticsConfig.ts` porte le résolveur serveur (`getAnalyticsEnabled`), donc importe
 * `pool` (`new Pool()` au top-level = side effect). Or le gate on/off vit AUSSI côté
 * CLIENT : le court-circuit de `track.ts` (AC4) et le type `AnalyticsEventType` (consommé
 * par les surfaces émettrices d'analytics-2) ont besoin de la FORME, du DÉFAUT et de
 * l'union des types — jamais du résolveur. Ce module est sans dépendance : un Client
 * Component peut le consommer sans réserve. Même discipline exacte que
 * `betaFlags.ts` (pur) ↔ `betaFeatures.ts` (résolveur `pool`).
 */

/**
 * Les 5 types d'events captés — ensemble **FERMÉ** (palier A : `page_view` / `fiche_view` /
 * `share_click` ; palier B : `filter_apply` / `stat_toggle`). La route pixel rejette
 * (204 sans INSERT) tout `event_type` hors de cette liste ⇒ pas de junk en base.
 */
export const ANALYTICS_EVENT_TYPES = [
  'page_view',
  'fiche_view',
  'share_click',
  'filter_apply',
  'stat_toggle',
] as const

export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number]

/** Garde de type : `x` est-il un `AnalyticsEventType` connu ? (whitelist route + client). */
export function isAnalyticsEventType(x: unknown): x is AnalyticsEventType {
  return typeof x === 'string' && (ANALYTICS_EVENT_TYPES as readonly string[]).includes(x)
}

/** Config on/off tenant — clé `admin_config['analytics_config']`. */
export interface AnalyticsConfig {
  enabled: boolean
}

/**
 * Défaut **OFF** (fail-safe) — appliqué quand la clé est absente, la DB indisponible, ou la
 * valeur illisible. Une instance vierge NE mesure PAS tant que l'admin n'a rien activé
 * (menu « Statistiques » livré en analytics-3). C'est le sens de repli **restrictif**,
 * même discipline qu'`INV-001` / `DEFAULT_BETA_FEATURES` (et l'inverse de `getAppMode`
 * `'dual'` / `getPhotosNcAllowed` `true`) : une mesure ne s'allume jamais par accident sur
 * un hoquet DB.
 */
export const DEFAULT_ANALYTICS_CONFIG: AnalyticsConfig = { enabled: false }

/**
 * Ne garde que le booléen **strict** `enabled`. Un `"true"` (string), un `1`, un objet sont
 * **ignorés** (pas coercés en truthy) ⇒ le flag retombe sur son défaut OFF via le merge.
 * Une valeur non-objet (`null`, string, tableau) ⇒ `{}`. Miroir de `coerceBetaFeatures`.
 */
export function coerceAnalyticsConfig(raw: unknown): Partial<AnalyticsConfig> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const source = raw as Record<string, unknown>
  const out: Partial<AnalyticsConfig> = {}
  if (typeof source.enabled === 'boolean') out.enabled = source.enabled
  return out
}
