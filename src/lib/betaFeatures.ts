// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helpers des features beta (story 14-4, Epic 14).
 *
 * `resolveBetaFeatures()` est le **helper unique** de lecture des flags beta (même
 * discipline que `getAppMode()` : aucun autre call-site ne lit
 * `admin_config['beta_features']` directement).
 *
 * Contrats clés (AC2/AC3/AC4/AC10) :
 *   - **défaut OFF** : sans ligne DB et sans override, tous les flags valent
 *     `false`. Une capacité en test n'est JAMAIS servie tant que l'exploitant
 *     n'a rien dit (AC1 — le « jamais 3 » onglets scellé par cette story).
 *   - **fail-open = « ne throw jamais », PAS « retombe sur ON »** (D7) : toute
 *     erreur (pool down, `42P01`, JSON illisible, valeur non-objet, flag
 *     non-booléen, clé absente) retourne `DEFAULT_BETA_FEATURES` — c'est-à-dire
 *     **OFF partout** — SANS throw. La CI E2E sans DB reste verte et aucune page
 *     ne casse. ⚠️ On copie la **mécanique** de `getAppMode` / `getPhotosNcAllowed`
 *     et on **inverse la valeur** de repli : chez eux le repli est permissif
 *     (`'dual'`, `true`) ; ici un repli permissif exposerait au public une feature
 *     inachevée sur un simple hoquet DB — exactement le sinistre à empêcher.
 *   - **deep-merge des défauts** (AC4) : un `beta_features` en DB antérieur
 *     (`{"pdf": true}`) résout `{ pdf:true, fiche_synthese:false, presentation:false }`.
 *     Ajouter un 4ᵉ flag ne coûte qu'une entrée de `BETA_FLAGS` — **aucun re-seed**.
 *   - **override env `BETA_*` par flag** (D8) : `BETA_PDF` / `BETA_FICHE_SYNTHESE` /
 *     `BETA_PRESENTATION`. Un override sur `pdf` ne dit rien de `presentation`.
 *     **Inerte quand `NODE_ENV === 'production'`** — garde explicite, en plus de la
 *     discipline « ne pas la poser » : un `.env` copié en prod ne doit pas pouvoir
 *     ouvrir une beta au public par accident. Valeurs acceptées : `'1'|'true'` → ON,
 *     `'0'|'false'` → OFF ; toute autre valeur est **ignorée** (pas de coercition
 *     truthy). Jamais préfixer `NEXT_PUBLIC_` : ce serait un flag public.
 *   - **cache 2 étages cohérents** (discipline `getAppMode`) : `cache()` React
 *     (dédup par requête) wrappe un cache module-level TTL ; le POST
 *     `/api/admin/config` qui écrit `beta_features` appelle
 *     `invalidateBetaFeaturesCache()`.
 *
 * ⚠️ **Server-only** — importe `pool` ⇒ ne JAMAIS importer depuis un Client
 * Component : utiliser `@/lib/betaFlags` (noyau pur : types, `BETA_FLAGS`,
 * `DEFAULT_BETA_FEATURES`), réexporté ci-dessous. Le gate vit côté client
 * (`ShareContext`), donc c'est la **valeur résolue** qui descend en prop
 * (RSC → props → store → provider), jamais la cascade (D2).
 * `vm('admin_config')` multi-tenant (jamais `web.admin_config`).
 */
import { cache } from 'react'
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { vm } from '@/lib/dbSchema'
import { BETA_FLAGS, DEFAULT_BETA_FEATURES, type BetaFlag, type ResolvedBetaFeatures } from '@/lib/betaFlags'

// Noyau PUR (types + liste + défaut) — vit dans `betaFlags.ts` pour rester consommable par
// les Client Components (le gate est côté client) sans traverser l'import `pool` ci-dessus.
// Réexporté ici pour que ce module reste le point d'entrée unique côté serveur.
export {
  BETA_FLAGS,
  DEFAULT_BETA_FEATURES,
  type BetaFlag,
  type ResolvedBetaFeatures,
} from '@/lib/betaFlags'

/** Durée de vie du cache module-level (process) — aligné sur `APP_MODE_TTL_MS`. */
const BETA_FEATURES_TTL_MS = 30_000

/**
 * Override env d'UN flag — `BETA_` + flag en MAJUSCULES (`fiche_synthese` →
 * `BETA_FICHE_SYNTHESE`, dérivé et non maintenu dans une 2ᵉ table).
 *
 * Retourne `null` (= « pas d'avis ») si `NODE_ENV === 'production'` (D8) ou si la
 * valeur n'est pas dans la whitelist stricte — un `BETA_PDF='oui'` est **ignoré**,
 * jamais coercé en truthy.
 */
