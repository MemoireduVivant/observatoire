// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { revalidateTag, revalidatePath } from 'next/cache'
import type { PoolClient } from 'pg'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { KPI_PLACEMENT_SURFACE_API_KEY } from '@/lib/kpiPlacement'
import { CHEMINS_LAYOUT_CONFIG_MONDE, LAYOUT_CONFIG_MONDE_API_KEY } from '@/lib/layoutConfig'
import {
  preparerSection,
  preparerLayoutConfigMonde,
  preparerFicheFeatureFlags,
  preparerEspecesFeatureFlags,
  preparerAnneeDebutFeature,
  preparerTerritoireFeatureFlags,
  preparerKpiPlacementSurface,
  executerEcritureAdmin,
  invalidateFicheConfigCache,
  type AdminConfigKey,
  type ExecuteurRequete,
  type EcritureAdminPreparee,
  type PreparationEcritureAdmin,
  type RefusEcritureAdmin,
} from '@/lib/adminConfig'
import { invalidateAppModeCache, invalidateDefaultWorldCache } from '@/lib/appMode'
import { invalidateBetaFeaturesCache } from '@/lib/betaFeatures'
import { invalidateAnalyticsConfigCache } from '@/lib/analyticsConfig'
import { invalidatePerimetreRegnesCache } from '@/lib/perimetreRegnes'
import { invalidateEmbedConfigCache } from '@/lib/embed/embedConfig'
import { invalidateSeuilEmpriseCache } from '@/lib/seuilEmprise'
import { invalidateZonesAfficheesCache } from '@/lib/zonesAfficheesServeur'
import { invaliderTypesGeneriques } from '@/lib/territoireConfigServeur'
import { CATALOGUE_CACHE_TAG } from '@/lib/cacheTags'

/**
 * **Le noyau d'écriture des réglages admin, partagé par les deux routes** (story
 * `backlog-admin-06-enregistrement-atomique`, AC2, AC6, AC7).
 *
 * `POST /api/admin/config` (une clé) et `POST /api/admin/config/batch` (un lot transactionnel)
 * lisent ici la MÊME whitelist, préparent par la MÊME fonction, écrivent par le MÊME
 * `executerEcritureAdmin` et invalident par la MÊME `invaliderApresEcriture`. ⛔ Il n'existe pas
 * deux logiques d'écriture : une invalidation ajoutée à une seule route laisserait l'autre servir
 * l'ancien réglage pendant le TTL, toast vert à l'appui.
 *
 * ⚠️ Pourquoi un module et pas la route : un fichier de route Next 15 ne peut exporter que ses
 * champs reconnus (`GET`, `POST`, `dynamic`…), la build refuse un export de constante. La
 * whitelist a donc quitté `route.ts` avec ses commentaires.
 */

