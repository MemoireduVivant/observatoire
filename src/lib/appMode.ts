// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helpers du mode d'application (story 12-1, fondation Epic 12).
 *
 * `getAppMode()` est le **helper unique** de lecture du mode (même discipline que
 * `vm()` : aucun autre call-site ne lit `admin_config['app_mode']` directement).
 *
 * Contrats clés (AC1/AC2) :
 *   - **fail-open `'dual'`** : toute erreur DB (pool down, `42P01`, timeout) ou
 *     valeur illisible/inconnue retourne `'dual'` SANS throw — la CI E2E sans DB
 *     reste verte (preuve du fail-open) et aucune page ne casse.
 *   - **clé absente → `'dual'`** (INV-E : rétrocompat, aucune instance existante
 *     ne change de comportement au déploiement).
 *   - **override env `APP_MODE`** (whitelist 3 valeurs) : court-circuite la DB
 *     (instance figée + projet Playwright dédié garde-mode, cf. W-5).
 *   - **cache 2 étages cohérents** : `cache()` React (dédup par requête) wrappe un
 *     cache module-level TTL ; le POST `/api/admin/config` qui écrit `app_mode`
 *     appelle `invalidateAppModeCache()` (co-localisé avec le `revalidateTag`
 *     existant) — pas d'attente du TTL pour l'admin lui-même (A-2).
 *
 * L'année de début (`features.default_year_start`) ne se lit plus ici : les fiches la
 * tirent de la configuration effective par `normaliserAnneeDebut` (`src/lib/anneeDebut.ts`,
 * story backlog-admin-03), pour qu'un `?preview=` l'atteigne sans entrer dans un cache de
 * module.
 *
 * Server-only — `vm('admin_config')` multi-tenant (jamais `web.admin_config`).
 */
import { cache } from 'react'
import { redirect } from 'next/navigation'
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { vm } from '@/lib/dbSchema'
import { isAppMode, isMonde, homeFor } from '@/lib/appModeCore'
import type { AppMode, Monde } from '@/lib/appModeCore'
import { avecPreview } from './previewLien'
import { previewParamCourant } from './previewLienServeur'

/**
 * Ré-export intégral du noyau pur (`src/lib/appModeCore.ts` — types, `homeFor`,
 * `landingFor`, whitelists). ⚠️ Ce ré-export est ce qui rend l'extraction INVISIBLE :
 * tous les call-sites serveur historiques continuent d'importer `@/lib/appMode`.
 * Seuls les **Client Components** doivent viser `@/lib/appModeCore` directement (ce
 * fichier-ci importe `pool` ⇒ non bundlable côté navigateur).
 */
export * from '@/lib/appModeCore'

/** Durée de vie du cache module-level (process) — entre 30 et 60 s (AC1). */
const APP_MODE_TTL_MS = 30_000

/** Override env optionnel — `APP_MODE` whitelisté, sinon `null` (valeur invalide ignorée). */
function envAppMode(): AppMode | null {
  const raw = process.env.APP_MODE
  return isAppMode(raw) ? raw : null
}

// ─── Cache module-level (process) + TTL ──────────────────────────────────────

const memoire = etatProcessus('appMode', () => ({
  appModeCache: null as { value: AppMode; expiry: number } | null,
  defaultWorldCache: null as { value: Monde; expiry: number } | null,
}))

/**
 * Invalide le cache module-level (process) de `getAppMode()`. Appelé par le POST
 * `/api/admin/config` quand `app_mode` est écrit, co-localisé avec le
 * `revalidateTag('admin-config')` existant (A-2 — un seul point d'invalidation).
 *
 * ⚠️ Portée : invalidation **process-local**. Le process qui sert le POST voit le
 * changement immédiatement. Sur un déploiement multi-instances/workers (Netlify
 * lambdas, Coolify > 1 container), les autres process servent l'ancienne valeur
 * jusqu'à expiration du TTL (≤ 30 s) — staleness bornée et assumée (le mode change
 * rarement ; `app_mode` est server-only donc hors du cache taggé `admin-config`).
 */
export function invalidateAppModeCache(): void {
  memoire.appModeCache = null
}

/** Lecture DB brute, fail-open `'dual'`. */
async function fetchAppModeFromDb(): Promise<AppMode> {
  try {
    const result = await pool.query(
      `SELECT value FROM ${vm('admin_config')} WHERE key = $1`,
      ['app_mode'],
    )
    if (result.rows.length === 0) return 'dual' // clé absente → dual (INV-E)
    const v = result.rows[0].value as { mode?: unknown } | null
    return isAppMode(v?.mode) ? v!.mode : 'dual' // valeur inconnue/illisible → dual
  } catch {
    // Pool down, 42P01 (table admin absente), timeout… → fail-open dual (AC2).
    return 'dual'
  }
}