function envBetaFlag(flag: BetaFlag): boolean | null {
  if (process.env.NODE_ENV === 'production') return null // D8 — override inerte en prod
  const raw = process.env[`BETA_${flag.toUpperCase()}`]
  if (raw === '1' || raw === 'true') return true
  if (raw === '0' || raw === 'false') return false
  return null
}

/**
 * Ne garde que les **booléens stricts** des clés connues. Un `"true"` (string), un
 * `1`, un `{}` sont **ignorés** (pas coercés) ⇒ le flag retombe sur son défaut OFF
 * via le merge (AC3). Une valeur non-objet (`null`, string, tableau) ⇒ `{}`.
 */
function coerceBetaFeatures(raw: unknown): Partial<ResolvedBetaFeatures> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const source = raw as Record<string, unknown>
  const out: Partial<ResolvedBetaFeatures> = {}
  for (const flag of BETA_FLAGS) {
    if (typeof source[flag] === 'boolean') out[flag] = source[flag] as boolean
  }
  return out
}

// ─── Cache module-level (process) + TTL ──────────────────────────────────────

const memoire = etatProcessus('betaFeatures', () => ({
  betaFeaturesCache: null as { value: ResolvedBetaFeatures; expiry: number } | null,
}))

/**
 * Invalide le cache module-level (process) de `resolveBetaFeatures()`. Appelé par
 * le POST `/api/admin/config` quand `beta_features` est écrit, co-localisé avec
 * les invalidations existantes (`invalidateAppModeCache` / `invalidateDefaultWorldCache`).
 *
 * ⚠️ Portée : invalidation **process-local** — même staleness bornée (≤ TTL) que
 * `invalidateAppModeCache` sur un déploiement multi-instances (Netlify lambdas,
 * Coolify > 1 container). Assumé : une beta s'active rarement.
 */
export function invalidateBetaFeaturesCache(): void {
  memoire.betaFeaturesCache = null
}

/** Lecture DB brute + deep-merge sur les défauts. Fail-open ⇒ OFF partout (D7). */
async function fetchBetaFeaturesFromDb(): Promise<ResolvedBetaFeatures> {
  try {
    const result = await pool.query(
      `SELECT value FROM ${vm('admin_config')} WHERE key = $1`,
      ['beta_features'],
    )
    // Clé absente → tous OFF (instance vierge : c'est le cas nominal, AC1).
    if (result.rows.length === 0) return { ...DEFAULT_BETA_FEATURES }
    return { ...DEFAULT_BETA_FEATURES, ...coerceBetaFeatures(result.rows[0].value) }
  } catch {
    // INV-001 (énoncé canonique: docs/invariants/README.md)
    // @invariant:INV-001
    // Pool down, 42P01 (table admin absente), timeout… → OFF partout, jamais un throw.
    return { ...DEFAULT_BETA_FEATURES }
  }
}

