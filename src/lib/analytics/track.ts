// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Client d'émission d'events analytics (story analytics-1, AC4). **Module client.**
 *
 * `track(eventType, { target?, meta? })` envoie l'event via `navigator.sendBeacon` —
 * **zéro `fetch` bloquant, zéro impact TTI** : le beacon part en arrière-plan, la navigation
 * n'attend jamais. Livré ICI (analytics-1) mais consommé par les surfaces d'analytics-2 ; ce
 * module ne câble rien de lui-même.
 *
 * No-op **silencieux** (jamais d'exception levée) si :
 *   - `navigator`/`sendBeacon` indisponible (SSR, très vieux navigateur) ;
 *   - le court-circuit client dit explicitement OFF (voir ci-dessous) ;
 *   - la sérialisation ou l'envoi échoue.
 *
 * ⚠️ Le court-circuit client est une **OPTIMISATION, PAS la sécurité**. L'autorité du on/off
 * est le SERVEUR (`/api/track` no-op en OFF, AC2). Ici on ne coupe que si l'hôte a
 * explicitement signalé `window.__OBS_ANALYTICS_ENABLED__ === false` ; si le flag est
 * **inconnu** (undefined), on **laisse passer** le beacon — le serveur tranchera. Ce flag
 * pourra être posé par le bootstrap admin public (analytics-3, valeur résolue de
 * `analytics_config.enabled` via `PUBLIC_CONFIG_KEYS`) ; tant qu'il ne l'est pas, l'absence
 * de court-circuit est le comportement voulu (optimisation opportuniste).
 */
import type { AnalyticsEventType } from '@/lib/analyticsConfigCore'

declare global {
  interface Window {
    /** Hint on/off OPTIONNEL posé par l'hôte. `false` = ne pas émettre ; absent = laisser passer. */
    __OBS_ANALYTICS_ENABLED__?: boolean
  }
}

// INV-006 (énoncé canonique: docs/invariants/README.md) — @invariant:INV-006
// `target` et `meta` sont un VOCABULAIRE FERMÉ (clé de filtre, cd_ref, chemin normalisé,
// type de partage). Jamais une URL de partage (`?meta=` porte du texte rédigé par
// l'utilisateur), jamais de HTML, jamais un identifiant nominatif.
// ⚠️ Cette fonction ne VALIDE rien : elle sérialise ce qu'on lui donne (et `/api/track` non
// plus). L'invariant est tenu par l'analyse statique des call-sites — ancre-test
// `src/lib/analytics/__tests__/noPiiInTrackPayload.test.ts`, qui exige de tout `target`/`meta`
// qu'il soit un littéral ou un identifiant whitelisté (allow-list, pas deny-list).
export function track(
  eventType: AnalyticsEventType,
  payload?: { target?: string; meta?: Record<string, unknown> },
): void {
  // SSR / vieux navigateur : pas de sendBeacon ⇒ no-op (jamais d'exception).
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return

  // Court-circuit client OPTIONNEL : seulement si l'hôte a dit OFF explicitement. Inconnu ⇒
  // laisse passer (le serveur reste l'autorité — AC4).
  if (typeof window !== 'undefined' && window.__OBS_ANALYTICS_ENABLED__ === false) return

  try {
    const body = JSON.stringify({
      event_type: eventType,
      ...(payload?.target !== undefined ? { target: payload.target } : {}),
      ...(payload?.meta !== undefined ? { meta: payload.meta } : {}),
    })
    // preview-fetch-exempt: `/api/track` ne lit AUCUNE configuration admin, et la mesure
    // d'audience n'a aucune raison de distinguer un visiteur de démonstration d'un autre
    // (BAS-2, D10). `analytics_config` est par ailleurs **refusée** au preview par BAS-5, et
    // pour une raison qui vaut ici : un lien ne doit pas pouvoir peser sur une table SANS purge
    // servie par une route SANS limite de débit.
    navigator.sendBeacon('/api/track/', new Blob([body], { type: 'application/json' }))
  } catch {
    // Sérialisation impossible (meta circulaire) ou sendBeacon en échec ⇒ no-op silencieux.
  }
}