// Clés autorisées via l'API (admin_auth, login_attempts et acces_attempts sont réservées côté serveur)
// ⚠️ Whitelist désynchronisable de son pendant lecture PUBLIC_CONFIG_KEYS (adminConfig.ts) :
// elles divergent LÉGITIMEMENT dans les deux sens — ne pas tester leur égalité. Règle
// documentée dans docs/admin-config/share-config.md (retirée du registre d'invariants en
// 22-3 réouverture : aucune mutation ne la touche, aucun test ne la lit — hors barre d'admission).
export const ALLOWED_API_KEYS: readonly AdminConfigKey[] = [
  'theme', 'stats_config', 'territories_config', 'basemaps',
  'features', 'filters_config', 'filters_config_arbre', 'filters_config_fiche',
  'editorial', 'logo', 'favicon', 'og_image', 'seo',
  // ⚠️ `share_config` doit AUSSI figurer dans `PUBLIC_CONFIG_KEYS` (adminConfig.ts) : cette
  // liste-ci n'est que la garde d'ÉCRITURE (400 « Clé invalide », échec bruyant). L'autre est
  // le filtre de LECTURE, dont l'oubli est un échec MUET.
  'share_config', 'share_menu', 'choropleth_ui', 'map_constraints', 'app_mode', 'visu_config',
  // ⚠️ `choropleth_default` doit AUSSI figurer dans `PUBLIC_CONFIG_KEYS` (adminConfig.ts) : ici
  // c'est la garde d'ÉCRITURE (400 « Clé invalide », échec bruyant) ; là-bas le filtre de LECTURE
  // (échec MUET). Pas de cache module-level dédié — le `revalidateTag('admin-config')` dans `invaliderApresEcriture` (plus bas)
  // suffit (la lecture publique passe par `getAdminConfigCached`, taggé `admin-config`).
  'choropleth_default',
  // ⚠️ `choropleth_style` (story `backlog-admin-05`) doit AUSSI figurer dans `PUBLIC_CONFIG_KEYS`
  // (lecture, échec MUET). Le style de la carte n'a plus d'autre chemin d'écriture : la table
  // `choropleth_config` n'est plus que lue, en shim, tant que la clé est absente.
  'choropleth_style',
  // ⚠️ `layers_config` (story backlog-rampes-librairie-et-selecteur) doit AUSSI figurer dans
  // `PUBLIC_CONFIG_KEYS` (adminConfig.ts) : ici c'est la garde d'ÉCRITURE (400 « Clé
  // invalide », échec bruyant) ; là-bas le filtre de LECTURE publique (le sélecteur de rampes
  // du visiteur lit la liste résolue), dont l'oubli est un échec MUET. PAS de ligne
  // `invalidate…Cache()` dans `invaliderApresEcriture` (plus bas) : le résolveur `resolveAllowedRampIds` est PUR (sans
  // état) — le `revalidateTag('admin-config')` suffit (patron `choropleth_default`).
  'layers_config',
  // ⚠️ `statuts_config` (story `backlog-statuts-s6`) doit AUSSI figurer dans
  // `PUBLIC_CONFIG_KEYS` (adminConfig.ts) : ici c'est la garde d'ÉCRITURE (400 « Clé
  // invalide », échec bruyant) ; là-bas le filtre de LECTURE, dont l'oubli est un échec MUET.
  // PAS de ligne `invalidate…Cache()` dans `invaliderApresEcriture` (plus bas) : le résolveur `getStatutsConfig` n'a pas de
  // cache module-dédié (il lit `getAdminConfigCached`, taggé) — le `revalidateTag` suffit.
  // ⚠️ En revanche le CATALOGUE doit être revalidé : la pastille des cards est calculée
  // SERVEUR et son cache vit 24 h. Sans ça, l'admin change la liste préférée et les cards
  // gardent l'ancien code pour une journée — lu comme « le réglage ne marche pas » (le piège
  // n°1 de `perimetre_regnes`, à l'identique).
  'statuts_config',
  // ⚠️ `kpi_placement` (story `backlog-kpi-placement-1-cle-resolveur`) doit AUSSI figurer dans
  // `PUBLIC_CONFIG_KEYS` (adminConfig.ts) : ici c'est la garde d'ÉCRITURE (400 « Clé
  // invalide », échec BRUYANT) ; là-bas le filtre de LECTURE publique (les surfaces décident
  // où rendre leur bandeau), dont l'oubli est un échec MUET — le POST réussit, le toast est
  // vert, et la fiche sert `'flux'` pour toujours. PAS de ligne `invalidate…Cache()` :
  // `resolveKpiPlacement` est PUR (sans état) — le `revalidateTag('admin-config')` dans `invaliderApresEcriture` (plus bas)
  // suffit (patron `choropleth_default` / `layers_config`).
  'kpi_placement',
  // Story `backlog-sensibilite-7` : doit AUSSI figurer dans `PUBLIC_CONFIG_KEYS` (adminConfig.ts),
  // dont l'oubli est MUET. Résolveur PUR : le `revalidateTag('admin-config')` suffit.
  'diffusion_affichage',
  // ⚠️ `default_world` est ici (écriture autorisée) mais PAS dans `PUBLIC_CONFIG_KEYS`
  // (lecture) — c'est VOULU (D7), comme `app_mode` : clé server-only servie par son helper
  // unique. Les deux listes divergent légitimement ; ne jamais tester leur égalité.
  // ⚠️ Cette règle des « whitelists jumelles » N'EST PAS INV-002 (= le gate `share_config` à
  // sens unique) : elle a été explicitement RETIRÉE du registre en 22-3, hors barre
  // d'admission. Discipline de projet, pas invariant — ne pas la re-citer comme telle.
  'fiche_config', 'beta_features', 'default_world',
  // ⚠️ `perimetre_regnes` est ici (écriture autorisée) mais PAS dans `PUBLIC_CONFIG_KEYS`
  // (lecture) — c'est VOULU, comme `app_mode` / `default_world` : clé server-only servie
  // par son helper unique `getPerimetreRegnes()`. `invalidatePerimetreRegnesCache()`
  // dans `invaliderApresEcriture` (plus bas) rafraîchit son cache module-level (patron `beta_features`) — sans elle,
  // l'admin décoche un règne et les données restent servies jusqu'à 30 s (TTL), ce qui se
  // lit comme « le réglage ne marche pas ».
  'perimetre_regnes',
  // ⚠️ `embed_config` (story `backlog-embed-sites-autorises`) est ici (écriture autorisée) mais
  // PAS dans `PUBLIC_CONFIG_KEYS` : server-only, lue par `getEmbedConfig()` et par le
  // middleware. `invalidateEmbedConfigCache()` dans `invaliderApresEcriture` (plus bas) ne vide
  // que l'instance du module côté routes ; celle du middleware expire par TTL (30 s, AC11).
  'embed_config',
  // ⚠️ `seuil_emprise` (story `backlog-territoires-6`) : écriture autorisée, PAS dans
  // `PUBLIC_CONFIG_KEYS` (server-only, `getSeuilEmprise()`). `invalidateSeuilEmpriseCache()` dans
  // `invaliderApresEcriture` (plus bas) vide le cache de module ; les autres instances du serveur
  // suivent au TTL, et l'empreinte de l'URL les tient hors du cache partagé d'ici là (D6-7).
  'seuil_emprise',
  // ⚠️ `zones_affichees` (story `backlog-zones-vides-1-reglage`) : écriture autorisée, PAS dans
  // `PUBLIC_CONFIG_KEYS` (server-only, `getZonesAffichees()`). `invalidateZonesAfficheesCache()` dans
  // `invaliderApresEcriture` (plus bas) vide le cache de module.
  'zones_affichees',
  // ⚠️ `representations_config` (story 23-3) doit AUSSI figurer dans `PUBLIC_CONFIG_KEYS`
  // (adminConfig.ts) : ici c'est la garde d'ÉCRITURE (400 « Clé invalide », échec bruyant) ;
  // là-bas le filtre de LECTURE (le menu client lit `available`), dont l'oubli est un échec MUET.
  // PAS de ligne `invalidate…Cache()` dans `invaliderApresEcriture` (plus bas) : aucun cache module-dédié — le résolveur
  // `getRepresentationsConfig` est PUR (sans état) ; le `revalidateTag('admin-config')` suffit
  // (patron `choropleth_default`).
  'representations_config',
  // ⚠️ `analytics_config` (story analytics-1) doit AUSSI figurer dans `PUBLIC_CONFIG_KEYS`
  // (adminConfig.ts) : ici c'est la garde d'ÉCRITURE (400 « Clé invalide », échec bruyant) ;
  // là-bas le filtre de LECTURE publique (le court-circuit client de `track.ts` lit
  // `analytics_config.enabled`), dont l'oubli est un échec MUET. `invalidateAnalyticsConfigCache()`
  // dans `invaliderApresEcriture` (plus bas) rafraîchit le cache module-level du résolveur (patron `beta_features`).
  'analytics_config',
  // ⚠️ `region_ref` (story `backlog-lr-regionale-noms-de-lieux`, lot B) figure AUSSI dans
  // `PUBLIC_CONFIG_KEYS` (lecture). Écrite par la carte « Listes rouges » de la page admin
  // Espèces ; `preparerSection` refuse un code qui n'est pas une LRR de la base. Le catalogue est
  // revalidé dans `invaliderApresEcriture` (plus bas) : sa clé de cache contient la région.
  'region_ref',
  // ⚠️ `layout_config` (story `backlog-sommaire-5-ecriture-layout-par-monde`) doit AUSSI figurer dans
  // `PUBLIC_CONFIG_KEYS` (adminConfig.ts) : ici c'est la garde d'ÉCRITURE (400 « Clé invalide »,
  // échec bruyant) ; là-bas le filtre de LECTURE, dont l'oubli est un échec MUET. Écriture ENTIÈRE,
  // gardée pour l'opérateur et le seed : aucun écran ne l'emploie (garde de dépôt,
  // `layoutConfigEcriture.test.ts`), les écrans postent la clé logique `layout_config_monde`. Geste
  // explicite qui remplace tout : le refus d'écraser un monde illisible ne s'y applique pas. PAS de
  // ligne `invalidate…Cache()` : le résolveur est PUR, le `revalidateTag('admin-config')` suffit.
  'layout_config',
]