/**
 * Résout les 3 flags beta.
 *
 * Helper UNIQUE — wrappé `cache()` React (dédup par requête). À l'intérieur, un
 * cache module-level TTL (30 s) évite de requêter la DB à chaque rendu de page.
 * Cascade : override env `BETA_*` (par flag) > **court-circuit `rawOverride`** > DB
 * (`true` explicite seul) > `false`.
 *
 * ⚠️ Seul le résultat **DB** est mis en cache ; l'override env est appliqué
 * par-dessus à chaque appel (il ne se fossilise pas dans le cache).
 *
 * ## `rawOverride` — story BAS-1 (AC12), le court-circuit du bac à sable
 *
 * `beta_features` est une clé **prévisualisable** : un lien `?preview=` la portant est
 * accepté par Zod et mergé par l'aiguillage. Or les quatre pages qui pilotent ces flags
 * n'ont jamais lu `adminConfig.beta_features` — elles appellent cette fonction, qui va
 * chercher la valeur par son propre SQL. Sans ce paramètre, le curseur serait **mort** dans
 * la démonstration : Zod vert, page normale, suite verte, et rien ne bouge à l'écran.
 *
 * ⛔ **Un ARGUMENT, jamais une lecture du header ici** (AC5ter). Le cache module-level
 * ci-dessus est **partagé par tous les visiteurs du process** pendant 30 s : y faire entrer
 * la configuration d'un visiteur la servirait à tous les autres — et la garde de BAS-0 ne le
 * verrait pas, elle n'inspecte que les `unstable_cache` littéraux. L'argument court-circuite
 * ce cache, il n'y entre **jamais** : ni comme valeur, ni comme clé.
 *
 * ⚠️ **Le court-circuit entre AVANT la cascade env, jamais après.** C'est précisément parce
 * que la valeur brute ne porte pas l'override `BETA_*` que les pages ne la lisent pas en
 * direct (cf. le commentaire de `territoire/[type]/[code]/page.tsx`) : la placer en aval
 * rendrait la cascade inopérante et recréerait le problème qu'on contourne.
 *
 * ⚠️ **Optionnel, et son ABSENCE garde le comportement d'hier à l'octet** : les appelants qui
 * ne le passent pas (routes API, services) ne sont pas touchés. Corollaire : un call-site qui
 * l'oublie ne casse rien et **diverge seul, en silence** — comme le 3ᵉ argument de
 * `classifyStatuts` (INV-007, 5ᵉ volet). Le gardien est le test de câblage, pas le compilateur.
 *
 * ⚠️ **CE QUE LE CÂBLAGE A CHANGÉ POUR LE CACHE CI-DESSUS, écrit parce que ce n'était nulle
 * part** (relevé en revue adverse le 2026-09-03, indépendamment par deux couches).
 * `getAdminConfig()` **pré-remplit toujours** `beta_features` (défaut + deep-merge, clé de
 * `PUBLIC_CONFIG_KEYS`) : `adminConfig.beta_features` n'est donc **jamais `undefined`**, et
 * les quatre pages passent l'argument sur **toute** requête, preview ou non, flag ou non.
 * ⇒ Le court-circuit est pris **systématiquement**, et `fetchBetaFeaturesFromDb` comme le
 * cache TTL de 30 s ne sont **plus atteints depuis un rendu de page** (ces quatre pages sont
 * les seuls appelants du dépôt).
 *
 * La valeur servie est **identique** — `getAdminConfig` fait le même deep-merge sur
 * `DEFAULT_BETA_FEATURES`, `coerceBetaFeatures` est réappliqué en aval, et le fail-open OFF
 * d'INV-001 tient sur les deux chemins. C'est même **une requête de moins**. Mais la voie
 * d'invalidation change : elle passe du TTL 30 s à `revalidateTag('admin-config')`, qui est
 * process-local — sur un déploiement multi-conteneurs, la staleness n'a plus de **borne**
 * haute, là où elle était de 30 s. Assumé (une beta s'active rarement), consigné pour que
 * personne ne relise la phrase « le cache TTL évite de requêter à chaque rendu de page »
 * comme si elle décrivait encore le chemin réel.
 *
 * // @invariant-unchanged:INV-001 — le fail-open reste OFF : `coerceBetaFeatures` ignore
 * // toute valeur non booléenne et le merge se fait sur `DEFAULT_BETA_FEATURES` (OFF partout),
 * // exactement comme sur le chemin DB. Un override illisible n'allume rien.
 */
export const resolveBetaFeatures = cache(async (rawOverride?: unknown): Promise<ResolvedBetaFeatures> => {
  const source = await resoudreSource(rawOverride)

  const resolved: ResolvedBetaFeatures = { ...source }
  for (const flag of BETA_FLAGS) {
    const override = envBetaFlag(flag)
    if (override !== null) resolved[flag] = override
  }
  return resolved
})

/**
 * La valeur d'avant la cascade env : le court-circuit du visiteur s'il y en a un, sinon la
 * base (via le cache module-level).
 *
 * ⚠️ Le test est `!== undefined`, pas un test de véracité : `null` est une valeur que le
 * visiteur peut envoyer, et elle doit être **coercée en OFF partout**, pas retomber sur la
 * lecture base.
 */
async function resoudreSource(rawOverride: unknown): Promise<ResolvedBetaFeatures> {
  if (rawOverride !== undefined) {
    return { ...DEFAULT_BETA_FEATURES, ...coerceBetaFeatures(rawOverride) }
  }
  const now = Date.now()
  if (memoire.betaFeaturesCache && memoire.betaFeaturesCache.expiry > now) return memoire.betaFeaturesCache.value
  const fromDb = await fetchBetaFeaturesFromDb()
  memoire.betaFeaturesCache = { value: fromDb, expiry: now + BETA_FEATURES_TTL_MS }
  return fromDb
}