/**
 * Lit le mode d'application (`'territoire' | 'espece' | 'dual'`).
 *
 * Helper UNIQUE — wrappé `cache()` React (dédup par requête). À l'intérieur, un
 * cache module-level TTL (30 s) évite de requêter la DB à chaque rendu de page.
 * Ordre : override env `APP_MODE` > valeur prévisualisée > cache module > DB > fail-open `'dual'`.
 *
 * ⛔ **`apercu` est la valeur du bac à sable, passée EN ARGUMENT** (story `backlog-admin-04a`,
 * patron `resolveBetaFeatures(rawOverride?)`). Les appelants la tirent de la porte
 * (`getMondesPrevisualises()`). Ce module ne lit JAMAIS le header : il porte un cache de module
 * partagé par tous les visiteurs, et la valeur d'un prospect y serait servie aux autres pendant
 * 30 s. Elle est donc rendue AVANT le cache, sans jamais y entrer.
 */
export const getAppMode = cache(async (apercu?: AppMode | null): Promise<AppMode> => {
  const override = envAppMode()
  if (override) return override

  if (isAppMode(apercu)) return apercu

  const now = Date.now()
  if (memoire.appModeCache && memoire.appModeCache.expiry > now) return memoire.appModeCache.value

  const value = await fetchAppModeFromDb()
  memoire.appModeCache = { value, expiry: now + APP_MODE_TTL_MS }
  return value
})

// ─── default_world : monde servi par la racine `/` ───────────────────────────
// (story backlog-monde-par-defaut-url-racine)
//
// ⚠️ CLÉ SÉPARÉE de `app_mode`, jamais fusionnée (D1). `app_mode` = *périmètre*
// (quels mondes sont publics, enjeu d'accès) ; `default_world` = *présentation*
// (lequel s'ouvre en premier). Questions orthogonales — même figure que
// `beta_features` vs `share_config`.
//
// ⚠️ CACHE PROPRE — ne JAMAIS partager `memoire.appModeCache` : deux clés DB, deux
// invalidations, deux TTL.

/**
 * Invalide le cache module-level (process) de `getDefaultWorld()`. Appelé par le POST
 * `/api/admin/config` quand `default_world` est écrit.
 *
 * ⚠️ **Piège n°1 de la story** : sans cet appel côté route, l'admin clique et `/` ne
 * bouge pas pendant ≤ 30 s (TTL) — ticket « ça marche pas » garanti.
 *
 * Staleness multi-instances (autres lambdas/containers) : ≤ 30 s, bornée et assumée —
 * rendue inoffensive par D4 (la cible reste toujours un monde *ouvert*).
 */
export function invalidateDefaultWorldCache(): void {
  memoire.defaultWorldCache = null
}

/** Override env optionnel — `APP_DEFAULT_WORLD` whitelisté, sinon `null` (valeur invalide ignorée). */
function envDefaultWorld(): Monde | null {
  const raw = process.env.APP_DEFAULT_WORLD
  return isMonde(raw) ? raw : null
}

/**
 * Lecture DB brute de `default_world.world`.
 *
 * ⚠️ **Résultat DISCRIMINÉ — « lu, rien de stocké » ≠ « pas pu lire ».** Les deux replient
 * bien sur le statu quo côté visiteur, mais ils ne doivent PAS être mémorisés pareil :
 * mettre en cache un repli d'erreur fige l'accueil d'un tenant pendant tout le TTL alors
 * que la DB est déjà revenue (un hoquet de 200 ms ⇒ 30 s de mauvais monde servi).
 * Écraser les deux cas sur `null`, comme le faisait la première version, rendait cette
 * distinction *impossible à faire* en aval — relevé par les trois couches de revue.
 *
 * - `{ ok: true, value: Monde }`  — ligne lue et valeur valide
 * - `{ ok: true, value: null }`   — lecture réussie, mais aucune ligne (ou valeur illisible)
 * - `{ ok: false }`               — la DB n'a pas répondu ; ne RIEN mémoriser
 */
type LectureMonde = { ok: true; value: Monde | null } | { ok: false }

async function fetchDefaultWorldFromDb(): Promise<LectureMonde> {
  try {
    const result = await pool.query(
      `SELECT value FROM ${vm('admin_config')} WHERE key = $1`,
      ['default_world'],
    )
    if (result.rows.length === 0) return { ok: true, value: null } // clé absente → statu quo
    const v = result.rows[0].value as { world?: unknown } | null
    // Valeur inconnue/illisible : la lecture a bien eu lieu, elle ne dit simplement rien.
    return { ok: true, value: isMonde(v?.world) ? v.world : null }
  } catch {
    // ⚠️ FAIL-OPEN D6 — « ne throw JAMAIS », repli sur le STATU QUO.
    // Sens INVERSE de getAppMode (repli 'dual', le permissif) et de getPhotosNcAllowed
    // (repli `true`) : copier leur réflexe ferait basculer l'accueil public d'un tenant
    // sur un simple hoquet DB.
    return { ok: false }
  }
}

/**
 * Monde préféré du tenant pour l'atterrissage de la racine `/`.
 *
 * Helper UNIQUE de lecture (même discipline que `getAppMode`) — aucun autre call-site
 * ne lit `admin_config['default_world']`. Ordre : override env `APP_DEFAULT_WORLD` >
 * valeur prévisualisée > cache module > DB > repli `'territoire'` (statu quo, D6).
 *
 * ⚠️ Ce n'est qu'une **préférence** : c'est `landingFor(mode, preferred)` qui tranche,
 * périmètre d'abord (D4). Cette fonction ne décide de rien seule.
 *
 * ⛔ `apercu` : même contrat que `getAppMode` — en argument, jamais dans le cache de module.
 */