/** Ce qu'une entrée de lot transmet à la préparation, en plus de sa valeur. */
interface OptionsPreparation {
  /** Story `backlog-sommaire-5` : le geste « Retirer les réglages inconnus » (story 14a). */
  ecraserIllisible?: boolean
}

/**
 * Une clé logique. `chemins` (story `backlog-sommaire-5`, mécanisme générique de **portée**) : nom
 * de portée vers chemin jsonb, constantes du noyau. Une clé qui en déclare a **une version par
 * portée** (jeton md5 du sous-objet, calculé dans la base, servi par le GET sous
 * `<clé>.<portée>`), et n'est écrivable que par le lot (`verifier` y tourne sous verrou).
 */
interface EcritureLogique {
  cleTable: AdminConfigKey
  preparer: (data: unknown, options: OptionsPreparation) => PreparationEcritureAdmin
  chemins?: Readonly<Record<string, readonly string[]>>
}

/**
 * Les clés d'API **LOGIQUES** : chacune écrit un CHEMIN de sa clé de table (`jsonb_set`), jamais
 * la valeur entière. Interceptées AVANT la whitelist, comme la route unitaire l'a toujours fait.
 * La clé de table est déclarée ici pour la contrôler AVANT toute préparation (doublons, verrou,
 * version) ; la préparation la redit, et un test vérifie qu'elles concordent.
 */
const ECRITURES_LOGIQUES: Record<string, EcritureLogique> = {
  // Story 19-12 : surcharges `features.fiche.*`.
  features_fiche: { cleTable: 'features', preparer: preparerFicheFeatureFlags },
  // Story backlog-apropos-especes-optionnel : feuilles racine du monde Espèces.
  features_especes: { cleTable: 'features', preparer: preparerEspecesFeatureFlags },
  // Story backlog-admin-02-bas-features-chemin : l'année de début, puis les feuilles de l'onglet Territoires.
  features_annee_debut: { cleTable: 'features', preparer: preparerAnneeDebutFeature },
  features_territoire: { cleTable: 'features', preparer: preparerTerritoireFeatureFlags },
  // Story backlog-kpi-placement-3-admin-et-territoire : UNE surface de `kpi_placement`.
  [KPI_PLACEMENT_SURFACE_API_KEY]: { cleTable: 'kpi_placement', preparer: preparerKpiPlacementSurface },
  // Story backlog-sommaire-5-ecriture-layout-par-monde : un monde de `layout_config`, une version par monde.
  [LAYOUT_CONFIG_MONDE_API_KEY]: {
    cleTable: 'layout_config',
    preparer: preparerLayoutConfigMonde,
    chemins: CHEMINS_LAYOUT_CONFIG_MONDE,
  },
}

