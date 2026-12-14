// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `nomFichierPng` : le nom de fichier d'un PNG exporté (story `backlog-export-png-3-nom-de-fichier`).
 *
 * Avant cette story, le nom ne disait que le titre et le sujet : deux exports du même graphique sous
 * des filtres différents portaient le même nom, et le système renommait le second en `(1)`.
 *
 * Forme (D1) : `{titre}-{sujet}[-{jetons de filtres}].png`, chaque morceau passé par
 * `normalizeFilename`. Les jetons arrivent DÉJÀ ordonnés et écrits par le host (D4, la même source
 * que la ligne « Filtres actifs » du PNG) : cette fonction ne lit aucun filtre.
 *
 * Plafond (D3) : {@link PLAFOND_NOM_FICHIER_PNG} caractères avant `.png`. Le titre et le sujet ne
 * sont jamais coupés ; les jetons entrent entiers, dans l'ordre, tant qu'ils tiennent ; dès qu'un
 * jeton ne tient pas, il est abandonné avec tous les suivants, et le nom se termine par leur compte
 * (`-1filtre`, `-3filtres`). Le suffixe entre dans le plafond : s'il ne tient pas, un jeton de plus
 * est abandonné et le compte suit.
 */
import { normalizeFilename } from '@/utils/formatters'
import type { ChartExportCardMeta } from './chartActionsHost'

export const PLAFOND_NOM_FICHIER_PNG = 150

const suffixeAbandon = (n: number): string => (n === 0 ? '' : `-${n}filtre${n > 1 ? 's' : ''}`)

export function nomFichierPng(
  meta: Pick<ChartExportCardMeta, 'title' | 'subjectName' | 'filenameTokens'>,
): string {
  const base = `${normalizeFilename(meta.title)}-${normalizeFilename(meta.subjectName || 'export')}`
  // Un jeton vide après normalisation (`—`) ne dit rien : ni tiret, ni compte.
  const jetons = (meta.filenameTokens ?? []).map(normalizeFilename).filter((j) => j !== '')

  // On teste chaque `k` en descendant, sans supposer de monotonie (abandonner un jeton ajoute un
  // suffixe qui peut être plus long que lui) : le premier qui tient est le plus grand. À `k = 0`,
  // le nom sort même s'il dépasse : titre et sujet ne sont jamais coupés.
  for (let k = jetons.length; k > 0; k--) {
    const nom = [base, ...jetons.slice(0, k)].join('-') + suffixeAbandon(jetons.length - k)
    if (nom.length <= PLAFOND_NOM_FICHIER_PNG) return `${nom}.png`
  }
  return `${base}${suffixeAbandon(jetons.length)}.png`
}
