// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Clé `admin_config['choropleth_style']`, story `backlog-admin-05-bas-choropleth-style-cle`.
 * Le STYLE de la carte choroplèthe d'accueil, analyse par analyse : rampe, opacité, contours.
 * Doc : `docs/admin-config/choropleth-style.md`.
 *
 * ⛔ **NOYAU PUR, SANS `pool`** (méta-patron 2). Il est importé par `adminSchemas.ts`, donc par
 * le producteur de liens du bac à sable (Client Component), et par `/admin/carte`. La lecture
 * serveur, avec le shim de la table legacy, vit à côté : `choroplethStyleServer.ts`.
 *
 * ## Deux formes, et la frontière est ici
 *
 * - **Stockée** (`ChoroplethStyleStocke`) : ce que la base porte et ce qu'un `?preview=`
 *   transporte. Une rampe du catalogue y est **son identifiant** ; les couleurs n'y sont que pour
 *   une rampe personnalisée ou retouchée (AC3, budget de 6 000 caractères du lien).
 * - **Résolue** (`ChoroplethStyleResolu`) : un `ChoroplethStyle` complet par analyse, rampe
 *   dépliée. C'est ce que la carte peint et ce que `/api/choropleth-ui` sert au visiteur.
 *
 * ⚠️ Le résolveur est un *juge de lecture* : on ne re-poste JAMAIS sa sortie telle quelle, on la
 * repasse par `compacterStyle` (méta-patron 6).
 */
import {
  CHOROPLETH_RAMPS,
  DEFAULT_CHOROPLETH_CONFIG,
  resampleRamp,
  styleFromRow,
  type ChoroplethStyle,
} from './choroplethColors'
import { RAMP_LIBRARY, getRamp } from './choropleth/rampLibrary'
// ⚠️ `import type` : le registre d'analyses importe `lucide-react` (même règle que
// `choroplethColors.ts`). Les ids viennent de `CHOROPLETH_RAMPS`, que le compilateur tient déjà
// alignés sur le registre (une analyse sans rampe par défaut ne compile pas).
import type { ChoroplethAnalysisId } from './choropleth/analyses'
import { FACTEUR_CONTOUR_DEFAUT, estFacteurContour, type FacteurContour } from './polygonOutline'

/**
 * Nombre de classes d'une rampe stockée : le grain que l'éditeur admin émet (`RampPicker`,
 * `nColors`). ⚠️ C'est aussi la règle de dépliage d'un identifiant : changer ce nombre change
 * les couleurs de TOUTES les rampes stockées par identifiant, sur toutes les instances.
 */
export const N_CLASSES_STYLE = 5

/** Plafond de couleurs d'une rampe STOCKÉE en couleurs : la borne du schéma (`adminSchemas.ts`). */
export const N_COULEURS_MAX_STOCKEES = 9

/** Les analyses qui ont un style. Dérivées des rampes par défaut, jamais recopiées. */
export const ANALYSES_STYLABLES = Object.freeze(Object.keys(CHOROPLETH_RAMPS)) as readonly ChoroplethAnalysisId[]

/** Style STOCKÉ d'une analyse : `ramp_id` OU `ramp`, jamais les deux (le schéma le refuse). */
export type ChoroplethStyleAnalyseStockee = {
  ramp_id?: string
  ramp?: string[]
  fill_opacity: number
  outline_color_light: string | null
  outline_color_dark: string | null
}

/**
 * Forme STOCKÉE de la clé. Une analyse absente garde son défaut.
 *
 * `outline_width_factor` (story `backlog-admin-26`) est un champ RACINE, commun à toute la carte :
 * l'épaisseur des contours, en multiplicateur de l'épaisseur d'avant. Absent = 1.
 */
export type ChoroplethStyleStocke = Partial<Record<ChoroplethAnalysisId, ChoroplethStyleAnalyseStockee>> & {
  outline_width_factor?: FacteurContour
}

/** Forme RÉSOLUE : un style complet par analyse. */
export type ChoroplethStyleResolu = Record<ChoroplethAnalysisId, ChoroplethStyle>

/** Ce que l'éditeur admin manipule pour une analyse (`ChoroplethStyleDraft`). */
type StyleEdite = {
  ramp: readonly string[]
  fill_opacity: number
  outline_color_light: string | null
  outline_color_dark: string | null
}

