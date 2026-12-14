// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Grammaire de `target` / `meta` — **SOURCE UNIQUE**, partagée client ↔ serveur
 * (story analytics-3, AC1). Helpers PURS, zéro dépendance (pas de `pool`, pas de `crypto`,
 * pas de React) : consommables par un Client Component comme par une route.
 *
 * ⚠️⚠️ **CE MODULE ET L'ANCRE-TEST `noPiiInTrackPayload.test.ts` BOUGENT ENSEMBLE.** ⚠️⚠️
 * L'ancre-test d'INV-006 décrit ce que le **code du dépôt** a le droit d'ÉMETTRE (analyse
 * statique, allow-list de littéraux/identifiants). Ce module décrit ce que le **serveur** a
 * le droit d'ACCEPTER. Élargir l'un sans l'autre les fait diverger **en silence** : la garde
 * statique reste verte, et l'ingestion laisse entrer par `curl` ce que le dépôt n'a pas le
 * droit d'écrire — ou l'inverse, l'ingestion refuse un `target` qu'un émetteur légitime
 * produit, et la mesure se vide sans qu'aucun test ne rougisse.
 * L'item différé d'analytics-2 l'exige mot pour mot : « les deux doivent bouger ensemble,
 * sinon la garde statique et le serveur divergent en silence ».
 *
 * Historique : `MAX_TARGET_LENGTH`, `SAFE_PATH` et `normalizeTrackedPath` sont **déplacés
 * ici** depuis `src/components/analytics/AnalyticsPageView.tsx` (analytics-2), qui les
 * ré-exporte — aucun call-site tiers ne casse. Ce déplacement est ce qui rend la grammaire
 * applicable à l'ingestion : elle était jusqu'ici prisonnière d'un composant `'use client'`,
 * donc inatteignable depuis `POST /api/track`.
 */
import type { AnalyticsEventType } from '@/lib/analyticsConfigCore'

/**
 * Chemins qui n'entrent JAMAIS dans la mesure.
 *
 * `/admin` n'est pas exclu par confort : la fréquentation est servie au chargé de mission
 * comme argument de renouvellement auprès de son élu. Y compter les visites de
 * l'administrateur lui-même serait un bug de **véracité**, pas de volume.
 * `/acces` est la gate d'accès (pas une page consultée), `/api` n'est jamais rendu.
 *
 * Comparaison par égalité stricte ou préfixe suivi d'un `/`, pour qu'un futur
 * `/administration` ne soit pas exclu par accident.
 *
 * `/embed/*` est volontairement **compté** : une vue d'embed sur le site d'un partenaire est
 * du rayonnement réel (assumé dans le wording de l'écran — micro-ligne dédiée, AC5).
 */
export const EXCLUDED_PREFIXES = ['/admin', '/acces', '/api'] as const

/**
 * Longueur maximale d'un `target`. La plus longue route réelle de l'app
 * (`/territoire/{type}/{code}`, `/taxon/{rang}/{cd_ref}`) tient en ~40 caractères ; 120 laisse
 * dix fois la marge sans jamais laisser entrer un pavé.
 */
export const MAX_TARGET_LENGTH = 120

/** Longueur maximale d'une valeur de `meta` (scalaire). Au-delà : tronquée, jamais rejetée. */
export const MAX_META_VALUE_LENGTH = 60

/**
 * Caractères admis dans un chemin mesuré : ceux d'un segment d'URL déjà encodé. Tout le
 * reste (`<`, `"`, espace, `?`…) sort de la grammaire d'une route de cette app.
 */
export const SAFE_PATH = /^\/[A-Za-z0-9\-._~%/]*$/

/**
 * Grammaire des `target` NON-chemin : `cd_ref`, canal de partage, clé de filtre, clé de stat.
 * Jamais un chemin (pas de `/`), jamais un espace, jamais du HTML, jamais une adresse
 * (`@` absent). Longueur bornée par la même constante que les chemins.
 *
 * ⚠️ La borne est **construite depuis `MAX_TARGET_LENGTH`**, jamais réécrite en littéral :
 * dans un module qui se déclare « source unique de la grammaire », deux bornes indépendantes
 * divergeraient en silence (le test « refuse au-delà de MAX » resterait vert en testant
 * `MAX+1`, encore refusé par un `{1,120}` figé, alors que la vraie borne aurait bougé).
 */
export const SAFE_TOKEN = new RegExp(`^[A-Za-z0-9_:.-]{1,${MAX_TARGET_LENGTH}}$`)

/**
 * Clés autorisées dans `meta`. **Une seule aujourd'hui** : seul `fiche_view` porte un `meta`
 * (`{ rang }`). Le pendant statique est `META_VALUE_ALLOWED` de l'ancre-test INV-006 —
 * ⚠️ ce sont deux listes de natures différentes (ici des CLÉS acceptées à l'ingestion, là-bas
 * des VALEURS-identifiants autorisées au call-site) : elles ne sont pas égales et ne doivent
 * pas être testées comme telles, mais toute évolution de l'une appelle la relecture de l'autre.
 */
export const META_KEY_ALLOWED = ['rang'] as const