/** Les clés logiques d'écriture, telles que la route les intercepte. */
export const CLES_LOGIQUES_ECRITURE: readonly string[] = Object.keys(ECRITURES_LOGIQUES)

/**
 * Les portées versionnées, à plat : le nom du jeton (`layout_config_monde.espece`), la clé de table
 * et le chemin jsonb. Le GET calcule chaque jeton dans la base, sous ce même nom.
 */
export const PORTEES_VERSIONNEES: readonly { nom: string; cleTable: AdminConfigKey; chemin: readonly string[] }[] =
  Object.entries(ECRITURES_LOGIQUES).flatMap(([cle, l]) =>
    Object.entries(l.chemins ?? {}).map(([portee, chemin]) => ({ nom: `${cle}.${portee}`, cleTable: l.cleTable, chemin }))
  )

/** Le littéral de tableau PostgreSQL d'un chemin (`{mondes,espece}`), passé en paramètre `::text[]`. */
export function litteralChemin(chemin: readonly string[]): string {
  return `{${chemin.join(',')}}`
}

/** Une version de portée à contrôler : le jeton lu par l'écran, `null` si la portée était absente. */
export interface ControlePortee {
  cle: string
  cleTable: AdminConfigKey
  chemin: readonly string[]
  version: string | null
}

/**
 * **Les clés logiques dont la version de portée a changé** (story `backlog-sommaire-5`, AC4 ter).
 * Appelée par le lot sous le `FOR UPDATE`, par le client de la transaction, AVANT `verifier`.
 *
 * Le jeton est `md5` du texte jsonb du sous-objet, calculé DANS LA BASE, comme au GET
 * (`requeteVersionsAdmin`) : écrire l'autre monde ne le périme pas, et il ne bouge que si le monde
 * change (le cas ABA, monde remis à l'identique, passe : son contenu est le même). Jeton `null` : la
 * portée doit être absente ; ligne absente, `a.value` est NULL et la portée aussi.
 *
 * Exportée pour être jouée telle quelle sur une base réelle (preuve d'AC13), jamais recopiée.
 */
export async function conflitsDePortees(exec: ExecuteurRequete, controles: readonly ControlePortee[]): Promise<string[]> {
  if (controles.length === 0) return []
  const r = await exec.query(
    `SELECT v.cle
       FROM unnest($1::text[], $2::text[], $3::text[], $4::text[]) AS v(cle, cle_table, chemin, version)
       LEFT JOIN ${vm('admin_config')} a ON a.key = v.cle_table
      WHERE CASE WHEN v.version IS NULL THEN (a.value #> v.chemin::text[]) IS NOT NULL
                 ELSE md5((a.value #> v.chemin::text[])::text) IS DISTINCT FROM v.version END`,
    [
      controles.map((c) => c.cle),
      controles.map((c) => c.cleTable),
      controles.map((c) => litteralChemin(c.chemin)),
      controles.map((c) => c.version),
    ]
  )
  return [...new Set((r.rows as { cle: string }[]).map((l) => l.cle))]
}

/**
 * **La requête des versions servies par `GET /api/admin/config`** : le texte d'`updated_at` par clé
 * de table, et, pour chaque clé de table qui porte des portées, une colonne `jetons`
 * (`{ "layout_config_monde.espece": md5, … }`) calculée dans la base. Noms et chemins en paramètres.
 *
 * Exportée pour la preuve d'AC13 : le jeton servi au GET y est comparé à celui du `RETURNING`.
 */
export function requeteVersionsAdmin(): { sql: string; params: string[] } {
  const params: string[] = []
  const branches = [...new Set(PORTEES_VERSIONNEES.map((p) => p.cleTable))].map((cleTable) => {
    params.push(cleTable)
    const cle = `$${params.length}`
    const paires = PORTEES_VERSIONNEES.filter((p) => p.cleTable === cleTable).map((p) => {
      params.push(p.nom, litteralChemin(p.chemin))
      return `$${params.length - 1}::text, md5((value #> $${params.length}::text[])::text)`
    })
    return `WHEN ${cle} THEN jsonb_build_object(${paires.join(', ')})`
  })
  const jetons = branches.length > 0 ? `, CASE key ${branches.join(' ')} END AS jetons` : ''
  return { sql: `SELECT key, updated_at, updated_at::text AS version${jetons} FROM ${vm('admin_config')}`, params }
}

/** La clé de table qu'écrit une clé d'API, ou `null` si la clé n'est pas écrivable. */
export function cleTableDe(cle: string): AdminConfigKey | null {
  if (Object.hasOwn(ECRITURES_LOGIQUES, cle)) return ECRITURES_LOGIQUES[cle].cleTable
  return (ALLOWED_API_KEYS as readonly string[]).includes(cle) ? (cle as AdminConfigKey) : null
}