const HEX = /^#[0-9a-fA-F]{6}$/
const estHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)
const estObjet = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * La rampe de bibliothèque `id`, telle que l'éditeur l'émet (rééchantillonnée à
 * `N_CLASSES_STYLE`), ou `null` si l'identifiant est inconnu du catalogue.
 */
export function rampeDeBibliotheque(id: string): string[] | null {
  const rampe = getRamp(id)
  return rampe ? resampleRamp([...rampe.stops], N_CLASSES_STYLE) : null
}

let _parCouleurs: Map<string, string> | null = null
const cleDeCouleurs = (ramp: readonly string[]) => ramp.map((c) => c.toLowerCase()).join(',')

/**
 * L'identifiant de la rampe de bibliothèque qui donne EXACTEMENT ces couleurs, ou `null`.
 *
 * ⚠️ Égalité exacte, pas ressemblance : l'éditeur émet `resampleRamp(stops, 5)`, fonction pure,
 * donc une rampe choisie dans la bibliothèque se retrouve au caractère près. Une seule couleur
 * retouchée, et la rampe garde ses couleurs (elle n'est plus celle du catalogue).
 */
export function idDeRampe(ramp: readonly string[]): string | null {
  if (!_parCouleurs) {
    _parCouleurs = new Map()
    for (const r of RAMP_LIBRARY) {
      const cle = cleDeCouleurs(rampeDeBibliotheque(r.id)!)
      // Premier arrivé dans l'ordre du catalogue : deux rampes aux mêmes 5 classes peindraient
      // de toute façon la même carte.
      if (!_parCouleurs.has(cle)) _parCouleurs.set(cle, r.id)
    }
  }
  return _parCouleurs.get(cleDeCouleurs(ramp)) ?? null
}

/** Style stocké d'une analyse, à partir de ce que l'éditeur a sous les yeux. */
function compacterAnalyse(style: StyleEdite): ChoroplethStyleAnalyseStockee {
  // ⚠️ Le schéma borne une rampe stockée à `N_COULEURS_MAX_STOCKEES`, le résolveur non : une
  // ligne legacy plus longue (posée en psql) s'afficherait, puis chaque enregistrement
  // rendrait 400. On la rééchantillonne plutôt que de bloquer l'écran.
  const ramp =
    style.ramp.length > N_COULEURS_MAX_STOCKEES ? resampleRamp([...style.ramp], N_COULEURS_MAX_STOCKEES) : style.ramp
  const id = idDeRampe(ramp)
  const commun = {
    fill_opacity: style.fill_opacity,
    outline_color_light: style.outline_color_light,
    outline_color_dark: style.outline_color_dark,
  }
  return id ? { ramp_id: id, ...commun } : { ramp: [...ramp], ...commun }
}

/**
 * Forme STOCKÉE compacte d'un style édité ou résolu (AC3). C'est ce que `/admin/carte` poste.
 * Une analyse inconnue du code (ligne orpheline de la table) est écartée : le schéma `.strict()`
 * la refuserait, et avec elle tout l'enregistrement.
 *
 * ⚠️ `facteur` (backlog-admin-26) : omis quand il vaut le défaut. Une instance qui n'y touche pas
 * garde une ligne identique, et la charge d'un lien du bac à sable ne grossit pas.
 */
export function compacterStyle(
  styles: Readonly<Record<string, StyleEdite | undefined>>,
  facteur: FacteurContour = FACTEUR_CONTOUR_DEFAUT,
): ChoroplethStyleStocke {
  const sortie: ChoroplethStyleStocke = {}
  for (const a of ANALYSES_STYLABLES) {
    const s = Object.hasOwn(styles, a) ? styles[a] : undefined
    if (s) sortie[a] = compacterAnalyse(s)
  }
  if (facteur !== FACTEUR_CONTOUR_DEFAUT) sortie.outline_width_factor = facteur
  return sortie
}

/** Une ligne de la table legacy `choropleth_config`, telle que la lit le shim. */
export type LigneChoroplethConfig = {
  metric: string
  color_start: string
  color_end: string
  ramp?: readonly string[] | null
  fill_opacity?: number | null
  outline_color_light?: string | null
  outline_color_dark?: string | null
}

