// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Coupure AU MOT du titre du tenant dans l'en-tête étroit des accueils (story
 * `backlog-mobile-1-accueils-deux-cadres`, D5).
 *
 * Pourquoi pas `line-clamp` seul : l'ellipse CSS tombe là où la ligne s'arrête, y compris au
 * milieu d'un mot, et un mot composé (« Hauts-de-France ») offre une coupure à chaque trait
 * d'union. Mesuré sur le titre factice de l'AC6 : `line-clamp-2` posait l'ellipse après
 * « Hauts-de- ». Ici la règle est écrite une fois, pure, et la mesure est injectée.
 *
 * ⚠️ Les traits d'union deviennent INSÉCABLES (U+2011) dans le texte AFFICHÉ seulement : le
 * `<h1>` garde le titre du tenant tel quel pour les technologies d'assistance.
 */

export const TRAIT_UNION_INSECABLE = '‑'
const ELLIPSE = '…'

/** Normalise les espaces et rend les traits d'union insécables. */
export function insecabiliser(titre: string): string {
  return titre.trim().split(/\s+/).filter(Boolean).join(' ').replace(/-/g, TRAIT_UNION_INSECABLE)
}

/**
 * Le plus long préfixe de mots ENTIERS qui tient, suivi de « … » ; le titre entier s'il tient.
 * Un mot unique trop long est rendu tel quel : aucune coupure n'est possible entre deux mots,
 * et le filet CSS de l'appelant prend le relais.
 *
 * @param tient mesure injectée : `true` si le texte tient dans la place disponible.
 */
export function tronquerAuMot(titre: string, tient: (texte: string) => boolean): string {
  const entier = insecabiliser(titre)
  if (entier === '') return ''
  if (tient(entier)) return entier
  const mots = entier.split(' ')
  if (mots.length === 1) return entier
  for (let n = mots.length - 1; n >= 1; n--) {
    const candidat = mots.slice(0, n).join(' ') + ELLIPSE
    if (tient(candidat)) return candidat
  }
  return mots[0] + ELLIPSE
}