/** Corps d'un refus de valeur (422) : le texte historique, plus de quoi nommer la cause à l'écran. */
export interface CorpsRefusEcriture {
  error: string
  cle: string
  raison: string
  champ?: string
  /** Story `backlog-sommaire-5` : les chemins qu'un refus `layout_illisible` effacerait. */
  inconnus?: string[]
}

function corpsRefus(cle: string, r: RefusEcritureAdmin): CorpsRefusEcriture {
  const corps: CorpsRefusEcriture = { error: r.error, cle, raison: r.raison }
  if (r.champ) corps.champ = r.champ
  if (r.inconnus) corps.inconnus = r.inconnus
  return corps
}

export type PreparationApi =
  | { ok: true; cle: string; ecriture: EcritureAdminPreparee }
  | { ok: false; statut: 400 | 422; corps: { error: string } | CorpsRefusEcriture }

/**
 * Prépare l'écriture d'une clé d'API : clé logique, puis whitelist, puis validation. Aucune requête.
 * 400 pour une clé que la route ne sait pas écrire, 422 pour une valeur refusée.
 */
export function preparerEcritureApi(cle: string, data: unknown, options: OptionsPreparation = {}): PreparationApi {
  const logique = Object.hasOwn(ECRITURES_LOGIQUES, cle) ? ECRITURES_LOGIQUES[cle] : null
  if (!logique && !(ALLOWED_API_KEYS as readonly string[]).includes(cle)) {
    // Valider la clé contre la whitelist (runtime — TypeScript ne suffit pas)
    return { ok: false, statut: 400, corps: { error: 'Clé invalide' } }
  }
  const prep = logique ? logique.preparer(data, options) : preparerSection(cle as AdminConfigKey, data)
  if (!prep.success) {
    const statut = !logique && prep.error === 'Unknown section key' ? 400 : 422
    return { ok: false, statut, corps: statut === 400 ? { error: prep.error } : corpsRefus(cle, prep) }
  }
  return { ok: true, cle, ecriture: prep.ecriture }
}

/**
 * **Les invalidations d'une clé écrite, une seule fois et pour les deux routes** (AC6).
 * Appelée APRÈS l'écriture (après `COMMIT` dans un lot), une fois par clé.
 */
export function invaliderApresEcriture(cle: string): void {
  revalidateTag('admin-config', { expire: 0 })
  revalidatePath('/', 'layout')
  // Story 12-1 (A-2) : invalider le cache module-level des helpers appMode
  // co-localisé avec le revalidateTag existant — l'admin voit son changement
  // sans attendre le TTL. Un seul point d'invalidation cohérent.
  if (cle === 'app_mode') invalidateAppModeCache()
  // `features` (dont `default_year_start`) n'a plus de cache module-level : les fiches lisent
  // l'année dans la configuration effective, le `revalidateTag` suffit (story backlog-admin-03).
  // Les clés logiques de `features` et de `kpi_placement` n'ont donc rien de plus à invalider.
  // Story 14-4 : même discipline — `beta_features` est servi côté public via le cache
  // module-level de resolveBetaFeatures() (server-only, hors du cache taggé
  // `admin-config`). Sans cette ligne, Léa activerait une beta et ne la verrait
  // apparaître qu'après expiration du TTL (≤ 30 s).
  if (cle === 'beta_features') invalidateBetaFeaturesCache()
  // Story backlog-monde-par-defaut-url-racine — même discipline. SANS cette ligne, l'admin
  // clique sur « À l'ouverture… » et la racine `/` continue de servir l'ancien monde
  // pendant ≤ 30 s (TTL du cache module-level) : le piège n°1 de la story.
  if (cle === 'default_world') invalidateDefaultWorldCache()
  // Story analytics-1 : même discipline — `analytics_config` est servi côté serveur (route
  // pixel) via le cache module-level de getAnalyticsConfig(). Sans cette ligne, l'admin
  // activerait la mesure et le pixel resterait no-op jusqu'à expiration du TTL (≤ 30 s).
  if (cle === 'analytics_config') invalidateAnalyticsConfigCache()
  // Story backlog-perimetre-regnes-admin — même discipline. Sans cette ligne, l'admin
  // décoche un règne, l'écran affiche « Modifications enregistrées », et les données
  // du règne retiré continuent d'être servies jusqu'à ≤ 30 s (TTL) : lu comme un
  // réglage qui ne marche pas. La revalidation du catalogue suit (son cache serveur
  // est de 24 h — sans elle, l'arbre du vivant garderait le règne retiré une journée).
  if (cle === 'perimetre_regnes') {
    invalidatePerimetreRegnesCache()
    revalidateTag(CATALOGUE_CACHE_TAG, { expire: 0 })
  }
  // Story A7 (`backlog-perf-budget-clients-pool`, D3) — `fiche_config` est désormais LU sous
  // cache module-level (c'est ce qui retire le cinquième client des deux routes `stats`).
  // Sans cette ligne, l'admin relève son seuil de volume, l'écran affiche « enregistré », et
  // les fiches continuent de basculer en lecture seule pendant ≤ 30 s : exactement le piège
  // n°1 de `default_world`, à la même place.
  if (cle === 'fiche_config') invalidateFicheConfigCache()
  // Story `backlog-embed-sites-autorises` (AC5) — vide le cache du processus, que lisent l'écran
  // admin et le proxy. Sur un autre processus, il expire par TTL seul (≤ 30 s, AC11).
  if (cle === 'embed_config') invalidateEmbedConfigCache()
  // Story `backlog-territoires-6`, même discipline : sans cette ligne, l'admin enregistre un
  // seuil, recharge l'accueil, et la page sert l'ancienne empreinte jusqu'à ≤ 30 s.
  if (cle === 'seuil_emprise') {
    invalidateSeuilEmpriseCache()
    // Story `backlog-territoires-8` (D8T-3) : le seuil décide aussi de la proposabilité d'un type.
    invaliderTypesGeneriques()
    revalidatePath('/territoires')
  }
  // Story `backlog-zones-vides-1-reglage`, même discipline : sans cette ligne, l'admin montre les
  // zones sans observation et l'accueil sert l'ancien réglage jusqu'à ≤ 30 s.
  if (cle === 'zones_affichees') invalidateZonesAfficheesCache()
  // Story `backlog-statuts-s6` — la pastille des cards est résolue SERVEUR (route
  // catalogue, cache 24 h) : sans cette revalidation, la préférence de Liste rouge et
  // l'extinction de la pastille n'atteindraient les cards qu'au bout d'une journée.
  if (cle === 'statuts_config') revalidateTag(CATALOGUE_CACHE_TAG, { expire: 0 })
  // Story `backlog-lr-regionale-noms-de-lieux` (AC10) : la région de référence décide quelles LRR
  // le catalogue sert (filtre régional, pastille). Même raison, même remède.
  if (cle === 'region_ref') revalidateTag(CATALOGUE_CACHE_TAG, { expire: 0 })
}

