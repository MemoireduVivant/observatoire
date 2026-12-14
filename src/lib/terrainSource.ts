// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Source d'élévation (MNT) du relief 3D — story `backlog-carte-terrain-3d` (T1).
 *
 * ⚠️ **Noyau PUR, aucun `pool`, aucun `maplibre-gl`** : ce module est lu par la Sidebar (Client
 * Component) *et* par `Map.tsx`. Il n'existe que pour qu'une seule et même réponse serve aux
 * deux questions « peut-on afficher le relief ici ? » et « avec quelle source ? ». Les
 * dédoubler, c'est garantir qu'un jour la sidebar propose un toggle que la carte ne sait pas
 * honorer.
 *
 * ⚠️ **Le surcoût réseau est réel et mesuré** (M4, 2026-08-03) : le DEM **s'ajoute** au
 * vecteur, il ne le remplace pas — ≈ **+2,3× le poids par tuile en montagne**, +1,5× en
 * plaine. Le relief maximise l'entropie donc le poids : **la cible AuRA est le pire cas**.
 * C'est pourquoi le défaut tenant est OFF (`layersConfig.defaults.terrain3d`), et pourquoi il
 * doit le rester tant que le quota du plan MapTiler (M5) et le ratio de requêtes par session
 * réelle (M6) ne sont pas chiffrés.
 *
 * ## La source d'altitude est choisie par l'admin (story `backlog-fonds-libres-8-relief-sans-cle`)
 *
 * Le relief ne dépend PAS du fond de plan : MapLibre drape n'importe quel fond sur une source
 * `raster-dem` (D-F9). L'admin choisit la source dans `layers_config.relief` ; absent, le défaut
 * d'usine dépend de la clé MapTiler d'environnement (statu quo d'une instance qui l'a posée,
 * aucun relief servi d'office sinon). Une seule fonction décide : `sourceReliefResolue`.
 * Comparées à l'œil et en altitude le 2026-10-14 (Matheysine, Écrins), MapTiler et Mapterhorn
 * se lisent avec les mêmes constantes d'exagération et d'ombrage : elles restent globales.
 *
 * ## L'estompage IGN, un relief à plat (story `backlog-fonds-libres-9-estompage-ign`)
 *
 * Quatrième choix de la même liste, exclusif avec les sources 3D. Ce n'est pas une source
 * d'altitude : c'est une image d'ombrage calculée par l'IGN, posée en couche `raster`
 * semi-transparente. Pas de `setTerrain`, pas d'inclinaison (`reliefIncline`), mais le même
 * garde-fou sous analyse que l'ombrage 3D (`shouldRenderHillshade`).
 */
import { MAPTILER_CONFIG } from '@/config/maptiler'
import { CREDITS_RELIEF, formaterCreditsHtml, type CreditFond } from '@/lib/carte/creditsCarte'
import { wmtsIgn } from '@/lib/carte/wmtsIgn'

/**
 * TileJSON du jeu terrain-RGB.
 *
 * ⚠️ **On déclare la source par `url:` pointant ce TileJSON, JAMAIS par un `tiles: […]` doublé
 * d'un `tileSize` codé en dur** (M1). Le jeu `terrain-rgb-v2` est servi en `scale: 2.0`,
 * c'est-à-dire en **tuiles de 512 px** : le `tileSize: 256` de l'exemple officiel MapLibre est
 * **faux pour cette source** et produirait un relief à la mauvaise échelle horizontale — des
 * pentes crédibles, au mauvais endroit, sans la moindre erreur console. Le TileJSON porte déjà
 * `maxzoom: 14`, le format et l'échelle : le laisser parler est le seul montage qui ne peut
 * pas se désynchroniser du fournisseur.
 */
export const TERRAIN_DEM_TILEJSON = 'https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json'

/** Id de la source `raster-dem` dans le style — partagé par l'ajout et la ré-hydratation. */
export const TERRAIN_SOURCE_ID = 'terrain-dem'

/** Les sources d'altitude du catalogue. AWS Terrain Tiles est écarté (crédits, voir `CREDITS_RELIEF`). */
export type CleSourceRelief3d = 'maptiler' | 'mapterhorn'
/** Les sources de relief : les sources d'altitude, plus l'estompage IGN, rendu à plat. */
export type CleSourceRelief = CleSourceRelief3d | 'ign-estompage'

/**
 * Les valeurs de `layers_config.relief` : une source, ou aucun relief. L'ordre est celui de l'écran
 * admin : la source libre avant MapTiler, qui n'est jamais mis en avant (D-F1).
 */
export const CHOIX_RELIEF = ['aucune', 'mapterhorn', 'ign-estompage', 'maptiler'] as const
export type ChoixRelief = (typeof CHOIX_RELIEF)[number]

export const estChoixRelief = (v: unknown): v is ChoixRelief =>
  typeof v === 'string' && (CHOIX_RELIEF as readonly string[]).includes(v)

interface SourceReliefCommune {
  acces: 'libre' | 'cle-maptiler'
  classe: 'option' | 'commercial'
  /** Ce que la source couvre ; dit à l'admin, jamais un filtre (D-F3). */
  couverture: 'monde' | 'france'
  credits: readonly CreditFond[]
}

/** Une source d'altitude `raster-dem`, drapée par `setTerrain` : la vue s'incline. */
export interface SourceRelief3d extends SourceReliefCommune {
  cle: CleSourceRelief3d
  dimension: '3d'
  /** URL du TileJSON ; `cleMaptiler` n'est lue que par MapTiler. */
  tilejson: (cleMaptiler: string) => string
  encoding: 'terrarium' | 'mapbox'
  /** Posé quand le TileJSON ne le déclare pas : MapLibre retomberait sur 22 et demanderait des tuiles absentes. */
  maxzoom?: number
}

/** Une image d'ombrage `raster`, posée à plat sous les territoires. */
export interface SourceRelief2d extends SourceReliefCommune {
  cle: 'ign-estompage'
  dimension: '2d'
  /** Gabarit d'URL des tuiles : un WMTS n'a pas de TileJSON. */
  tiles: string
  tileSize: 256
  maxzoom: number
}

export type SourceRelief = SourceRelief3d | SourceRelief2d

const SOURCES_RELIEF_3D: Readonly<Record<CleSourceRelief3d, SourceRelief3d>> = {
  maptiler: {
    cle: 'maptiler',
    dimension: '3d',
    tilejson: (cleMaptiler) => `${TERRAIN_DEM_TILEJSON}?key=${cleMaptiler}`,
    // Encodage Mapbox Terrain-RGB (le défaut MapLibre, explicite pour le lecteur).
    encoding: 'mapbox',
    acces: 'cle-maptiler',
    classe: 'commercial',
    couverture: 'monde',
    credits: CREDITS_RELIEF.maptiler,
  },
  mapterhorn: {
    cle: 'mapterhorn',
    dimension: '3d',
    // TileJSON mesuré le 2026-10-14 : terrarium, webp 512 px, aucun `maxzoom` déclaré ; z17 répond
    // 200, z18 répond 404. Classé « Option » faute de conditions d'usage publiées (D-F5).
    tilejson: () => 'https://tiles.mapterhorn.com/tilejson.json',
    encoding: 'terrarium',
    maxzoom: 17,
    acces: 'libre',
    classe: 'option',
    couverture: 'monde',
    credits: CREDITS_RELIEF.mapterhorn,
  },
}

export const SOURCES_RELIEF: Readonly<{
  maptiler: SourceRelief3d
  mapterhorn: SourceRelief3d
  'ign-estompage': SourceRelief2d
}> = {
  ...SOURCES_RELIEF_3D,
  'ign-estompage': {
    cle: 'ign-estompage',
    dimension: '2d',
    // Mesuré le 2026-10-14 : style unique `estompage_grayscale`, matrice `PM_0_15`, png de 256 px,
    // z15 répond 200, z16 répond 404 ; hors de France, tuiles en 404 (MapLibre les tait). Calculé
    // sur la BD ALTI 25 m, deux soleils (GetCapabilities). Classé « Option » : France seule.
    tiles: wmtsIgn('ELEVATION.ELEVATIONGRIDCOVERAGE.SHADOW', 'image/png', 'estompage_grayscale', 'PM_0_15'),
    tileSize: 256,
    maxzoom: 15,
    acces: 'libre',
    classe: 'option',
    couverture: 'france',
    credits: CREDITS_RELIEF['ign-estompage'],
  },
}

/**
 * La source d'altitude servie, ou `null` si l'instance n'a pas de relief.
 *
 * - `relief` absent ou illisible : MapTiler si la clé d'environnement est posée (statu quo),
 *   aucun relief sinon (D-F9 : sans clé, rien n'est servi d'office) ;
 * - `'aucune'` : aucun relief ;
 * - `'maptiler'` sans clé : aucun relief, normalisé ici, jamais réparé en base ;
 * - `'mapterhorn'` : Mapterhorn, avec ou sans clé.
 *
 * `cleMaptilerEnv` est passée par l'appelant (`MAPTILER_CONFIG.apiKey`) : la règle reste pure.
 */
export function sourceReliefResolue(relief: unknown, cleMaptilerEnv: string): CleSourceRelief | null {
  const choix: ChoixRelief = estChoixRelief(relief) ? relief : cleMaptilerEnv ? 'maptiler' : 'aucune'
  if (choix === 'aucune') return null
  if (SOURCES_RELIEF[choix].acces === 'cle-maptiler' && !cleMaptilerEnv) return null
  return choix
}

/**
 * Le relief est-il servable sur cette instance ? `relief` est `layers_config.relief` (résolu) ;
 * sans argument, le défaut d'usine.
 *
 * ⚠️ **Une instance sans source d'altitude existe** (pas de clé MapTiler, aucune source choisie) :
 * lui proposer l'interrupteur donnerait une carte qui casse au clic. La réponse est donc
 * consommée comme `suppressed` par la Sidebar (D4), **jamais comme un `&&` ré-inliné au rendu**
 * — sinon le noyau de composition reste aveugle et un tenant qui ne garde que ce bloc obtient
 * l'encart « Couches » vide.
 */
export function isTerrainAvailable(relief?: unknown): boolean {
  return sourceReliefResolue(relief, MAPTILER_CONFIG.apiKey) !== null
}

/**
 * Le relief servi se lit-il à plat (estompage) ? `relief` est `layers_config.relief` (résolu).
 * Faux sans source : la sidebar garde alors son libellé « Relief 3D » (bloc masqué de toute façon).
 */
export function reliefAPlat(relief?: unknown): boolean {
  const cle = sourceReliefResolue(relief, MAPTILER_CONFIG.apiKey)
  return cle !== null && !reliefIncline(cle)
}

/** URL du TileJSON de la source d'altitude servie, clé incluse pour MapTiler. `null` sans source d'altitude. */
export function terrainDemUrl(relief?: unknown): string | null {
  const cle = sourceReliefResolue(relief, MAPTILER_CONFIG.apiKey)
  if (!cle) return null
  const source = SOURCES_RELIEF[cle]
  return source.dimension === '3d' ? source.tilejson(MAPTILER_CONFIG.apiKey) : null
}

/**
 * La source servie incline-t-elle la vue ? Vrai pour une source d'altitude (`setTerrain`, pitch
 * imposé), faux pour l'estompage, rendu à plat, et sans source. Seul prédicat lu par la carte
 * (pitch, terrain) et par la sidebar (libellé de l'interrupteur).
 */
export function reliefIncline(cle: CleSourceRelief | null): cle is CleSourceRelief3d {
  return cle !== null && SOURCES_RELIEF[cle].dimension === '3d'
}

/** La source `raster-dem` posée par la carte. */
export interface SpecSourceRelief {
  type: 'raster-dem'
  url: string
  encoding: 'terrarium' | 'mapbox'
  maxzoom?: number
  attribution: string
}

/**
 * La source `raster-dem` de `cle`, prête pour `addSource`.
 *
 * ⚠️ MapLibre fait primer une option explicite sur le TileJSON (`load_tilejson.ts`, vérifié en
 * 5.24.0). D'où ce qui est posé, et ce qui ne l'est pas :
 * - `attribution` : le crédit du catalogue passé par le formateur (R10, D-F7), à la place de
 *   celui du TileJSON ;
 * - `encoding` : celui de la source. Une source terrarium lue en mapbox donne des altitudes
 *   fausses, sans erreur ;
 * - `maxzoom` : seulement quand le TileJSON ne le déclare pas ;
 * - **jamais `tileSize` ni `tiles`** (M1) : une taille fausse primerait sur celle du TileJSON et
 *   produirait un relief à la mauvaise échelle horizontale.
 */
export function specSourceRelief(cle: CleSourceRelief3d, cleMaptilerEnv: string = MAPTILER_CONFIG.apiKey): SpecSourceRelief {
  const source = SOURCES_RELIEF[cle]
  return {
    type: 'raster-dem',
    url: source.tilejson(cleMaptilerEnv),
    encoding: source.encoding,
    ...(source.maxzoom !== undefined ? { maxzoom: source.maxzoom } : {}),
    attribution: formaterCreditsHtml(source.credits),
  }
}

/** Ids de la source et de la couche d'estompage (deux espaces de noms distincts dans MapLibre). */
export const ESTOMPAGE_SOURCE_ID = 'relief-estompage'
export const ESTOMPAGE_LAYER_ID = 'relief-estompage'

/** Opacité de l'estompage, celle du banc d'essai. Une constante, jamais un réglage admin. */
export const ESTOMPAGE_OPACITE = 0.35

/** La source `raster` posée par la carte. */
export interface SpecSourceEstompage {
  type: 'raster'
  tiles: string[]
  tileSize: 256
  maxzoom: number
  attribution: string
}

/**
 * La source `raster` de l'estompage IGN, prête pour `addSource`.
 *
 * ⚠️ À l'inverse des sources 3D (règle M1), `tiles` et `tileSize` sont OBLIGATOIRES : un WMTS n'a
 * pas de TileJSON qui parlerait à leur place. `maxzoom: 15` aussi : au-delà, l'IGN répond 404 et
 * MapLibre sur-échantillonne la tuile z15. L'attribution est celle du catalogue, par le formateur (R10).
 */
export function specSourceEstompage(): SpecSourceEstompage {
  const source = SOURCES_RELIEF['ign-estompage']
  return {
    type: 'raster',
    tiles: [source.tiles],
    tileSize: source.tileSize,
    maxzoom: source.maxzoom,
    attribution: formaterCreditsHtml(source.credits),
  }
}

/**
 * Exagération du relief.
 *
 * ⚠️ **Verrouillée à 1 dès qu'une analyse cartographique est active** — garde-fou n°2 de la
 * revue UX, et il n'est pas cosmétique : l'ombrage d'un versant assombrit une commune
 * en pente, or sur une rampe séquentielle **plus foncé = plus de valeur**. Le relief raconte
 * alors une histoire quantitative qu'il n'a pas, de façon invisible et convaincante. À
 * exagération 1, la déformation reste géométrique et l'ombre reste discrète.
 *
 * ⚠️ **Ce n'est PAS un réglage admin** : « exagération réglable par l'admin » est explicitement
 * hors périmètre du lot (pente savonneuse à huit stories). Deux valeurs, décidées ici, point.
 */
export const TERRAIN_EXAGGERATION_NUE = 1.4
export const TERRAIN_EXAGGERATION_SOUS_ANALYSE = 1

export function terrainExaggeration(analyseActive: boolean): number {
  return analyseActive ? TERRAIN_EXAGGERATION_SOUS_ANALYSE : TERRAIN_EXAGGERATION_NUE
}

/**
 * Pitch imposé à l'ACTIVATION du relief (D9).
 *
 * ⚠️ **Un MNT à `pitch: 0` est quasi invisible** : `setTerrain` ne produit alors qu'une
 * déformation planaire. Ne PAS raisonner par analogie avec `buildings3d`, qui est spectaculaire
 * à plat parce qu'une `fill-extrusion` a des **faces latérales qui s'ombrent** — un MNT drapé
 * n'en a pas. L'analogie « tout bloc 3D a besoin d'inclinaison » est morte, et avec elle l'idée
 * d'une couche caméra partagée entre les deux toggles : elle n'aurait qu'un seul client.
 *
 * ⚠️ **Le pitch EST restauré au décochage** — D9 disait l'inverse (« jamais restauré, mémoriser
 * le pitch antérieur est un état de plus pour un gain nul ») et cette règle a été **révoquée le
 * 2026-08-04** sur défaut remonté : décocher laissait une carte inclinée **sans** relief, la
 * mention « Vue inclinée » en légende (elle suit le pitch, jamais le toggle — `useMapPitched`),
 * et aucune affordance pour revenir à plat, `Ctrl`+glisser n'étant pas découvrable.
 * L'argument de D9 vaut pour un pitch que le visiteur a posé lui-même ; il ne valait pas pour
 * celui que le toggle a imposé. La règle est donc l'**emprunt** : le relief mémorise le pitch
 * d'avant activation *quand c'est lui qui incline* et le rend au décochage — s'il n'a rien
 * emprunté (pitch déjà ≥ `TERRAIN_PITCH`), il ne touche à rien. Implémentation : `Map.tsx`,
 * `pitchEmprunteRef` ; verrou : `src/components/__tests__/Map.terrainPitch.test.tsx`.
 *
 * L'emprunt peut être ANNULÉ avant le décochage (story backlog-carte-orientation-nord-inclinaison,
 * D5) : par le clic « Remettre à plat », qui décoche aussi un relief qui incline (règle A), et par
 * un geste du visiteur sur l'inclinaison, reconnu à son `originalEvent` (règle B). La caméra
 * appartient à celui qui l'a touchée en dernier. ⛔ Jamais par une garde de position (« la caméra
 * est-elle encore à `TERRAIN_PITCH` ? ») : révoquée le 2026-08-04, voir ci-dessus.
 */
export const TERRAIN_PITCH = 55

/** Id de la couche d'ombrage — partagé par l'ajout, le retrait et la ré-hydratation. */
export const HILLSHADE_LAYER_ID = 'terrain-hillshade'

/** Force de l'ombrage. Mesurée à l'œil sur la Matheysine : 0,5 donne le volume sans noircir. */
export const HILLSHADE_EXAGGERATION = 0.5

/**
 * Faut-il rendre l'ombrage du relief ?
 *
 * ⚠️ **La règle est CONDITIONNELLE, et le premier jet de cette story l'a sur-appliquée.**
 * L'énoncé exact du garde-fou UX est : *« pas de hillshade **sous une analyse active** — le
 * relief donne la géométrie, pas l'ombre »*. Livré comme un interdit **absolu**, il rendait la
 * fonctionnalité **invisible** sur le fond de plan par défaut : le maillage était bel et bien
 * déformé (42,8 % des pixels changent entre « sans terrain » et « terrain ×1 », mesuré le
 * 2026-08-03) et `queryTerrainElevation` rendait les bonnes altitudes — mais sur un fond en
 * **aplats de couleur**, rien n'ombrait la surface, donc l'œil ne percevait aucun volume.
 * Techniquement correct, visuellement nul. Ne pas re-durcir cette règle « par prudence ».
 *
 * ⚠️ **Et ne pas la relâcher non plus** : sous une analyse, l'ombrage assombrit les versants
 * nord, or sur une rampe séquentielle **plus foncé = plus de valeur**. Une commune en pente
 * paraîtrait porter plus d'observations qu'une commune plate de même valeur — le relief
 * raconterait une histoire quantitative qu'il n'a pas, de façon invisible et convaincante.
 * C'est le seul cas où l'on accepte délibérément que le relief soit moins spectaculaire.
 *
 * @param terrainActif le toggle « Relief 3D » est-il allumé ?
 * @param analyseActive un choroplèthe est-il peint ?
 */
export function shouldRenderHillshade(terrainActif: boolean, analyseActive: boolean): boolean {
  return terrainActif && !analyseActive
}
