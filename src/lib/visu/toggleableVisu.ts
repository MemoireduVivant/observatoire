// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Contrat partagé `ToggleableVisu` (prep-postEpic15-4) — module NEUTRE (D1-A).
 *
 * Ni territoire ni fiche : c'est la couche qui DONNE l'unicité SÉMANTIQUE voulue
 * par l'admin Epic 12 SANS fusionner physiquement les deux registres (décision
 * « pas de fusion, un contrat »). Les
 * cycles de vie restent disjoints — `ORIGINAL_ORDER` figé reste PROPRE au
 * territoire (dette de compatibilité URL `?stats=`), il ne fuit pas côté fiche.
 *
 * Trois rôles :
 *  1. `ToggleableVisu` — interface que les DEUX registres PROJETTENT (par
 *     adaptateur, jamais par mutation : C1). Le territoire `se projette`, il
 *     n'« implémente » pas — `StatDefinition`/`STATS_REGISTRY` restent INTACTS.
 *  2. `getActivableVisus(context, audience)` — point d'entrée UNIQUE, dispatcher
 *     MINCE (C7) : filtre flags statiques + compose `isVisibleByAdmin`. AUCUNE
 *     lecture de store (C4), AUCUNE logique d'ordre/largeur — l'ordre runtime
 *     reste l'affaire du consommateur (chipset territoire/fiche).
 *  3. `isVisibleByAdmin` / `getAdminOrder` — lecteur de config admin de SIGNATURE
 *     FINALE, MÊME forme pour les 2 surfaces. Territoire + fiche en héritent
 *     gratuitement, un seul lecteur (symétrie voulue : « l'admin pilotera comme le
 *     menu Statistiques côté admin des territoires »). Depuis la story
 *     `backlog-sommaire-10`, `getAdminOrder` ne réordonne plus : l'ordre vit dans
 *     `admin_config['layout_config']` (ADR-SOMMAIRE-01).
 *
 * GARDE-FOU NON NÉGOCIABLE (C4, testé par échec à l'import) : ce module n'importe
 * JAMAIS `useAppStore` ni aucun store. La convergence est par CONTRAT, jamais par
 * store partagé — sinon on réintroduit le couplage interdit côté fiche.
 */
import { FICHE_TOGGLEABLE, FICHE_VISU_REGISTRY, TERRITOIRE_TOGGLEABLE } from '@/lib/fiches/registry'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import type { StatInfo } from '@/lib/statsRegistry'
import type { Axis, FicheContext } from '@/lib/fiches/types'
import type { RangSeuilSens, TaxonRangSupra } from '@/lib/taxonRang'

/**
 * Contexte du contrat = surface de rendu. Binaire `territoire` | `fiche` (le
 * `fiche` agrège espèce + taxon — la granularité `espece`/`taxon` reste au
 * `FicheContext` du registre fiche, hors contrat partagé).
 */
export type VisuContext = 'territoire' | 'fiche'

/** Audience qui interroge le contrat : l'utilisateur (chipset) ou l'admin (Epic 12). */
export type VisuAudience = 'user' | 'admin'

/**
 * Interface commune PROJETÉE par `STATS_REGISTRY` (via `TERRITOIRE_TOGGLEABLE`) ET
 * `FICHE_VISU_REGISTRY` (via `FICHE_TOGGLEABLE`). `component`/`dataExtractor`/`width`/
 * `label` restent SPÉCIFIQUES à chaque registre — non exposés par le contrat.
 *
 * `kind` est le SUR-ENSEMBLE des deux registres : il inclut `'editorial'`, valeur
 * que le territoire ne produit JAMAIS (INVARIANT testé C2 : aucun `kind:'editorial'`
 * dans `getActivableVisus('territoire', …)`).
 */
export interface ToggleableVisu {
  key: string
  kind: 'chart' | 'kpi' | 'map' | 'table' | 'editorial'
  axis: Axis
  /** Apparaît dans le chipset utilisateur (audience `user`) ? */
  userToggleable: boolean
  /** Pilotable par tenant admin (audience `admin`, Epic 12) ? */
  adminControllable: boolean
  /** État initial si non overridé (seed des 2 niveaux). */
  defaultVisible: boolean
  /**
   * Défaut de CONTENU info (Méthode/Intérêt) du monde du registre source (story 19-15, AC5).
   * Porté par les 9 visus FICHE-NATIVES (`FICHE_VISU_REGISTRY` → `FICHE_TOGGLEABLE`) qui n'ont
   * aucune `StatDefinition` territoire d'où dériver un texte. Côté territoire, la projection
   * `TERRITOIRE_TOGGLEABLE` ne le renseigne PAS (le défaut territoire vit dans `STATS_REGISTRY[key].info`,
   * lu directement par le resolver). Absent ⇒ pas de défaut (bouton « i » masqué tant qu'aucun override).
   */
  info?: StatInfo
}

/**
 * Forme GELÉE de `admin_config['visu_config']` (D2, cohérente prep-postEpic15-3a).
 *
 * ⚠️ NE PAS confondre / écraser `admin_config['editorial']` (contenu éditorial home,
 * `src/app/api/admin/config/route.ts`) NI `admin_config['territories_config']`
 * (activation/désactivation de TYPES de territoire). `visu_config` est une
 * granularité différente : le pilotage des *visualisations* (stats), partagé
 * fiche + territoire. Clé NEUVE, gelée ici (C6).
 *
 * Le contrat portait DEUX leviers (C8) : MASQUER (`hidden`) ET
 * RÉORDONNER (`order`). Le levier « réordonner » a déménagé dans `layout_config`
 * (ADR-SOMMAIRE-01, story `backlog-sommaire-10`) : `order` n'est plus lu que par la
 * dérivation historique de `resolveLayoutConfig`, et plus écrit depuis la story 14a.
 */
/**
 * Disponibilité fiche d'une stat (story 16-4, A.3 Option A « colonnes plates »).
 * Enum à 3 valeurs, suffisant tant qu'il n'y a que 2 contextes fiche (espèce /
 * taxon). Une migration enum→array reste localisée si un 3ᵉ contexte apparaît.
 */
export const DISPONIBILITES = ['espece', 'taxon', 'both'] as const
export type Disponibilite = (typeof DISPONIBILITES)[number]

/**
 * Visibilité PAR DÉFAUT fiche PAR CONTEXTE (story 18-22). Enum à 4 valeurs, distinct
 * de `Disponibilite` : une stat peut être DISPONIBLE sur un/deux contextes mais visible
 * par défaut sur AUCUN (`'none'` = opt-in via chip). `Disponibilite` n'a pas ce besoin
 * (« disponible nulle part » = `hidden`). Migration enum→array localisée si un 3ᵉ
 * contexte fiche apparaît (même note que `Disponibilite`).
 */
export type DefautVisibilite = 'none' | 'espece' | 'taxon' | 'both'

/**
 * `visu_config`. **Sans `order`** : l'ordre des graphiques vit dans `layout_config`, lu par
 * `resolveLayoutConfig` (ADR-SOMMAIRE-01). Un `order` encore présent en base n'est lu que par la
 * dérivation historique du résolveur, sur une valeur `unknown` ; l'écran ne l'écrit plus (story
 * `backlog-sommaire-14a`).
 */
export interface AdminVisuConfig {
  /** Masquage admin par clé de registre. Absent / `false` ⇒ visible. */
  hidden?: Record<string, boolean>
  /**
   * Visibilité par défaut par clé (story 16-4 / 18-22). FICHE-ONLY au runtime (le
   * territoire lit `stats_config.visible_by_default`, backend distinct). Deux formes
   * tolérées :
   *  - **legacy** `boolean` : `true` ⇒ `'both'`, `false` ⇒ `'none'` (rétro-compat dure
   *    des `visu_config` déjà en base avant 18-22) ;
   *  - **par contexte** `DefautVisibilite` (story 18-22) : `'espece'`/`'taxon'`/`'both'`/`'none'`.
   * Absent ⇒ curation `FICHE_DEFAULT_VISIBLE[context]` (INV-E). Lu par contexte via
   * `resolveVisibleByDefaultCtx` ; `resolveVisibleByDefault` (booléen plat) reste pour
   * les appels legacy / non-fiche.
   */
  visible_by_default?: Record<string, boolean | DefautVisibilite>
  /**
   * Disponibilité fiche par clé (story 16-4, A.3 — **nouveau**). Absent ⇒ `'both'`
   * clampé à la capability. JAMAIS au-delà de la capability (writer 422, A.2).
   */
  disponibilite?: Record<string, Disponibilite>
  /**
   * Seuil de rang taxonomique par clé (story backlog-fiche-admin-seuil-rang-visu, T2/AC2)
   * — OVERRIDE admin du défaut métier registry (`ficheVisuMinRang`). FICHE-TAXON ONLY au
   * runtime (le rang courant n'existe pas en contexte espèce → seuil ignoré, AC5). Absent
   * ⇒ retombe sur le défaut registry ; ni l'un ni l'autre ⇒ visible à tous les rangs
   * (restriction OPT-IN, jamais de masquage par surprise). Combiné à `min_rang_sens` pour
   * obtenir la fenêtre `[min..max]` via `rangBoundsFromSeuilSens` → `passesRangWindow`.
   */
  min_rang?: Record<string, TaxonRangSupra>
  /**
   * Sens du seuil de rang par clé (story backlog-fiche-admin-seuil-rang-visu, T2/AC4).
   * Absent ⇒ `'haut'` (défaut SYSTÈME, pas de champ registry — l'inversion est une exception
   * éditoriale rare). N'a d'effet que si un seuil (`min_rang[key]` ou défaut registry) est posé.
   */
  min_rang_sens?: Record<string, RangSeuilSens>
  /**
   * DÉCORATION admin par clé (story backlog-admin-parite-personnaliser-icone-titre, D13) —
   * la parité du monde Espèces avec `stats_config.{icone,titre_alt,label}` du territoire.
   *
   *  - `icone` : nom d'icône Lucide de la whitelist `ADMIN_ICON_NAMES` ;
   *  - `label` : nom de la visu (chipset, menus, titres) — override de `ficheVisuLabel` ;
   *  - `titre_alt` : titre affiché en TÊTE DE CARTE seulement, quand il doit différer du
   *    nom de la visu (miroir exact de la distinction territoire `label` / `titre_alt`).
   *
   * Records PLATS, non scopés par monde (même figure que `hidden`/`min_rang`). Absent ⇒
   * défaut du registre fiche (INV-E : config absente = comportement actuel, au caractère près).
   */
  icone?: Record<string, string>
  titre_alt?: Record<string, string>
  label?: Record<string, string>
}

type Assert<T extends true> = T
/** Preuve de type : `TS2344` ici si `order` revient dans le type public. */
export type AdminVisuConfigSansOrdre = Assert<'order' extends keyof AdminVisuConfig ? false : true>

/** Config admin vide — défaut tant qu'Epic 12 n'a pas branché la lecture DB. */
export const EMPTY_VISU_CONFIG: AdminVisuConfig = {}

/**
 * Lecteur de pilotage ADMIN — SIGNATURE FINALE GELÉE (Epic 12 / 12-2, levée du stub).
 *
 * Répond « le tenant a-t-il masqué cette visu ? ». PUR et synchrone : lit
 * UNIQUEMENT le paramètre `adminConfig` injecté (jamais la DB — la plomberie
 * serveur lit `admin_config['visu_config']` et l'injecte aux call-sites ; ce module
 * reste importable côté client). La forme (`registryKey`, `adminConfig`) est figée
 * et IDENTIQUE pour les 2 surfaces : territoire + fiche en héritent.
 *
 * `hidden` est un Record PLAT namespacé (clés fiche préfixées `fiche.*`, clés
 * territoire nues — disjonction des espaces de clés garantie, W-4) : seul un `true`
 * explicite masque. Clé absente / `hidden` absent / `false` ⇒ visible (INV-E :
 * config absente ou partielle = comportement actuel).
 */
export function isVisibleByAdmin(
  registryKey: string,
  adminConfig: AdminVisuConfig = EMPTY_VISU_CONFIG,
): boolean {
  return adminConfig.hidden?.[registryKey] !== true
}

/** Le registre projeté ToggleableVisu pour un contexte (dispatch `context`, D3). */
function registryFor(context: VisuContext): ToggleableVisu[] {
  return context === 'territoire' ? TERRITOIRE_TOGGLEABLE : FICHE_TOGGLEABLE
}

/**
 * Point d'entrée UNIQUE (D3) que les 2 surfaces ET l'admin Epic 12 consomment.
 * Compose flags STATIQUES (registre) + `isVisibleByAdmin` (dynamique). Renvoie un
 * ensemble dans l'ORDRE STATIQUE du registre (territoire = `ORIGINAL_ORDER`, fiche
 * = ordre du registre fiche) — JAMAIS lu depuis un store (C4). L'ordre RUNTIME
 * (statsOrder utilisateur) reste l'affaire du consommateur.
 *
 *  - `FicheStatsToggle` (chipset) → `getActivableVisus('fiche', 'user')`.
 *  - Admin Epic 12 → `getActivableVisus(context, 'admin')`, n'écrit que sur
 *    `adminControllable:true` (les `false` en sont absents : AC3).
 */
export function getActivableVisus(
  context: VisuContext,
  audience: VisuAudience,
  adminConfig: AdminVisuConfig = EMPTY_VISU_CONFIG,
): ToggleableVisu[] {
  return registryFor(context)
    .filter((v) => (audience === 'user' ? v.userToggleable : v.adminControllable))
    .filter((v) => isVisibleByAdmin(v.key, adminConfig))
}

/**
 * Les visus admin VISIBLES du contexte (post-filtre `hidden` via `getActivableVisus`),
 * dans l'ordre STATIQUE de déclaration du registre (territoire = `ORIGINAL_ORDER`,
 * compat URLs `?stats=`). PUR et synchrone (lit le seul `adminConfig` injecté).
 *
 * ⚠️ **Ne réordonne plus** (story `backlog-sommaire-10`, AC6) : il lisait
 * `adminConfig.order[context]`, levier déménagé dans `layout_config` (ADR-SOMMAIRE-01).
 * Son seul appelant de production (`ficheNativeAnalyticalKeys`) n'en dépendait que pour
 * départager deux clés ex aequo en A.8 ; la liste complète de l'ordre reçu par
 * `orderFicheCatalog` rend ces ex aequo impossibles. Signature gardée.
 */
export function getAdminOrder(
  context: VisuContext,
  adminConfig: AdminVisuConfig = EMPTY_VISU_CONFIG,
): string[] {
  return getActivableVisus(context, 'admin', adminConfig).map((v) => v.key)
}

// ─── Capability à 2 étages (story 16-4, A.2) ─────────────────────────────────

/**
 * Index `clé territoire → availableContexts` (capability STATIQUE, A.5). Source =
 * `StatDefinition.availableContexts` des 35 stats `STATS_REGISTRY`. Le type local
 * `FicheCapabilityContext` (`'espece'|'taxon'`) est structurellement assignable à
 * `FicheContext` (qui ajoute `'territoire'`, jamais produit ici).
 *
 * ⚠️ **`Map`, PAS un objet littéral.** La clé vient d'un `?stats=` — donc de l'URL, donc de
 * n'importe qui. Un `Record` construit par `Object.fromEntries` porte `Object.prototype`
 * dans sa chaîne : `TERRITOIRE_CAPABILITY['constructor']` rend une FONCTION, que le `?? []`
 * ne rattrape pas (elle n'est ni `null` ni `undefined`). Le `.includes()` de l'appelant
 * jetait alors un `TypeError` **au montage de la fiche** — page blanche sur
 * `/taxon/famille/186158?stats=constructor`, et autant sur `toString`, `valueOf`,
 * `__proto__`. Mesuré en revue adverse. Une `Map` n'a pas de clés héritées.
 */
const TERRITOIRE_CAPABILITY: ReadonlyMap<string, FicheContext[]> = new Map(
  STATS_REGISTRY.map((s) => [s.key, s.availableContexts]),
)

/**
 * Index `clé fiche.* → contexts ∩ {espece,taxon}` (capability native fiche, A.2).
 * `FicheVisuEntry.contexts` peut inclure `'territoire'` (jamais le cas en pratique
 * pour les `fiche.*`, mais on l'élague par sûreté : la capability fiche est binaire).
 *
 * ⚠️ `Map` pour la même raison que ci-dessus — le préfixe `fiche.` ne protège de rien :
 * `?stats=fiche.constructor` n'atteint pas cet index, mais `?stats=constructor` atteint
 * l'autre, et les deux sont lus par le même résolveur.
 */
const FICHE_CAPABILITY: ReadonlyMap<string, FicheContext[]> = new Map(
  FICHE_VISU_REGISTRY.map((e) => [
    e.key,
    e.contexts.filter((c): c is FicheContext => c === 'espece' || c === 'taxon'),
  ]),
)

/**
 * Résolveur de capability UNIQUE (story 16-4, AC3) — POINT DE VÉRITÉ UNIQUE consommé
 * par la validation writer (`visuConfigSchema.superRefine`) ET le rendu admin
 * (badges + verrou). Masque la dualité d'espaces de clés derrière une seule
 * fonction — jamais deux lectures divergentes des deux champs en direct.
 *
 *  - clé `fiche.*` → `FicheVisuEntry.contexts ∩ {espece,taxon}` ;
 *  - clé territoire → `StatDefinition.availableContexts` ;
 *  - clé inconnue → `[]`.
 */
export function availableContextsForKey(key: string): FicheContext[] {
  if (key.startsWith('fiche.')) return FICHE_CAPABILITY.get(key) ?? []
  return TERRITOIRE_CAPABILITY.get(key) ?? []
}

/** Réduit un ensemble de contextes fiche à la forme enum `Disponibilite` (null si vide). */
function contextsToDisponibilite(set: Set<FicheContext>): Disponibilite | null {
  const e = set.has('espece')
  const t = set.has('taxon')
  if (e && t) return 'both'
  if (t) return 'taxon'
  if (e) return 'espece'
  return null
}

/**
 * Clampe une disponibilité demandée à la capability (story 16-4, AC5) : on rend
 * `requête ∩ capability`. `'both'` sur `['taxon']` → `'taxon'` (jamais espece+taxon) ;
 * une valeur entièrement hors-capability (JSONB legacy / écrit hors-app) retombe sur
 * la capability elle-même ; capability vide → `'both'` dégénéré (ne throw jamais —
 * défense en profondeur lecture, le writer rejette à l'écriture).
 */
function clampDisponibilite(value: Disponibilite, caps: FicheContext[]): Disponibilite {
  const capSet = new Set(caps)
  const reqSet: Set<FicheContext> =
    value === 'both' ? new Set(['espece', 'taxon']) : new Set([value])
  const inter = new Set([...reqSet].filter((c) => capSet.has(c)))
  return contextsToDisponibilite(inter) ?? contextsToDisponibilite(capSet) ?? 'both'
}

/**
 * Disponibilité RÉSOLUE d'une clé (story 16-4, AC5/T5). PUR et synchrone
 * (`adminConfig` injecté). `disponibilite[key] ?? 'both'`, **clampé à la capability**.
 * Un JSONB legacy (`{hidden,order}` seul) lit sans erreur : override absent → `'both'`
 * → clampé → la capability. Doublé par le writer (clamp lecture = défense en profondeur).
 */
export function resolveDisponibilite(
  key: string,
  adminConfig: AdminVisuConfig = EMPTY_VISU_CONFIG,
): Disponibilite {
  const requested = adminConfig.disponibilite?.[key] ?? 'both'
  return clampDisponibilite(requested, availableContextsForKey(key))
}

/**
 * Visibilité par défaut RÉSOLUE d'une clé (story 16-4, AC5/T5). PUR.
 * `visible_by_default[key] ?? registryDefault`. `registryDefault` = `defaultVisible`
 * du registre pour la clé (injecté par l'appelant qui connaît le registre source).
 */
export function resolveVisibleByDefault(
  key: string,
  adminConfig: AdminVisuConfig,
  registryDefault: boolean,
): boolean {
  const raw = adminConfig.visible_by_default?.[key]
  if (raw === undefined) return registryDefault
  // Tolérance forme enum (18-22) pour les appels legacy booléens : 'none' est le seul
  // faux, toute autre valeur (true/'both'/'espece'/'taxon') ⇒ visible « quelque part ».
  if (typeof raw === 'boolean') return raw
  return raw !== 'none'
}

// ─── Défaut visible PAR CONTEXTE (story 18-22) ───────────────────────────────

/**
 * Normalise un override `visible_by_default` (forme legacy `boolean` OU enum
 * `DefautVisibilite`) en ensemble de contextes fiche. `null` ⇒ override absent (le
 * lecteur retombe sur la curation). `true`→{espece,taxon}, `false`→∅ ; enum mappé.
 */
function normalizeDefautVisibilite(
  raw: boolean | DefautVisibilite | undefined,
): Set<FicheContext> | null {
  if (raw === undefined) return null
  if (raw === true || raw === 'both') return new Set<FicheContext>(['espece', 'taxon'])
  if (raw === false || raw === 'none') return new Set<FicheContext>()
  return new Set<FicheContext>([raw])
}

/** Réduit un ensemble de contextes en enum `DefautVisibilite` (forme canonique persistée). */
export function defautVisibiliteFromContexts(set: Set<FicheContext>): DefautVisibilite {
  const e = set.has('espece')
  const t = set.has('taxon')
  if (e && t) return 'both'
  if (t) return 'taxon'
  if (e) return 'espece'
  return 'none'
}

/**
 * Clampe un `DefautVisibilite` à la capability d'une clé (story 18-22) : on ne peut être
 * visible par défaut QUE là où la stat est disponible. `'both'` sur un taxon-only → `'taxon'`.
 * Miroir de `clampDisponibilite` mais l'ensemble vide (`'none'`) est LÉGITIME (opt-in).
 */
export function clampDefautVisibilite(value: DefautVisibilite, caps: FicheContext[]): DefautVisibilite {
  const capSet = new Set(caps)
  const reqSet = normalizeDefautVisibilite(value) ?? new Set<FicheContext>()
  return defautVisibiliteFromContexts(new Set([...reqSet].filter((c) => capSet.has(c))))
}

/**
 * Visibilité par défaut RÉSOLUE d'une clé POUR UN CONTEXTE (story 18-22, AC1). PUR.
 * Override absent ⇒ `curatedDefault` (curation `FICHE_DEFAULT_VISIBLE[context]`, INV-E).
 * Override présent (legacy boolean ou enum par contexte) ⇒ `context ∈ override`. C'est le
 * lecteur que le read path fiche consomme (`ficheRenderableDefaultOrder`), en lieu et place
 * de `resolveVisibleByDefault` (booléen plat, qui ignorait le contexte → bug 18-22).
 */
export function resolveVisibleByDefaultCtx(
  key: string,
  context: FicheContext,
  adminConfig: AdminVisuConfig = EMPTY_VISU_CONFIG,
  curatedDefault: boolean = false,
): boolean {
  const set = normalizeDefautVisibilite(adminConfig.visible_by_default?.[key])
  if (set === null) return curatedDefault
  return set.has(context)
}