/**
 * Invalidation APRÈS écriture, qui ne fait jamais échouer la réponse : la base est déjà écrite
 * (`COMMIT` passé), annoncer un échec ferait reposter l'écran pour rien et sauterait les
 * invalidations des clés suivantes. Une invalidation qui lève est journalisée.
 */
function invaliderSansEchec(cle: string): void {
  try {
    invaliderApresEcriture(cle)
  } catch (e) {
    console.error(`[admin/config] invalidation de cache impossible pour ${cle}:`, e)
  }
}

/** Réponse HTTP rendue par le noyau : la route la sérialise telle quelle. */
export interface ReponseEcriture {
  statut: number
  corps: unknown
}

/**
 * **Une clé, sans transaction** : la route unitaire. Un seul UPSERT est atomique par lui-même ;
 * la vérification d'antériorité et l'écriture partent sur le pool, comme avant la story.
 */
export async function ecrireUneCleAdmin(cle: string, data: unknown): Promise<ReponseEcriture> {
  // Story `backlog-sommaire-5` (AC4 quater) : une clé logique à portées n'est écrivable que par le
  // lot. Cette route n'ouvre pas de transaction : son `verifier` tournerait sans verrou, et elle ne
  // rend pas de version. Refus AVANT toute préparation, sans requête.
  if (Object.hasOwn(ECRITURES_LOGIQUES, cle) && ECRITURES_LOGIQUES[cle].chemins) {
    return { statut: 400, corps: { error: 'Écriture par lot seulement', cle } }
  }
  const prep = preparerEcritureApi(cle, data)
  if (!prep.ok) return { statut: prep.statut, corps: prep.corps }
  try {
    const r = await executerEcritureAdmin({ success: true, ecriture: prep.ecriture }, pool)
    if (!r.success) return { statut: r.statut ?? 422, corps: corpsRefus(cle, r) }
    invaliderSansEchec(cle)
    return { statut: 200, corps: { updated_at: r.updated_at } }
  } catch (e) {
    console.error(`[admin/config POST] ${cle} error:`, e)
    return { statut: 500, corps: { error: 'Erreur de sauvegarde' } }
  }
}

/**
 * Forme d'un jeton de version : le texte PostgreSQL d'un `timestamptz`
 * (`2026-10-03 09:12:44.123456+02`). Contrôlé AVANT `BEGIN` : un jeton mal formé ferait lever le
 * `::timestamptz` dans la transaction, donc un 500, là où c'est une requête invalide (400).
 */
const FORME_VERSION = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2}){0,2})?$/

/** Plages calendaires : la forme seule laisse passer `2026-13-45 99:99:99`, que `::timestamptz` refuse. */
function versionPlausible(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(v)
  if (!m) return false
  const [an, mois, jour, h, mi, sec] = m.slice(1).map(Number)
  if (mois < 1 || mois > 12 || h > 23 || mi > 59 || sec > 59) return false
  return jour >= 1 && jour <= new Date(Date.UTC(an, mois, 0)).getUTCDate()
}

