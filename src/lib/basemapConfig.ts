// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { type CreditFond, creditValide, creditsDuFond, formaterCreditsHtml, MAX_CREDITS_FOND } from './carte/creditsCarte'
import { SURFACE_PAR_DEFAUT } from './themeResolve'
import { wmtsIgn } from './carte/wmtsIgn'

/**
 * Un fond custom tel que `basemaps.custom` le stocke. Ses crédits sont une donnée (`{ label,
 * href? }`), jamais du HTML ; sans crédit, le fond ne crédite personne, jamais son nom (story
 * backlog-carte-credits-2).
 */
export interface CustomBasemap {
  key: string
  name: string
  url: string
  dark?: boolean
  credits?: CreditFond[]
}

/**
 * La forme d'un fond du catalogue : un style vecteur (`style.json`) ou des tuiles raster. Un fond
 * libre ignore l'argument `cle` de `url` ; un fond `cle-maptiler` l'insère dans l'URL.
 */
export type SourceFond =
  | { kind: 'vecteur'; url: (cle: string) => string }
  | { kind: 'raster'; tiles: string; tileSize: 256 | 512; maxzoom: number }

/**
 * Un fond du catalogue. Ses crédits ne sont PAS ici : `CREDITS_CATALOGUE` (`carte/creditsCarte.ts`)
 * les porte, source unique pour l'écran et les exports.
 *
 * Les métadonnées sont du code, jamais des réglages admin : `admin_config['basemaps']` ne les
 * stocke pas (story backlog-fonds-libres-2).
 */
export interface BasemapDef {
  key: string
  name: string
  source: SourceFond
  /** `cle-maptiler` : le fond demande une clé MapTiler (champ de clé à l'écran Cartes). */
  acces: 'libre' | 'cle-maptiler'
  classe: 'recommande' | 'option' | 'commercial'
  usage: 'plan' | 'aerien' | 'topo'
  couverture: 'monde' | 'france'
  /** Vrai seulement pour un style au schéma OpenMapTiles (couche `building`, `render_height`). */
  batiments3d: boolean
  dark?: boolean  // true = fond sombre/satellite (contour polygone blanc par défaut)
  // true = ses conditions permettent de replier l'attribution derrière le (i) (`fondRepliable`)
  attributionRepliable?: boolean
}

