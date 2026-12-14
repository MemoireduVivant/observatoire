// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Grain temporel de l'analytics — **`Europe/Paris`, source UNIQUE** (story analytics-3,
 * §Décision 3). Helpers PURS, zéro dépendance : consommables serveur ET client.
 *
 * ⚠️ **Pourquoi un module dédié plutôt qu'un `slice(0, 10)` à chaque call-site.**
 * La journée de comptage vit à DEUX endroits qui doivent basculer au **même instant** :
 *   1. la rotation du sel de `visitor_hash` (`POST /api/track` — le `dayISO` passé à
 *      `visitorHash`, cf. `src/lib/analytics/hash.ts`) ;
 *   2. le `GROUP BY (ts AT TIME ZONE 'Europe/Paris')::date` du rollup quotidien
 *      (`src/lib/analytics/rollup.ts`).
 *
 * Analytics-1 utilisait `new Date().toISOString().slice(0, 10)` = **UTC**. Croisé avec un
 * rollup parisien, le hash tourne à 02 h du matin heure de Paris — **au milieu** d'une
 * journée de rollup : le même visiteur reçoit deux hash le même jour parisien, et le
 * `COUNT(DISTINCT visitor_hash)` le compte **deux fois**. Le chiffre reste plausible, rien
 * ne casse : c'est exactement la faute de véracité qu'on ne voit jamais.
 *
 * ⚠️ Le nom du fuseau est répété **littéralement** dans le SQL du rollup (PostgreSQL ne
 * paramétrise pas un `AT TIME ZONE` inline sans surcoût de lisibilité) : `ANALYTICS_TIMEZONE`
 * est la constante de référence, et `buildRollupUpsertSql` l'interpole depuis ici — jamais
 * une chaîne écrite à la main une deuxième fois.
 */

/** Fuseau de la journée de comptage. Décision produit, pas un réglage tenant. */
export const ANALYTICS_TIMEZONE = 'Europe/Paris'

/**
 * `YYYY-MM-DD` du jour **parisien** contenant `now`.
 *
 * `'en-CA'` est la locale dont le format court EST `YYYY-MM-DD` — c'est le seul moyen
 * portable d'obtenir une date ISO *dans un autre fuseau* sans arithmétique manuelle sur
 * l'offset (qui rate les deux bascules heure d'été / heure d'hiver).
 */
export function jourParis(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ANALYTICS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** `YYYY-MM` du mois **parisien** contenant `now` (mois par défaut de la vitrine). */
export function moisParis(now: Date = new Date()): string {
  return jourParis(now).slice(0, 7)
}