/**
 * Forme du jeton d'une **portée** (story `backlog-sommaire-5`) : le md5 hexadécimal du sous-objet,
 * calculé dans la base. Un horodatage y est refusé (400) : c'est ce qui rend bruyant un brouillon
 * qui attacherait le jeton de la ligne au lieu de celui du monde.
 */
const FORME_JETON_PORTEE = /^[0-9a-f]{32}$/

/** Une entrée de lot telle que le corps la porte. */
export interface EntreeLot {
  key: unknown
  data: unknown
  version?: unknown
  /** Story `backlog-sommaire-5` : seul ce drapeau permet d'écraser un monde illisible. */
  ecraser_illisible?: unknown
}

function horodatageIso(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const d = v instanceof Date ? v : new Date(String(v))
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/**
 * **Le lot transactionnel** (AC2, AC3, AC5, AC6) : tout passe ou rien n'est écrit.
 *
 * 1. Forme du lot, clés, doublons, jetons : 400 sans requête.
 * 2. Validation de TOUTES les entrées (Zod, plafond d'images pur) : 422 sans requête.
 * 3. UN client du pool : `BEGIN`, verrou `FOR UPDATE` des clés de table dans un ordre fixe
 *    (deux lots concurrents ne s'interbloquent pas), contrôle des versions (409), droit
 *    d'antériorité des images sur la ligne verrouillée (422), écritures dans l'ordre du lot,
 *    `COMMIT`. Toute erreur : `ROLLBACK`. Le client est rendu dans un `finally`.
 * 4. Invalidations APRÈS `COMMIT`, une fois par clé.
 *
 * ⚠️ `NOW()` vaut l'heure de DÉBUT de transaction : toutes les clés d'un lot reçoivent le même
 * `updated_at`. C'est voulu (un enregistrement, une date).
 *
 * ⚠️ La transaction reste courte (validation hors transaction) : elle tient 1 des 5 connexions
 * du pool (`POOL_MAX`).
 */
export async function ecrireLotAdmin(changes: unknown): Promise<ReponseEcriture> {
  if (!Array.isArray(changes) || changes.length === 0) {
    return { statut: 400, corps: { error: 'Lot vide ou mal formé' } }
  }
  const entrees = changes as EntreeLot[]

  // ── 1. Clés, doublons, jetons : rien n'est préparé tant que le lot n'est pas bien formé.
  const vues = new Set<string>()
  const ecrituresEntieres = new Set<string>()
  const ecrituresChemin = new Set<string>()
  for (const e of entrees) {
    if (e === null || typeof e !== 'object' || typeof e.key !== 'string' || e.key === '' || e.data === undefined) {
      return { statut: 400, corps: { error: 'Missing key or data' } }
    }
    const cleTable = cleTableDe(e.key)
    if (!cleTable) return { statut: 400, corps: { error: 'Clé invalide', cle: e.key } }
    if (vues.has(e.key)) return { statut: 400, corps: { error: 'Clé présente deux fois dans le lot', cle: e.key } }
    vues.add(e.key)
    // ⛔ Une écriture ENTIÈRE d'une clé de table et une écriture de CHEMIN de la même clé, dans un
    // même lot : la seconde dépend de l'ordre, et l'une efface l'autre. Deux écritures de CHEMIN
    // (`features_fiche` et `features_especes`) touchent des feuilles disjointes : admises.
    const entiere = e.key === cleTable
    if (entiere ? ecrituresEntieres.has(cleTable) || ecrituresChemin.has(cleTable) : ecrituresEntieres.has(cleTable)) {
      return { statut: 400, corps: { error: 'Clé présente deux fois dans le lot', cle: e.key } }
    }
    ;(entiere ? ecrituresEntieres : ecrituresChemin).add(cleTable)
    // Une clé à portées a des jetons md5, les autres un horodatage : chacune sa forme.
    const aPortees = Object.hasOwn(ECRITURES_LOGIQUES, e.key) && ECRITURES_LOGIQUES[e.key].chemins !== undefined
    const versionLisible = (v: string) => (aPortees ? FORME_JETON_PORTEE.test(v) : FORME_VERSION.test(v) && versionPlausible(v))
    if (e.version !== undefined && e.version !== null && (typeof e.version !== 'string' || !versionLisible(e.version))) {
      return { statut: 400, corps: { error: 'Version illisible', cle: e.key } }
    }
    if (e.ecraser_illisible !== undefined && typeof e.ecraser_illisible !== 'boolean') {
      return { statut: 400, corps: { error: 'Drapeau illisible', cle: e.key } }
    }
  }

  // ── 2. Validation complète AVANT `BEGIN`.
  const preparees: {
    cle: string
    cleTable: AdminConfigKey
    version: string | null | undefined
    /** Le chemin jsonb versionné d'une entrée à portées ; absent : la version porte sur la ligne. */
    chemin?: readonly string[]
    ecriture: EcritureAdminPreparee
  }[] = []
  for (const e of entrees) {
    const prep = preparerEcritureApi(e.key as string, e.data, { ecraserIllisible: e.ecraser_illisible === true })
    if (!prep.ok) return { statut: prep.statut, corps: prep.corps }
    const chemins = Object.hasOwn(ECRITURES_LOGIQUES, prep.cle) ? ECRITURES_LOGIQUES[prep.cle].chemins : undefined
    const version = e.version as string | null | undefined
    let chemin: readonly string[] | undefined
    if (chemins && version !== undefined) {
      // Une version ne couvre qu'UNE portée. Sans version, plusieurs portées restent admises
      // (l'opérateur, la story 16) : rien n'est alors contrôlé.
      const portees = prep.ecriture.portees ?? []
      if (portees.length !== 1 || !Object.hasOwn(chemins, portees[0])) {
        return { statut: 400, corps: { error: 'Une version ne couvre qu’une portée', cle: prep.cle } }
      }
      chemin = chemins[portees[0]]
    }
    preparees.push({ cle: prep.cle, cleTable: prep.ecriture.cleTable, version, chemin, ecriture: prep.ecriture })
  }

  // ── 3. La transaction.
  const ac = vm('admin_config')
  const clesTable = [...new Set(preparees.map((p) => p.cleTable))].sort()
  let client: PoolClient
  try {
    client = await pool.connect()
  } catch (e) {
    console.error('[admin/config/batch POST] connexion au pool impossible:', e)
    return { statut: 500, corps: { error: 'Erreur de sauvegarde' } }
  }
  let detruireClient = false
  try {
    await client.query('BEGIN')
    // Verrou des lignes existantes, dans un ordre fixe. Une ligne absente n'est pas verrouillée :
    // l'`ON CONFLICT` de l'UPSERT tranche une création concurrente.
    await client.query(`SELECT key FROM ${ac} WHERE key = ANY($1::text[]) ORDER BY key FOR UPDATE`, [clesTable])

    // Contrôle des versions, EN SQL : jamais par un `Date` JS (milliseconde).
    const controlees = preparees.filter((p) => p.version !== undefined && !p.chemin)
    if (controlees.length > 0) {
      const conflits = await client.query(
        `SELECT v.key
           FROM unnest($1::text[], $2::text[]) AS v(key, version)
           LEFT JOIN ${ac} a ON a.key = v.key
          WHERE CASE WHEN v.version IS NULL THEN a.key IS NOT NULL
                     ELSE a.key IS NULL OR a.updated_at IS DISTINCT FROM v.version::timestamptz END`,
        [controlees.map((p) => p.cleTable), controlees.map((p) => p.version ?? null)]
      )
      const enConflit = new Set((conflits.rows as { key: string }[]).map((r) => r.key))
      if (enConflit.size > 0) {
        await client.query('ROLLBACK')
        const cles = [...new Set(controlees.filter((p) => enConflit.has(p.cleTable)).map((p) => p.cle))]
        return { statut: 409, corps: { error: 'conflit_version', cles } }
      }
    }

    // Story `backlog-sommaire-5` (AC4 ter) : la version d'une PORTÉE, sous le même verrou.
    const cles = await conflitsDePortees(
      client,
      preparees
        .filter((p) => p.version !== undefined && p.chemin)
        .map((p) => ({ cle: p.cle, cleTable: p.cleTable, chemin: p.chemin!, version: p.version ?? null }))
    )
    if (cles.length > 0) {
      await client.query('ROLLBACK')
      return { statut: 409, corps: { error: 'conflit_version', cles } }
    }

    // Ce qui a besoin de la ligne verrouillée (droit d'antériorité des images, refus d'écraser un
    // monde illisible), par le même client. 422 par défaut, le statut du refus sinon.
    for (const p of preparees) {
      const refusBase = p.ecriture.verifier ? await p.ecriture.verifier(client) : null
      if (refusBase) {
        await client.query('ROLLBACK')
        return { statut: refusBase.statut ?? 422, corps: corpsRefus(p.cle, refusBase) }
      }
    }

    const updatedAt: Record<string, string | null> = {}
    const versions: Record<string, string | null> = {}
    for (const p of preparees) {
      const ecrit = await p.ecriture.ecrire(client)
      updatedAt[p.cle] = horodatageIso(ecrit.updated_at)
      // Une écriture à portées rend un jeton par portée écrite, sous `<clé>.<portée>` : le nom que
      // le GET sert et que le brouillon relit. Jamais `versions[<clé>]`, qui ne contrôle rien.
      if (ecrit.jetons) for (const [portee, jeton] of Object.entries(ecrit.jetons)) versions[`${p.cle}.${portee}`] = jeton
      else versions[p.cle] = ecrit.version
    }
    await client.query('COMMIT')

    // ── 4. Après `COMMIT` seulement : une invalidation avant aurait pu servir l'ancienne valeur
    // relue entre-temps, et la remettre en cache pour le TTL.
    for (const p of preparees) invaliderSansEchec(p.cle)
    return { statut: 200, corps: { updated_at: updatedAt, versions } }
  } catch (e) {
    try {
      await client.query('ROLLBACK')
    } catch {
      // Connexion dans un état inconnu : elle ne retourne pas au pool.
      detruireClient = true
    }
    console.error('[admin/config/batch POST] error:', e)
    return { statut: 500, corps: { error: 'Erreur de sauvegarde' } }
  } finally {
    client.release(detruireClient || undefined)
  }
}