export function isTrackablePath(pathname: string | null | undefined): pathname is string {
  if (!pathname) return false
  return !EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'))
}

/**
 * Normalise un chemin en `target` mesurable — ou `null` si ce chemin ne doit RIEN écrire.
 *
 * ⚠️ **Deux fautes de véracité que cette fonction ferme** (trouvées en revue adverse) :
 *
 * 1. **`not-found.tsx` est rendu DANS le RootLayout.** L'émetteur `page_view` s'exécute donc
 *    sur n'importe quelle URL inexistante, et `usePathname()` rend le chemin demandé
 *    **verbatim**. Un balayage de bot (`/wp-login.php`, `/"><img src=x>`, 2 Ko de junk)
 *    écrivait une ligne par requête : cardinalité explosée dans le rollup et — surtout — du
 *    HTML et du texte arbitraire dans une colonne dont INV-006 promet qu'elle ne porte qu'un
 *    « chemin normalisé ». Hors grammaire ⇒ `null` ⇒ aucune émission : une 404 de robot n'est
 *    pas de la fréquentation.
 * 2. **`trailingSlash: true` (`next.config.js`).** Selon l'entrée (SSR direct vs `<Link>`
 *    client, qui pointe des hrefs sans slash), le MÊME écran arrive en `/especes` ou
 *    `/especes/` — deux `target`, donc deux lignes dans un rollup qui groupe par `target`,
 *    donc un chiffre de fréquentation scindé en deux. On coupe le slash final.
 *
 * ⚠️ Depuis analytics-3, cette fonction n'est plus seulement la garde de l'émetteur : elle
 * est aussi appliquée à l'**ingestion** (`isAcceptableTarget` + normalisation dans
 * `POST /api/track`) ⇒ un `curl` ou un bundle JS périmé ne peut plus écrire ce que le client
 * d'aujourd'hui refuse d'émettre.
 */
export function normalizeTrackedPath(pathname: string | null | undefined): string | null {
  if (!isTrackablePath(pathname)) return null
  if (pathname.length > MAX_TARGET_LENGTH) return null
  if (!SAFE_PATH.test(pathname)) return null
  // Slash final retiré, sauf sur la racine (qui EST `/`).
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
}

/**
 * Le `target` reçu est-il dans la grammaire de son `event_type` ? Garde d'**INGESTION**.
 *
 * - `page_view` ⇒ doit être un chemin normalisable (exclusions comprises : un `page_view`
 *   sur `/admin` forgé à la main n'entre pas plus que celui du navigateur d'un admin).
 * - les 4 autres ⇒ `SAFE_TOKEN` (cd_ref, canal de partage, clé de filtre, clé de stat).
 *
 * ⚠️ **`null` ⇒ accepté.** L'ABSENCE de `target` n'est pas une violation de grammaire : il
 * n'y a rien à valider. `page_view` sans target existe depuis analytics-1 et reste légitime.
 * Refuser l'absence transformerait une garde de conformité en perte de données.
 */
export function isAcceptableTarget(
  eventType: AnalyticsEventType,
  target: string | null | undefined,
): boolean {
  if (target === null || target === undefined) return true
  if (typeof target !== 'string') return false
  if (eventType === 'page_view') return normalizeTrackedPath(target) !== null
  return SAFE_TOKEN.test(target)
}

/**
 * Nettoie `meta` : **whitelist de clés**, valeurs scalaires uniquement, chaînes tronquées.
 *
 * ⚠️ Une clé inconnue est **retirée**, l'event n'est PAS rejeté — un event amputé vaut mieux
 * qu'un event perdu : la fréquentation reste juste, seule l'annotation disparaît. C'est
 * l'inverse du traitement de `target`, qui est le sujet même de la ligne (un `target` hors
 * grammaire ne laisse rien de comptable derrière lui).
 *
 * Rend `null` — pas `{}` — quand il ne reste rien : la colonne `meta jsonb` est nullable, et
 * un `{}` stocké ferait croire à une annotation vide plutôt qu'à une absence.
 */
export function sanitizeMeta(meta: unknown): Record<string, unknown> | null {
  if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) return null
  const source = meta as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const key of META_KEY_ALLOWED) {
    const value = source[key]
    if (typeof value === 'string') {
      // ⚠️ Troncature par POINT DE CODE (`Array.from`), pas par unité UTF-16 : un `slice()`
      // brut couperait une paire de substituts en deux, `JSON.stringify` sérialiserait le
      // demi-substitut, et PostgreSQL refuserait l'échappement Unicode invalide en `jsonb` —
      // INSERT en échec, avalé par le fire-and-forget ⇒ **event perdu en silence**, alors que
      // la doctrine de cette fonction est « un event amputé vaut mieux qu'un event perdu ».
      out[key] = Array.from(value).slice(0, MAX_META_VALUE_LENGTH).join('')
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value
    }
    // Tout le reste (objet, tableau, null, undefined, fonction) est écarté : `meta` ne porte
    // que des scalaires — un objet imbriqué est une porte ouverte à du contenu utilisateur.
  }
  return Object.keys(out).length > 0 ? out : null
}
