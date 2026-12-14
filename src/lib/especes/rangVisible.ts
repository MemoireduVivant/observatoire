// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-2` (D2-4, D2-5) : **le rang s'écrit en petit sous le libellé, et
 * seulement quand la fratrie mélange les rangs.**
 *
 * TaxRef a des trous (`docs/sql-geonature.md` § « Les rangs de TaxRef ont des trous ») : sous
 * `Chordata`, la classe `Amphibia` et l'ordre `Squamata` sont frères. Sans le rang écrit, le
 * lecteur voit deux cases de même hauteur et croit à deux classes. Le remède est d'étiqueter le
 * rang sur le nœud, pas d'homogénéiser (D-B1-4) ; l'infobulle et le Tableau le portaient déjà,
 * les trois surfaces à libellés (Empilement, Rayonnement, Mosaïque) le gagnent ici.
 *
 * Module pur : aucun React, aucun DOM. Les tailles sont en px ÉCRAN, comme dans `labelFit.ts`.
 */
import { RANG_LIBELLE, type TaxonRangSupra } from '@/lib/taxonRang'
import { CHAR_RATIO, LABEL_PAD, MIN_FONT_SCREEN } from './labelFit'

/**
 * Les enfants de `parent` n'ont-ils pas tous le même `level` ? Compare des **`level`**, jamais des
 * profondeurs (INV-008) : `Amphibia` et `Squamata` ont la même profondeur et des `level` différents,
 * c'est précisément ce que la fonction doit voir. `parent` absent ou sans enfant ⇒ `false`.
 */
export function fratrieMixte(parent: { readonly children?: ReadonlyArray<{ readonly level?: number }> } | null | undefined): boolean {
  const enfants = parent?.children
  if (!enfants || enfants.length < 2) return false
  return enfants.some((c) => c.level !== enfants[0].level)
}

/** Texte du rang écrit sous un libellé : le libellé français, en minuscules (jamais latin ni anglais). */
export function texteRang(rang: TaxonRangSupra): string {
  return RANG_LIBELLE[rang].toLowerCase()
}

/**
 * Le rang à écrire pour ce nœud, ou `null` : seulement dans une fratrie mixte, et jamais sur le
 * bucket des rangs non renseignés, dont le libellé nomme déjà le rang (« Classe non renseignée »).
 */
export function rangAEcrire(node: {
  readonly fratrieMixte?: true
  readonly isUnknown: boolean
  readonly coord: { readonly rang: TaxonRangSupra }
}): string | null {
  return node.fratrieMixte && !node.isUnknown ? texteRang(node.coord.rang) : null
}

/** Taille du rang rapportée à celle du libellé (D2-4). */
export const RANG_FONT_RATIO = 0.7
/** Distance entre les centres des deux lignes, en tailles de police (libellé puis rang). */
const INTERLIGNE_LIBELLE = 0.55
const INTERLIGNE_RANG = 0.65
/** Blanc entre le nom et le rang sur une même ligne (Mosaïque), en caractères du rang. */
const ESPACE_EN_LIGNE = 2

/** Un rang qui tient : sa taille et le décalage des deux lignes, en px ÉCRAN. */
export interface RangFit {
  fontScreen: number
  /** Distance entre le centre du libellé et le centre du rang (seconde ligne), 0 en ligne. */
  ecart: number
}

/**
 * Le rang tient-il en **seconde ligne** sous un libellé déjà ajusté ? `longueur` = axe d'écriture
 * offert, `epaisseur` = l'axe perpendiculaire (la hauteur d'une case horizontale, la largeur d'une
 * case couchée, la largeur d'arc du Rayonnement). `null` si le rang passerait sous
 * `MIN_FONT_SCREEN`, déborderait de l'axe, ou si les deux lignes ne tiennent pas dans l'épaisseur :
 * l'infobulle et le Tableau le portent alors.
 */
export function fitRangDessous(
  box: { longueur: number; epaisseur: number },
  fontLibelle: number,
  texte: string,
): RangFit | null {
  const fontScreen = fontLibelle * RANG_FONT_RATIO
  if (!(fontScreen >= MIN_FONT_SCREEN)) return null
  if (texte.length * CHAR_RATIO * fontScreen > box.longueur - LABEL_PAD) return null
  const rang = { fontScreen, ecart: fontLibelle * INTERLIGNE_LIBELLE + fontScreen * INTERLIGNE_RANG }
  if (hauteurDeuxLignes(fontLibelle, rang) > box.epaisseur) return null
  return rang
}

/**
 * Hauteur du bloc à deux lignes, en px ÉCRAN : une demi-police au-dessus du libellé, l'écart, une
 * demi-police sous le rang. C'est l'épaisseur que `fitRangDessous` exige, et la hauteur de la boîte
 * de collision de la Couronne (story `backlog-couronne-labels-3`, D3-3).
 */
export function hauteurDeuxLignes(fontLibelle: number, rang: RangFit): number {
  return fontLibelle / 2 + rang.ecart + rang.fontScreen / 2
}

/**
 * Le rang tient-il **sur la même ligne**, à droite du nom (Mosaïque, D2-5 : le bandeau fait 18 px,
 * une seconde ligne y imposerait une autre mise en page) ? Un nom tronqué ne reçoit pas de rang :
 * la place manque déjà au nom.
 */
export function fitRangEnLigne(
  longueur: number,
  libelle: { text: string; fontScreen: number; truncated: boolean },
  texte: string,
): RangFit | null {
  if (libelle.truncated) return null
  const fontScreen = libelle.fontScreen * RANG_FONT_RATIO
  if (!(fontScreen >= MIN_FONT_SCREEN)) return null
  const largeur =
    libelle.text.length * CHAR_RATIO * libelle.fontScreen + (texte.length + ESPACE_EN_LIGNE) * CHAR_RATIO * fontScreen
  if (largeur > longueur - LABEL_PAD) return null
  return { fontScreen, ecart: 0 }
}

/** Blanc à poser avant le rang en ligne, en px ÉCRAN (le `dx` du `<tspan>`). */
export function espaceAvantRang(fontRang: number): number {
  return ESPACE_EN_LIGNE * CHAR_RATIO * fontRang
}