/**
 * Catalogue des fonds de plan prédéfinis : seuls y entrent des fonds qui s'affichent et
 * créditent leurs ayants droit (story backlog-carte-credits-1).
 *
 * ## Ce que chaque fond déclare (story backlog-fonds-libres-2)
 *
 * Sa forme (`source` : style vecteur ou tuiles raster) et son accès (`acces`) sont séparés : un
 * style vecteur peut être libre. Puis sa `classe`, son `usage`, sa `couverture` et `batiments3d`.
 * Gardes : `fondsLibres.modeleCatalogue.test.ts` refuse un fond `libre` qui appelle
 * `api.maptiler.com`, et un fond `cle-maptiler` d'une autre classe que `commercial`.
 *
 * ## Défaut d'usine : OpenFreeMap Positron (story backlog-fonds-libres-4, D-F1, D-F2)
 *
 * Libre, sans clé ni compte, usage commercial permis. Service « AS-IS » à un seul opérateur : si
 * son style ne se charge pas, la carte bascule sur un style embarqué (`styleEmbarque`), jamais
 * sur un autre service tiers.
 *
 * ## Crédits : le catalogue seul (D-F7)
 *
 * Les attributions qu'un style vecteur distant porte, dans ses sources ou dans leur TileJSON, sont
 * neutralisées au chargement (`neutraliserAttributions`, appliqué par `chargerStyleFond`) : chaque
 * fond est crédité par `CREDITS_CATALOGUE` et le formateur, à l'écran comme à l'export.
 *
 * ## MapTiler (4 fonds) : jamais replié, sans logo, jamais sans clé
 *
 * Un fond MapTiler sans clé (ni `api_keys`, ni environnement) n'est ni proposé ni dessiné
 * (`fondServable`) : son style partirait sans clé, en erreur.
 *
 * Les conditions MapTiler (§6.7, maptiler.com/terms) exigent « © MapTiler © OpenStreetMap
 * contributors » visible « on any screen or medium » : `fondRepliable` refuse donc le repli
 * de l'attribution (décision D-M2). Le plan Free exige aussi le logo MapTiler :
 * **il n'est pas affiché**, en connaissance de cause (D-M2). Ne pas l'ajouter sans décision.
 *
 * ## Retirés le 2026-10-05, ne pas réintroduire tels quels
 *
 * - `osm-hot` : hôte `tile.openstreetmap.fr/hot` en 404, et le proxy `/api/tiles/hot` falsifiait
 *   un `Referer` pour contourner un blocage. Proxy supprimé.
 * - `carto-light`, `carto-dark` : sans clé, tuiles filigranées « API KEY REQUIRED » ; crédit
 *   « © CartoDB » sans OSM ; usage commercial plafonné, proxy et cache serveur interdits.
 * - `mapbox` : logo obligatoire, style `mapbox://` inopérant dans MapLibre sans `transformRequest`.
 * - `osm-standard` (retiré le 2026-10-12, D-F4) : la politique d'usage des tuiles de l'OSMF dit
 *   « Commercial services… access may be withdrawn at any point » et exige une attribution visible
 *   sans clic, alors que nos crédits sont repliés derrière le (i). Il était aussi le repli ultime
 *   du code, remplacé par Positron puis par le style embarqué.
 *
 * Une clé retirée encore stockée se résout à la LECTURE (`normaliserBasemapsConfig`), jamais
 * par une réécriture de la base ; l'écran admin la signale (`clesFondRetirees`) et la retire
 * au prochain enregistrement (`sanitizeStoredBasemaps`).
 *
 * ## IGN : Géoplateforme, Licence Ouverte 2.0
 *
 * `wxs.ign.fr` ne répond plus (NXDOMAIN) ; `data.geopf.fr` sert sans clé le Plan IGN (raster WMTS
 * PLANIGNV2 et styles vecteur `gris` et `standard`) et les photographies aériennes (WMTS
 * ORTHOIMAGERY.ORTHOPHOTOS, zoom 19). Le crédit (concédant et millésime `MILLESIME_IGN`, à revoir
 * chaque année) est dans `CREDITS_CATALOGUE`. « France » n'est pas un filtre : un fond IGN reste
 * proposable partout, l'écran admin dit sa couverture (D-F3, story backlog-fonds-libres-10).
 *
 * ## OpenFreeMap : Positron, Liberty, Bright (story backlog-fonds-libres-5)
 *
 * Mêmes conditions et mêmes crédits que Positron. Liberty porte sa propre couche de bâtiments 3D,
 * retirée au chargement (`retirerExtrusions`).
 *
 * ## En option : VersaTiles et OpenTopoMap (story backlog-fonds-libres-6, D-F4, D-F6)
 *
 * Libres, mais sans garantie : le serveur public VersaTiles se dit « demo » (limite par IP, usage
 * commercial non abordé, styles susceptibles de changer) ; OpenTopoMap est un projet de loisir.
 * Un fond `option` n'est jamais un repli : ni `FOND_PAR_DEFAUT`, ni dans `fondsParDefaut`, ni
 * choisi par `normaliserCleFond` pour une clé inconnue. L'admin le retient en connaissance de cause.
 * Leur attribution n'est pas repliable (`attributionRepliable` absent) : faute de décision, prudence.
 */

const maptiler = (style: string) => ({
  kind: 'vecteur' as const,
  url: (cle: string) => `https://api.maptiler.com/maps/${style}/style.json?key=${cle}`,
})
const MAPTILER = { acces: 'cle-maptiler', classe: 'commercial', couverture: 'monde', batiments3d: true } as const

const openfreemap = (style: string) => ({
  kind: 'vecteur' as const,
  url: () => `https://tiles.openfreemap.org/styles/${style}`,
})
const OPENFREEMAP = {
  acces: 'libre', classe: 'recommande', usage: 'plan', couverture: 'monde', batiments3d: true, attributionRepliable: true,
} as const

const planIgn = (style: 'gris' | 'standard') => ({
  kind: 'vecteur' as const,
  url: () => `https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/${style}.json`,
})
const IGN = {
  acces: 'libre', classe: 'recommande', couverture: 'france', batiments3d: false, attributionRepliable: true,
} as const

const versatiles = (style: 'gray' | 'muted' | 'colorful') => ({
  kind: 'vecteur' as const,
  url: () => `https://tiles.versatiles.org/assets/styles/${style}/style.json`,
})
const OPTION = { acces: 'libre', classe: 'option', couverture: 'monde', batiments3d: false } as const

