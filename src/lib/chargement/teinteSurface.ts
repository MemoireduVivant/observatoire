// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La couleur d'un chargement selon sa surface (story `backlog-chargement-orbes`, D5). Chaque appel
 * de `<Spinner>` déclare sa surface ; la correspondance surface ⇒ couleur est une décision du code,
 * jamais un réglage de l'admin.
 */
import type { ReglageChargement } from './reglage'

/** Les surfaces qui affichent un chargement : une par appel de `<Spinner>`. */
export const SURFACES_CHARGEMENT = [
  'fiche',
  'carte-accueil',
  'carte-observations',
  'calendrier',
  'arbre',
  'sidebar',
  'catalogue',
  'comparaison',
  'apercu-admin',
] as const
export type SurfaceChargement = (typeof SURFACES_CHARGEMENT)[number]

/**
 * En mode `rampe` : l'index de `chart_ramp` de chaque surface, ou `'spinner'` pour la couleur de
 * chargement. Les 7 couleurs servent une fois chacune (`chart_ramp` en a exactement 7).
 *
 * ⚠️ `fiche` garde toujours la couleur de chargement : « le chargement des fiches doit avoir la
 * couleur définie dans l'admin ». `apercu-admin` aussi : c'est la vignette de ce réglage.
 */
export const TEINTE_PAR_SURFACE = {
  fiche: 'spinner',
  'carte-accueil': 0,
  'carte-observations': 1,
  calendrier: 2,
  arbre: 3,
  sidebar: 4,
  catalogue: 5,
  comparaison: 6,
  'apercu-admin': 'spinner',
} as const satisfies Record<SurfaceChargement, 'spinner' | 0 | 1 | 2 | 3 | 4 | 5 | 6>

type ReglageTeinte = Pick<ReglageChargement, 'teinte' | 'hexSpinner' | 'hexRampe'>

/** L'index de rampe de la surface, ou `null` quand elle prend la couleur de chargement. */
function indexRampe(surface: SurfaceChargement, reglage: ReglageTeinte): number | null {
  const t = TEINTE_PAR_SURFACE[surface]
  return reglage.teinte === 'rampe' && t !== 'spinner' ? t : null
}

/** La teinte de l'orbe : toujours un `#rrggbb` (la librairie rend gris tout autre format, sans erreur). */
export function couleurDeLOrbe(surface: SurfaceChargement, reglage: ReglageTeinte): string {
  const i = indexRampe(surface, reglage)
  return i === null ? reglage.hexSpinner : reglage.hexRampe[i]
}

/**
 * La couleur de la roue : la couleur de rampe en mode `rampe`, sinon `null`. `null` laisse la roue
 * telle qu'avant la story, peinte par l'utilitaire `border-spinner` (jeton `--color-spinner`, que le
 * layout et l'aperçu admin posent déjà).
 */
export function couleurDeLaRoue(surface: SurfaceChargement, reglage: ReglageTeinte): string | null {
  const i = indexRampe(surface, reglage)
  return i === null ? null : reglage.hexRampe[i]
}