/**
 * Le SHIM (AC4) : les lignes de la table legacy traduites dans la forme de la clé.
 *
 * ⚠️ Passe par `styleFromRow`, qui sait déjà traduire une ligne legacy (2 couleurs sans `ramp`,
 * opacité absente) : la traduction n'est pas recopiée. Le résultat est compact, comme si l'admin
 * venait de l'enregistrer : une rampe choisie dans la bibliothèque y redevient son identifiant.
 */
export function styleStockeDepuisLignes(lignes: readonly LigneChoroplethConfig[]): ChoroplethStyleStocke {
  const parAnalyse: Record<string, StyleEdite> = {}
  for (const ligne of lignes) parAnalyse[ligne.metric] = styleFromRow(ligne)
  return compacterStyle(parAnalyse)
}

const defautDe = (a: ChoroplethAnalysisId) =>
  DEFAULT_CHOROPLETH_CONFIG.find((c) => c.metric === a) ?? DEFAULT_CHOROPLETH_CONFIG[0]

/** Rampe effective d'une entrée stockée : identifiant connu, sinon couleurs valides, sinon `null`. */
function rampeDe(entree: Record<string, unknown>): string[] | null {
  if (typeof entree.ramp_id === 'string') {
    const deBibliotheque = rampeDeBibliotheque(entree.ramp_id)
    if (deBibliotheque) return deBibliotheque
  }
  const ramp = entree.ramp
  if (Array.isArray(ramp) && ramp.length >= 2 && ramp.every(estHex)) return [...ramp]
  return null
}

/**
 * **Le résolveur unique** de `choropleth_style` (méta-patron 1). Fail-open, repli : le statu quo,
 * c'est-à-dire le défaut de chaque analyse (`DEFAULT_CHOROPLETH_CONFIG`).
 *
 * ⚠️ Champ par champ : une valeur illégale écrite en SQL (identifiant retiré du catalogue,
 * opacité hors bornes, contour mal formé) retombe sur le défaut de CE champ, sans throw. La
 * carte publique ne doit jamais peindre du `NaN` ni passer un hex cassé à MapLibre, qui ferait
 * disparaître la couche en silence.
 */
export function resolveChoroplethStyle(raw: unknown): ChoroplethStyleResolu {
  const brut = estObjet(raw) ? raw : {}
  const sortie = {} as ChoroplethStyleResolu
  for (const a of ANALYSES_STYLABLES) {
    const defaut = defautDe(a)
    const entree = Object.hasOwn(brut, a) ? brut[a] : undefined
    if (!estObjet(entree)) {
      sortie[a] = styleFromRow(defaut)
      continue
    }
    const ramp = rampeDe(entree) ?? [...defaut.ramp]
    const opacite = entree.fill_opacity
    sortie[a] = styleFromRow({
      color_start: ramp[0],
      color_end: ramp[ramp.length - 1],
      ramp,
      fill_opacity:
        typeof opacite === 'number' && Number.isFinite(opacite) && opacite >= 0 && opacite <= 1
          ? opacite
          : defaut.fill_opacity,
      outline_color_light: estHex(entree.outline_color_light) ? entree.outline_color_light : null,
      outline_color_dark: estHex(entree.outline_color_dark) ? entree.outline_color_dark : null,
    })
  }
  return sortie
}

/**
 * Second résolveur de la clé (story `backlog-admin-26`) : l'épaisseur des contours de la carte
 * d'accueil, commune à toutes les analyses. Fail-open, repli : 1, le statu quo.
 *
 * ⚠️ Égalité stricte aux crans : une valeur écrite en SQL hors crans (0,75, `'1'`, `NaN`) rend 1,
 * jamais le cran le plus proche. `resolveChoroplethStyle` ignore ce champ : il ne parcourt que
 * `ANALYSES_STYLABLES`.
 */
export function resolveOutlineWidthFactor(raw: unknown): FacteurContour {
  if (!estObjet(raw)) return FACTEUR_CONTOUR_DEFAUT
  const f = raw.outline_width_factor
  return estFacteurContour(f) ? f : FACTEUR_CONTOUR_DEFAUT
}