// Ordre du sélecteur : les fonds libres recommandés, puis les fonds en option, puis les fonds à clé
// (stories backlog-fonds-libres-5 et 6).
export const PREDEFINED_BASEMAPS: BasemapDef[] = [
  { key: 'positron',    name: 'OpenFreeMap Positron', source: openfreemap('positron'), ...OPENFREEMAP },
  { key: 'liberty',     name: 'OpenFreeMap Liberty',  source: openfreemap('liberty'),  ...OPENFREEMAP },
  { key: 'bright',      name: 'OpenFreeMap Bright',   source: openfreemap('bright'),   ...OPENFREEMAP },
  { key: 'ign-gris',    name: 'Plan IGN gris',        source: planIgn('gris'),         ...IGN, usage: 'plan' },
  { key: 'ign-vecteur', name: 'Plan IGN vecteur',     source: planIgn('standard'),     ...IGN, usage: 'plan' },
  {
    key: 'ign', name: 'Plan IGN',
    source: { kind: 'raster', tiles: wmtsIgn('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), tileSize: 256, maxzoom: 22 },
    ...IGN, usage: 'plan',
  },
  {
    key: 'ign-ortho', name: 'Photographies aériennes IGN',
    source: { kind: 'raster', tiles: wmtsIgn('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), tileSize: 256, maxzoom: 19 },
    ...IGN, usage: 'aerien', dark: true,
  },
  { key: 'versatiles-gray',     name: 'VersaTiles Gray',     source: versatiles('gray'),     ...OPTION, usage: 'plan' },
  { key: 'versatiles-muted',    name: 'VersaTiles Muted',    source: versatiles('muted'),    ...OPTION, usage: 'plan' },
  { key: 'versatiles-colorful', name: 'VersaTiles Colorful', source: versatiles('colorful'), ...OPTION, usage: 'plan' },
  {
    key: 'versatiles-satellite', name: 'VersaTiles Satellite',
    source: { kind: 'raster', tiles: 'https://tiles.versatiles.org/tiles/satellite/{z}/{x}/{y}', tileSize: 256, maxzoom: 19 },
    ...OPTION, usage: 'aerien', dark: true,
  },
  {
    key: 'opentopomap', name: 'OpenTopoMap',
    source: { kind: 'raster', tiles: 'https://tile.opentopomap.org/{z}/{x}/{y}.png', tileSize: 256, maxzoom: 17 },
    ...OPTION, usage: 'topo',
  },
  { key: 'basic-v2',     name: 'MapTiler Clair',     source: maptiler('basic-v2'),   ...MAPTILER, usage: 'plan' },
  // Style d'imagerie sans couche `building` (mesuré le 2026-10-14, story backlog-fonds-libres-10).
  { key: 'satellite',    name: 'MapTiler Satellite', source: maptiler('satellite'),  ...MAPTILER, usage: 'aerien', dark: true, batiments3d: false },
  { key: 'streets-v2',   name: 'MapTiler Rues',      source: maptiler('streets-v2'), ...MAPTILER, usage: 'plan' },
  { key: 'outdoor-v2',   name: 'MapTiler Terrain',   source: maptiler('outdoor-v2'), ...MAPTILER, usage: 'topo' },
]

/** Un groupe de l'écran Cartes : les fonds libres d'un même usage. */
export interface GroupeFonds {
  usage: BasemapDef['usage']
  fonds: BasemapDef[]
}

const ORDRE_USAGES: readonly BasemapDef['usage'][] = ['plan', 'aerien', 'topo']

/**
 * Les fonds tels que l'écran Cartes les range (story backlog-fonds-libres-10, AC1) : les fonds
 * libres par usage (Plan, Vue aérienne, Topographie), les recommandés avant les fonds en option,
 * chacun dans l'ordre du catalogue ; les fonds commerciaux à part (D-F1). Un groupe vide est omis.
 * Dérivé des métadonnées : un fond ajouté au catalogue entre de lui-même dans son groupe.
 */
export function groupesFondsCatalogue(catalogue: readonly BasemapDef[] = PREDEFINED_BASEMAPS): {
  groupes: GroupeFonds[]
  commerciaux: BasemapDef[]
} {
  const libres = catalogue.filter(b => b.classe !== 'commercial')
  const groupes = ORDRE_USAGES.map(usage => ({
    usage,
    fonds: [
      ...libres.filter(b => b.usage === usage && b.classe === 'recommande'),
      ...libres.filter(b => b.usage === usage && b.classe === 'option'),
    ],
  })).filter(g => g.fonds.length > 0)
  return { groupes, commerciaux: catalogue.filter(b => b.classe === 'commercial') }
}

/**
 * Le fond dessine-t-il des bâtiments 3D ? Vrai seulement pour un fond du catalogue au schéma
 * OpenMapTiles (couche `building`). Un fond personnalisé ou une clé inconnue : faux, rien ne dit
 * ce que ses tuiles portent (story backlog-fonds-libres-10, D10-1).
 */
export function fondPorteBatiments3d(cle: string): boolean {
  return PREDEFINED_BASEMAPS.some(b => b.key === cle && b.batiments3d)
}

/** Les fonds dont la clé d'API est la clé MapTiler, dans l'ordre du catalogue. */
const CLES_FONDS_MAPTILER = PREDEFINED_BASEMAPS.filter(b => b.acces === 'cle-maptiler').map(b => b.key)

/**
 * La clé MapTiler que l'écran Cartes affiche dans son champ unique (story backlog-fonds-libres-10,
 * D10-2) : la première clé non vide des fonds MapTiler, dans l'ordre du catalogue ; `''` sinon.
 */
export function cleMaptilerSaisie(apiKeys: unknown): string {
  const cles = clesApi(apiKeys)
  for (const cle of CLES_FONDS_MAPTILER) {
    const v = cles[cle]
    if (typeof v === 'string' && v !== '') return v
  }
  return ''
}

/** Les fonds MapTiler portent-ils des clés différentes (config saisie fond par fond) ? */
export function clesMaptilerDivergentes(apiKeys: unknown): boolean {
  const cles = clesApi(apiKeys)
  const valeurs = new Set(CLES_FONDS_MAPTILER.map(c => cles[c]).filter(v => typeof v === 'string' && v !== ''))
  return valeurs.size > 1
}

/**
 * Pose la même clé pour les quatre fonds MapTiler, ou les retire toutes si `valeur` est vide : un
 * aller-retour (saisir puis effacer) rend les `api_keys` d'origine, sans `''` stocké.
 */
export function poserCleMaptiler(apiKeys: Record<string, string>, valeur: string): Record<string, string> {
  const suivant = { ...apiKeys }
  const cle = valeur.trim()
  for (const c of CLES_FONDS_MAPTILER) {
    if (cle) suivant[c] = cle
    else delete suivant[c]
  }
  return suivant
}

/**
 * Clé du repli final quand aucun fond n'est disponible pour le tenant, et défaut d'usine (D-F2) :
 * libre, mondial, sans clé.
 */
export const FOND_PAR_DEFAUT = 'positron'

/**
 * Les clés proposées au visiteur quand l'admin n'a rien réglé (`adminBasemapsConfig` nul) :
 * Positron, puis les fonds MapTiler du catalogue si la clé d'environnement est posée (D-F1 :
 * jamais en tête, jamais sans clé).
 * `cleMaptilerEnv` est passée par l'appelant (`MAPTILER_CONFIG.apiKey`) : le module reste pur.
 *
 * Seul repli du produit (story backlog-fonds-libres-3) : l'accueil, le sélecteur et la carte des
 * observations l'appellent tous trois, la garde `fondsLibres.repliUnique` refuse une copie locale.
 */
export function fondsParDefaut(cleMaptilerEnv: string): string[] {
  const maptiler = cleMaptilerEnv ? PREDEFINED_BASEMAPS.filter(b => b.acces === 'cle-maptiler').map(b => b.key) : []
  return [FOND_PAR_DEFAUT, ...maptiler]
}

/** Nom d'usine des fonds retirés, pour que l'écran admin dise lequel il écarte. */
export const FONDS_RETIRES: Record<string, string> = {
  'osm-hot': 'OSM Humanitaire',
  'carto-light': 'CartoDB Positron',
  'carto-dark': 'CartoDB Dark Matter',
  mapbox: 'Mapbox Streets',
  'osm-standard': 'OSM Standard',
}

type FondCustom = { key: string }
type ConfigFonds = { predefined?: readonly string[]; custom?: readonly FondCustom[]; api_keys?: unknown }
type Servable = (cle: string) => boolean

// ⚠️ JSONB lu tel quel : `custom` peut ne pas être un tableau, ou porter un élément sans clé.
const customValides = (custom: unknown): FondCustom[] =>
  Array.isArray(custom) ? custom.filter((c): c is FondCustom => !!c && typeof c.key === 'string') : []

const estDuCatalogue = (cle: string) => PREDEFINED_BASEMAPS.some(b => b.key === cle)
const estConnue = (cle: string, custom: readonly FondCustom[]) =>
  estDuCatalogue(cle) || custom.some(c => c.key === cle)

// ⚠️ JSONB lu tel quel : `api_keys` peut ne pas être un objet.
const clesApi = (apiKeys: unknown): Record<string, unknown> =>
  apiKeys && typeof apiKeys === 'object' && !Array.isArray(apiKeys) ? apiKeys as Record<string, unknown> : {}

/**
 * Le fond peut-il être dessiné ? Un fond à clé MapTiler exige une clé : celle que l'admin a posée
 * pour ce fond, ou celle de l'environnement. Tout autre fond l'est (story backlog-fonds-libres-4,
 * AC4). `cleMaptilerEnv` est passée par l'appelant (`MAPTILER_CONFIG.apiKey`) : le module reste pur.
 */
export function fondServable(cle: string, apiKeys: unknown, cleMaptilerEnv: string): boolean {
  const def = PREDEFINED_BASEMAPS.find(b => b.key === cle)
  if (def?.acces !== 'cle-maptiler') return true
  const cleAdmin = clesApi(apiKeys)[cle]
  return (typeof cleAdmin === 'string' && cleAdmin !== '') || !!cleMaptilerEnv
}

const servablePour = (config: ConfigFonds, cleMaptilerEnv: string): Servable =>
  (cle) => fondServable(cle, config.api_keys, cleMaptilerEnv)
const toutServable: Servable = () => true

function disponibles(config: ConfigFonds, servable: Servable): string[] {
  const retenus = config.predefined ?? []
  return [
    ...PREDEFINED_BASEMAPS.filter(b => retenus.includes(b.key) && servable(b.key)).map(b => b.key),
    ...customValides(config.custom).map(c => c.key),
  ]
}

// Un fond en option (service sans garantie) n'est jamais un repli (story backlog-fonds-libres-6, AC4).
const enOption = (cle: string) => PREDEFINED_BASEMAPS.some(b => b.key === cle && b.classe === 'option')

function normaliser(cle: string, config: ConfigFonds, servable: Servable): string {
  if (estConnue(cle, customValides(config.custom)) && servable(cle)) return cle
  return disponibles(config, servable).find(c => !enOption(c)) ?? FOND_PAR_DEFAUT
}

/**
 * Les clés proposées au visiteur, dans l'ordre du sélecteur : fonds du catalogue retenus par
 * l'admin (ordre du catalogue), puis fonds custom. Une clé retirée de `predefined` n'y est pas,
 * un fond MapTiler sans clé non plus (`fondServable`).
 */
export function fondsDisponibles(config: ConfigFonds, cleMaptilerEnv: string): string[] {
  return disponibles(config, servablePour(config, cleMaptilerEnv))
}

/**
 * Remplace une clé de fond inconnue (retirée du catalogue, ou custom supprimé) ou un fond MapTiler
 * sans clé par le premier fond disponible pour le tenant qui n'est pas en option, ou Positron à
 * défaut. Une clé connue et servable passe telle quelle, fond en option compris.
 *
 * ⚠️ Sans elle, `resolveBasemapStyle` sert Positron pour une clé inconnue : jamais une carte vide,
 * mais un fond que l'admin n'a peut-être pas retenu, absent du sélecteur.
 */
export function normaliserCleFond(cle: string, config: ConfigFonds, cleMaptilerEnv: string): string {
  return normaliser(cle, config, servablePour(config, cleMaptilerEnv))
}

/**
 * La configuration `basemaps` telle que le store la reçoit : `predefined` sans clé retirée,
 * `default` résolu (clé retirée ou fond MapTiler sans clé). Normalisation À LA LECTURE : la base
 * n'est jamais réécrite.
 */
export function normaliserBasemapsConfig<T extends { predefined: string[]; custom: FondCustom[]; default: string; api_keys?: unknown }>(
  config: T,
  cleMaptilerEnv: string,
): T {
  // ⚠️ JSONB lu tel quel : un champ peut manquer malgré le type. Absent, il reste absent.
  const stockes = Array.isArray(config.predefined) ? config.predefined : null
  const predefined = stockes ? stockes.filter(estDuCatalogue) : config.predefined
  const custom = Array.isArray(config.custom) ? config.custom : []
  const defaut = config.default
    ? normaliserCleFond(config.default, { predefined: stockes ?? [], custom, api_keys: config.api_keys }, cleMaptilerEnv)
    : config.default
  const predefinedInchange = !stockes || predefined.length === stockes.length
  if (predefinedInchange && defaut === config.default) return config
  return { ...config, predefined, default: defaut }
}

/**
 * Les clés retirées du catalogue (`FONDS_RETIRES`) que la configuration STOCKÉE porte encore,
 * dans `predefined`, `default`, `dark_basemaps`, `labels` ou `api_keys`, chacune une fois :
 * l'écran admin les signale avant que l'enregistrement ne les écarte. Une clé inconnue qui n'est
 * pas du catalogue retiré (un fond custom supprimé) n'est pas signalée comme « retirée ».
 */
export function clesFondRetirees(stockee: unknown): string[] {
  if (!stockee || typeof stockee !== 'object') return []
  const s = stockee as Record<string, unknown>
  const cles = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v) : [])
  const candidates = [
    ...(Array.isArray(s.predefined) ? s.predefined : []),
    ...(Array.isArray(s.dark_basemaps) ? s.dark_basemaps : []),
    ...(typeof s.default === 'string' && s.default ? [s.default] : []),
    ...cles(s.labels),
    ...cles(s.api_keys),
  ].filter((c): c is string => typeof c === 'string')
  return [...new Set(candidates.filter(c => Object.hasOwn(FONDS_RETIRES, c)))]
}

/**
 * Assainit la valeur STOCKÉE de `basemaps` avant que l'écran Cartes la re-poste : écarte les
 * clés retirées de chaque champ, retire les clés d'API devenues sans objet, résout `default`.
 *
 * ⚠️ Doctrine `sanitizeStored*` (`docs/admin-config/layers-config.md`) : PRÉSERVE L'ABSENCE.
 * Un champ absent reste absent, aucun défaut n'est matérialisé ; c'est à l'écran de décider
 * ce qu'il affiche pour un champ absent.
 */
export function sanitizeStoredBasemaps(stockee: unknown): Partial<{
  predefined: string[]
  dark_basemaps: string[]
  custom: CustomBasemap[]
  api_keys: Record<string, string>
  labels: Record<string, string>
  default: string
}> {
  if (!stockee || typeof stockee !== 'object' || Array.isArray(stockee)) return {}
  const s = stockee as Record<string, any>
  const custom = Array.isArray(s.custom) ? s.custom : undefined
  const connue = (cle: unknown) => typeof cle === 'string' && estConnue(cle, custom ?? [])
  const out: ReturnType<typeof sanitizeStoredBasemaps> = {}
  if (Array.isArray(s.predefined)) out.predefined = s.predefined.filter((c: unknown) => typeof c === 'string' && estDuCatalogue(c))
  if (Array.isArray(s.dark_basemaps)) out.dark_basemaps = s.dark_basemaps.filter(connue)
  if (custom) out.custom = custom.map(assainirCreditsDuFond)
  if (s.api_keys && typeof s.api_keys === 'object') {
    out.api_keys = Object.fromEntries(
      Object.entries(s.api_keys).filter(([cle]) => PREDEFINED_BASEMAPS.some(b => b.key === cle && b.acces === 'cle-maptiler')),
    ) as Record<string, string>
  }
  if (s.labels && typeof s.labels === 'object') {
    out.labels = Object.fromEntries(Object.entries(s.labels).filter(([cle]) => connue(cle))) as Record<string, string>
  }
  if (typeof s.default === 'string') {
    // ⚠️ Sans regard sur la clé MapTiler : l'admin peut retenir un fond MapTiler avant de poser sa
    // clé, l'enregistrement ne réécrit pas son choix. Seule une clé inconnue est résolue.
    out.default = s.default ? normaliser(s.default, { predefined: out.predefined, custom: custom ?? [] }, toutServable) : s.default
  }
  return out
}

/**
 * Les crédits d'un fond custom STOCKÉ, prêts à être re-postés (story backlog-carte-credits-2,
 * AC2) : une entrée invalide est écartée, trois au plus ; des crédits qui ne sont pas une liste
 * sont retirés. ⚠️ Préserve l'absence : un fond sans `credits` le reste, et rien n'est
 * matérialisé, surtout pas le nom du fond. Les entrées valides passent telles quelles.
 */
function assainirCreditsDuFond<T>(fond: T): T {
  if (!fond || typeof fond !== 'object' || !('credits' in fond)) return fond
  const { credits, ...reste } = fond as Record<string, unknown>
  if (!Array.isArray(credits)) return reste as T
  return { ...reste, credits: credits.filter(creditValide).slice(0, MAX_CREDITS_FOND) } as T
}

/**
 * Le fond affiché permet-il de replier son attribution derrière le (i) ?
 *
 * - MapTiler : non (CG §6.7, visible « on any screen or medium »).
 * - Fond custom : non, ses conditions sont inconnues du code.
 * - Clé inconnue : non, par prudence.
 * - Fonds OpenFreeMap et IGN : oui (OSMF, *Attribution Guidelines* pour les données ODbL ;
 *   Licence Ouverte 2.0).
 */
export function fondRepliable(cle: string, custom: readonly FondCustom[]): boolean {
  if (custom.some(c => c.key === cle)) return false
  return PREDEFINED_BASEMAPS.find(b => b.key === cle)?.attributionRepliable === true
}

/**
 * Détermine si un basemap est considéré comme "sombre" (satellite, dark matter…).
 * Consulte d'abord la liste des clés sombres configurée en admin (dark_basemaps),
 * puis le champ `dark` du basemap custom si applicable.
 */
export function isBasemapDark(
  key: string,
  darkKeys: string[],
  customBasemaps: { key: string; dark?: boolean }[]
): boolean {
  const custom = customBasemaps.find(c => c.key === key)
  if (custom) return custom.dark ?? false
  // Consulter d'abord le flag `dark` natif (satellite…), puis l'override admin
  const predefined = PREDEFINED_BASEMAPS.find(b => b.key === key)
  return (predefined?.dark ?? false) || darkKeys.includes(key)
}

type StyleSpec = { version: 8; glyphs?: string; sources: Record<string, unknown>; layers: unknown[] }

/**
 * ⛔ L'attribution n'est construite que par le formateur (garde `attributionGeoCablage`, R10).
 *
 * Le `maxzoom` du fond est posé sur la SOURCE (story backlog-fonds-libres-6, AC2) : au-delà,
 * MapLibre surzoome la dernière tuile au lieu de demander des tuiles absentes. Posé sur la couche,
 * il l'éteindrait (`maxzoom` de couche exclusif) : carte vide au zoom fin.
 */
function buildRasterStyle(tileUrl: string, credits: readonly CreditFond[], tileSize = 256, maxzoom = 22): StyleSpec {
  return {
    version: 8,
    // Sans glyphes, la couche texte des grappes (EspeceMap) lèverait une erreur sur un fond raster.
    glyphs: GLYPHES_EMBARQUES,
    sources: {
      'raster-tiles': { type: 'raster', tiles: [tileUrl], tileSize, maxzoom, attribution: formaterCreditsHtml(credits) },
    },
    layers: [{ id: 'raster-layer', type: 'raster', source: 'raster-tiles', minzoom: 0 }],
  }
}

/**
 * Glyphes du style embarqué. Seule couche texte du produit : le compte des grappes de la carte des
 * fiches (`EspeceMap`), en « Noto Sans Regular », police servie par OpenFreeMap et par MapTiler.
 * Ils ne sont demandés que si une telle couche s'affiche : sans elle, le style embarqué ne fait
 * aucune requête.
 */
const GLYPHES_EMBARQUES = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf'

/**
 * Le style embarqué : un fond uni, aucune source, aucune tuile (story backlog-fonds-libres-4, AC5).
 * Les cartes sont créées dessus, puis `chargerStyleFond` charge le fond ; si le style distant
 * échoue, c'est sur lui que la carte bascule, au lieu de rester blanche.
 */
export function styleEmbarque(couleur: string = SURFACE_PAR_DEFAUT): StyleSpec {
  return {
    version: 8,
    glyphs: GLYPHES_EMBARQUES,
    sources: {},
    layers: [{ id: 'fond-embarque', type: 'background', paint: { 'background-color': couleur } }],
  }
}

/**
 * Le style d'un fond, ses attributions distantes remplacées par celle du formateur (D-F7). Pur :
 * c'est le corps du `transformStyle` de `chargerStyleFond`.
 *
 * ⚠️ L'attribution est POSÉE sur chaque source, pas seulement retirée : un style vecteur la tient
 * souvent de son TileJSON (`url`), que MapLibre lit après le style, et une option de source
 * explicite prime sur le TileJSON. La même mention sur chaque source : MapLibre dédoublonne, une
 * seule s'affiche, quelle que soit la source visible au zoom courant.
 */
export function neutraliserAttributions<S extends { sources?: Record<string, unknown> }>(
  style: S,
  credits: readonly CreditFond[],
): S {
  const sources = Object.fromEntries(
    Object.entries(style.sources ?? {}).map(([id, source]) => [id, { ...(source as object), attribution: formaterCreditsHtml(credits) }]),
  )
  return { ...style, sources }
}

/**
 * Le style d'un fond sans ses couches `fill-extrusion` (story backlog-fonds-libres-5, AC5). Pur :
 * `chargerStyleFond` l'applique dans son `transformStyle` aux fonds libres du catalogue, pour que
 * la case « Bâtiments 3D » reste seule maîtresse des bâtiments.
 *
 * ⚠️ Liberty porte une `fill-extrusion` d'id `building-3d` (mesuré le 2026-10-12), l'id même de la
 * couche que la case ajoute (`Map.tsx`) : gardée, elle s'afficherait case décochée, et l'ajout de
 * la case lèverait une collision d'id. MapTiler Rues porte aussi la sienne : statu quo MapTiler
 * (story backlog-fonds-libres-1), elle n'est pas retirée.
 */
export function retirerExtrusions<S extends { layers?: readonly unknown[] }>(style: S): S {
  if (!Array.isArray(style.layers)) return style
  const layers = style.layers.filter((l) => (l as { type?: unknown } | null)?.type !== 'fill-extrusion')
  return { ...style, layers }
}

/**
 * La clé du fond que `resolveBasemapStyle` dessine RÉELLEMENT pour `cle` : elle-même pour un fond
 * custom ou prédéfini, Positron pour le repli. C'est ce fond qu'un export crédite (story
 * `backlog-carte-credits-3`, AC2) : créditer la clé demandée laisserait sans mention une carte
 * dessinée sur Positron.
 */
export function fondDessine(cle: string, custom: readonly { key: string }[]): string {
  if (custom.some(c => c.key === cle)) return cle
  return estDuCatalogue(cle) ? cle : FOND_PAR_DEFAUT
}

/**
 * Résout le style MapLibre pour un fond de plan donné.
 * - Retourne une URL string pour les fonds vectoriels (OpenFreeMap, Plan IGN vecteur, VersaTiles, MapTiler)
 * - Retourne un objet StyleSpec inline pour les fonds raster (Plan IGN v2, photographies IGN,
 *   VersaTiles Satellite, OpenTopoMap, custom XYZ)
 * - Repli sur Positron pour une clé inconnue (story backlog-fonds-libres-4, AC5)
 *
 * ⛔ Un fond custom est crédité par ses `credits`, jamais par son nom : sans crédit, son
 * attribution est vide (story backlog-carte-credits-2, AC4).
 */
export function resolveBasemapStyle(
  key: string,
  apiKeys: Record<string, string>,
  customBasemaps: readonly CustomBasemap[]
): string | StyleSpec {
  // 1. Fonds personnalisés XYZ
  const custom = customBasemaps.find(c => c.key === key)
  if (custom) return buildRasterStyle(custom.url, creditsDuFond(key, { custom: customBasemaps }))

  // 2. Fonds prédéfinis
  const def = PREDEFINED_BASEMAPS.find(b => b.key === key) ?? PREDEFINED_BASEMAPS.find(b => b.key === FOND_PAR_DEFAUT)!

  if (def.source.kind === 'vecteur') {
    // Vecteur : un fond à clé MapTiler sans clé admin part sans clé, et `styleDuFond` injecte
    // MAPTILER_CONFIG.apiKey en amont, c'est lui qui prend la décision finale.
    return def.source.url(apiKeys[def.key] ?? '')
  }

  const { tiles, tileSize, maxzoom } = def.source
  return buildRasterStyle(tiles, creditsDuFond(def.key, {}), tileSize, maxzoom)
}

/**
 * Le style d'un fond tel qu'une carte affichée le dessine : `resolveBasemapStyle`, plus le repli
 * MapTiler sur la clé d'environnement quand l'admin n'en a pas posé. `cleMaptilerEnv` est passée
 * par l'appelant (`MAPTILER_CONFIG.apiKey`) : le module reste pur.
 * Partagé par la carte d'accueil et du territoire (`Map.tsx`) et la carte des fiches (`EspeceMap`).
 */
export function styleDuFond(
  cle: string,
  apiKeys: Record<string, string>,
  custom: readonly CustomBasemap[],
  cleMaptilerEnv: string,
): string | StyleSpec {
  const def = PREDEFINED_BASEMAPS.find(b => b.key === cle && b.acces === 'cle-maptiler')
  if (def?.source.kind === 'vecteur' && !apiKeys[cle] && cleMaptilerEnv) return def.source.url(cleMaptilerEnv)
  return resolveBasemapStyle(cle, apiKeys, custom)
}

/** Ce qu'une carte sans sélecteur de fond sait du tenant : le fond à dessiner et de quoi le résoudre. */
export interface FondCarteTenant {
  cle: string
  apiKeys: Record<string, string>
  custom: CustomBasemap[]
  /**
   * Le fond est-il sombre (`isBasemapDark`, liste `dark_basemaps` du tenant comprise) ? Choisit le
   * ton de la couleur des contours du thème sur la carte (backlog-admin-28, AC3).
   */
  sombre: boolean
}

/**
 * Le fond d'une carte qui n'offre pas de sélecteur (carte des fiches) : le fond par défaut du
 * tenant, normalisé comme celui du store (`normaliserCleFond`), avec ses clés d'API et ses fonds
 * custom. Sans configuration : le défaut du produit (`FOND_PAR_DEFAUT`). Un fond MapTiler sans clé
 * se lit Positron (`fondServable`).
 * Calculé côté serveur (backlog-carte-credits-4, AC1) ; ne porte que des données sérialisables.
 */
export function fondCarteTenant(
  basemaps: Partial<{ predefined: string[]; custom: CustomBasemap[]; api_keys: Record<string, string>; default: string; dark_basemaps: string[] }> | null | undefined,
  cleMaptilerEnv: string,
): FondCarteTenant {
  // ⚠️ JSONB lu tel quel : chaque champ peut être absent ou d'un autre type que déclaré.
  const custom = (Array.isArray(basemaps?.custom) ? basemaps.custom : []).filter(
    (c): c is CustomBasemap => !!c && typeof c.key === 'string',
  )
  const apiKeys = basemaps?.api_keys && typeof basemaps.api_keys === 'object' && !Array.isArray(basemaps.api_keys)
    ? basemaps.api_keys
    : {}
  const predefined = Array.isArray(basemaps?.predefined) ? basemaps.predefined : []
  const defaut = typeof basemaps?.default === 'string' ? basemaps.default : ''
  const sombres = (Array.isArray(basemaps?.dark_basemaps) ? basemaps.dark_basemaps : []).filter((k): k is string => typeof k === 'string')
  const cle = normaliserCleFond(defaut, { predefined, custom, api_keys: apiKeys }, cleMaptilerEnv)
  return { cle, apiKeys, custom, sombre: isBasemapDark(cle, sombres, custom) }
}