export const getDefaultWorld = cache(async (apercu?: Monde | null): Promise<Monde> => {
  const override = envDefaultWorld()
  if (override) return override

  if (isMonde(apercu)) return apercu

  if (memoire.defaultWorldCache && memoire.defaultWorldCache.expiry > Date.now()) return memoire.defaultWorldCache.value

  const lu = await fetchDefaultWorldFromDb()

  // ⚠️ On ne mémorise QUE les lectures réussies. Cacher le repli d'erreur ferait payer un
  // hoquet DB de 200 ms par 30 s d'accueil faux pour un tenant `default_world='espece'`,
  // DB déjà revenue et personne pour le savoir. Sur `{ ok: false }` on sert le statu quo et
  // on retentera à la requête suivante — le coût est une requête, pas une demi-minute.
  if (!lu.ok) return 'territoire'

  const value = lu.value ?? 'territoire'
  // `expiry` calculé APRÈS l'await : sinon la latence de la requête est déduite du TTL.
  memoire.defaultWorldCache = { value, expiry: Date.now() + APP_MODE_TTL_MS }
  return value
})

/**
 * Valeur **STOCKÉE** brute (`Monde | null`), pour le seul écran `/admin`.
 *
 * Distincte de `getDefaultWorld()` (valeur *résolue*) : la phrase de mémoire hors mode
 * dual doit rendre l'**intention** du tenant littéralement, et rester **absente** quand
 * aucune valeur n'a jamais été stockée (D10 / AC5.2) — afficher un « Territoires »
 * fantôme ferait croire à un choix jamais fait.
 *
 * Non mise en cache module-level : `/admin` est `force-dynamic`, à trafic négligeable, et
 * doit voir son écriture immédiatement. `cache()` React suffit (dédup par requête).
 *
 * ⚠️ **L'override env `APP_DEFAULT_WORLD` est délibérément IGNORÉ ici** — et ce n'est pas un
 * oubli. Cette fonction répond à « qu'a stocké le tenant ? », question à laquelle une
 * variable d'environnement ne répond pas : elle ne stocke rien. L'honorer ferait afficher
 * « Votre choix d'ouverture (Espèces) est conservé… » à un admin qui n'a jamais rien choisi
 * — le « Territoires fantôme » que D10 existe pour empêcher, juste retourné.
 * `getDefaultWorld()`, qui répond à « que voit le visiteur ? », l'honore bien, lui.
 */
export const getDefaultWorldStored = cache(async (): Promise<Monde | null> => {
  const lu = await fetchDefaultWorldFromDb()
  return lu.ok ? lu.value : null
})

// ─── Verrou d'environnement (story backlog-admin-04a, AC9) ───────────────────

/**
 * `APP_MODE` est-il posé, et valide ? Alors le réglage de l'admin est sans effet : l'écran
 * d'accueil désactive la carte « Type d'application » plutôt que d'accepter un choix ignoré.
 * Une valeur invalide est ignorée par le résolveur, elle ne verrouille donc rien.
 */
export function appModeVerrouilleParEnv(): boolean {
  return envAppMode() !== null
}

/** Même question pour `APP_DEFAULT_WORLD` et le choix « À l'ouverture ». */
export function defaultWorldVerrouilleParEnv(): boolean {
  return envDefaultWorld() !== null
}

// ─── Garde des mondes désactivés ─────────────────────────────────────────────

/**
 * Garde de mode appelable en tête d'un Server Component léger (AC3, §2.2 :
 * PAS de middleware — la factorisation vit dans les pages existantes).
 *
 * Si le `monde` de la page est désactivé par `app_mode`, redirige (307, jamais
 * 308 — `redirect()` émet 307 sur GET) vers la **home du monde actif**
 * (`homeFor(mode)`, jamais `/`). En mode `'dual'` : aucune redirection (INV-E).
 *
 * `apercuMode` : le mode prévisualisé de la requête (`getMondesPrevisualises().appMode`),
 * passé par la page — même contrat que `getAppMode`.
 *
 * `redirect()` lève `NEXT_REDIRECT` — ne JAMAIS l'entourer d'un try/catch dans la
 * page appelante. Doit être `await`-é avant tout rendu. La navigation client
 * (`<Link>`) ré-exécute le Server Component → la garde s'applique aussi (AC3).
 */
export async function assertMondeActif(monde: Monde, apercuMode?: AppMode | null): Promise<void> {
  const mode = await getAppMode(apercuMode)
  if (mode === 'dual') return
  if (mode !== monde) {
    // Story BAS-1bis (D9) — la redirection perdait la query string : un prospect qui atteint
    // le monde coupé repartait sur la home de l'autre monde AVEC la configuration de la base,
    // c'est-à-dire en perdant son décor sans avoir cliqué sur un lien du produit.
    const preview = await previewParamCourant()
    redirect(avecPreview(homeFor(mode), preview))
  }
}
