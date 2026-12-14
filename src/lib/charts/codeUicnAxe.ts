// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Étiquettes de l'axe des catégories de Liste rouge (story `backlog-mobile-6-axes-lisibles`, D7).
 *
 * ## La règle
 * **Jamais d'étiquette coupée, jamais pivotée.** Si tous les libellés complets tiennent à plat dans
 * leur bande, on les garde ; sinon **toutes** les barres portent leur code UICN (pas de mélange :
 * un axe moitié « Vulnérable », moitié « EN » se lit comme deux nomenclatures). Le libellé complet
 * reste dans l'infobulle.
 *
 * ## Pourquoi un module à part
 * - `especeStatuts.ts` porte `IUCN_CATEGORY_LABELS` et l'ancre INV-007 : on en lit l'inverse ici,
 *   on n'y ajoute rien.
 * - `LABEL_TO_CODE` (`lrMapping.ts`) sert au nettoyage des filtres : il est indexé par libellé en
 *   MAJUSCULES et n'a pas `NE`. Il ne peut pas nommer une barre.
 *
 * La largeur d'un caractère est une estimation à la taille implicite de 11 px des axes Nivo, pas
 * une mesure : un thème Nivo centralisé (item `28-1.6-B`) devra relire `LARGEUR_CARACTERE_PX`.
 */
import { IUCN_CATEGORY_LABELS } from '@/lib/especeStatuts'

/** Largeur moyenne d'un caractère d'étiquette d'axe à 11 px, en pixels. */
export const LARGEUR_CARACTERE_PX = 6.6

/** Intitulé source de `CR*`, une phrase et non un nom de catégorie (cf. `IUCN_CATEGORY_LABELS`). */
const PHRASE_CR_ETOILE = "On ne sait pas si l'espèce n'est pas éteinte ou disparue"

/** Variantes connues hors `IUCN_CATEGORY_LABELS` (le genre et les accents sont repliés par `pli`). */
const ALIAS: Record<string, string> = {
  "En danger critique d'extinction": 'CR',
  [PHRASE_CR_ETOILE]: 'CR*',
  // Libellé de catégorie de `CR*` sur les pages territoire (`libelleCategorieLR`, story
  // `backlog-lr-badge-disparues-infobulle`) : sans lui, sa barre passait en fin d'axe.
  'Peut-être disparue': 'CR*',
}

/**
 * Forme repliée d'un libellé : sans accent ni casse, apostrophes unifiées, et chaque mot privé de
 * ses `e` finaux, ce qui confond le masculin et le féminin (« Quasi menacé » / « Quasi menacée »,
 * « Non évalué » / « Non évaluée », « Disparu » / « Disparue »).
 */
function pli(libelle: string): string {
  return libelle
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .split(/\s+/)
    .filter(Boolean)
    .map((mot) => mot.replace(/e+$/, ''))
    .join(' ')
}

const CODE_PAR_PLI = new Map<string, string>([
  ...Object.entries(IUCN_CATEGORY_LABELS).map(([code, libelle]) => [pli(libelle), code] as const),
  ...Object.entries(ALIAS).map(([libelle, code]) => [pli(libelle), code] as const),
])

const CODES = new Set([...Object.keys(IUCN_CATEGORY_LABELS), 'CR*'])

/** Code UICN d'une catégorie affichée (libellé, variante ou code déjà court), `null` si inconnue. */
export function codeUicnDuLibelle(categorie: string): string | null {
  const brut = categorie.trim()
  if (CODES.has(brut.toUpperCase())) return brut.toUpperCase()
  return CODE_PAR_PLI.get(pli(brut)) ?? null
}

export interface EtiquettesAxeLR {
  mode: 'libelles' | 'codes'
  /** Ce qu'écrit l'axe sous la barre de `categorie`. */
  etiquette: (categorie: string) => string
  /** Catégories sans code connu, qui gardent leur texte en mode `codes` (à signaler). */
  sansCode: string[]
}

/**
 * Choisit entre libellés complets et codes pour un axe de `categories` posé sur `largeurPx`
 * intérieurs, avec le `padding` de l'échelle à bandes (celui passé à `<Bar padding>`).
 *
 * Deux étiquettes voisines sont centrées à un pas de bande l'une de l'autre, et le pas d'une échelle
 * d3 à `paddingInner = paddingOuter = padding` vaut `largeur / (n + padding)`. Une étiquette plus
 * courte que le pas ne touche pas sa voisine.
 */
export function etiquettesAxeLR(categories: readonly string[], largeurPx: number, padding: number): EtiquettesAxeLR {
  const pas = categories.length > 0 ? largeurPx / (categories.length + padding) : 0
  const tiennent = categories.every((c) => c.length * LARGEUR_CARACTERE_PX <= pas)
  if (tiennent) return { mode: 'libelles', etiquette: (c) => c, sansCode: [] }
  const sansCode = categories.filter((c) => codeUicnDuLibelle(c) === null)
  return { mode: 'codes', etiquette: (c) => codeUicnDuLibelle(c) ?? c, sansCode }
}

/**
 * Ordre des catégories sur l'axe LR, de `NE` à `EX` : la figure 1 du Guide régional UICN 2012 lue de
 * bas en haut. Non évaluée, non applicable, données insuffisantes, puis de la moindre menace à
 * l'extinction. `CR*` (« peut-être éteinte ») se range entre `CR` et `RE`, comme dans
 * `LR_SEVERITY_RANK`.
 *
 * ⚠️ Ce n'est pas `LR_SEVERITY_RANK` retourné : ce rang-là donne `NA` et `NE` ex-aequo (il départage
 * des statuts, il n'ordonne pas un axe). L'ordre de l'axe ne dépend jamais des effectifs.
 */
export const ORDRE_AXE_LR = ['NE', 'NA', 'DD', 'LC', 'NT', 'VU', 'EN', 'CR', 'CR*', 'RE', 'EW', 'EX'] as const

const RANG_AXE_LR = new Map<string, number>(ORDRE_AXE_LR.map((code, i) => [code, i]))

/**
 * Copie de `items` triée selon {@link ORDRE_AXE_LR}. `categorie` lit le libellé affiché (ou le code)
 * de chaque élément ; une catégorie sans code connu passe en fin, dans son ordre d'arrivée.
 */
export function trierSelonOrdreUicn<T>(items: readonly T[], categorie: (item: T) => string): T[] {
  const rang = (item: T) => {
    const code = codeUicnDuLibelle(categorie(item))
    return (code !== null ? RANG_AXE_LR.get(code) : undefined) ?? ORDRE_AXE_LR.length
  }
  return items
    .map((item, i) => ({ item, i, r: rang(item) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map(({ item }) => item)
}
