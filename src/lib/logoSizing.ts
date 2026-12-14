// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Hauteurs de base (px) du logo dans chaque contexte de rendu.
 * Le facteur `scale_*` de admin_config.logo est appliqué en multiplicateur.
 *
 * - desktop : carte titre des accueils ≥ 1024px (`AxeBanner variant="desktop"`)
 * - mobile  : en-tête étroit des accueils < 1024px (`AxeBanner variant="mobile"`)
 *
 * Le slot `header` (logo flottant fixe en haut à gauche) est parti avec son composant, jamais monté
 * (story `backlog-admin-32`, D6). Le champ `scale_header` reste accepté en base, plus lu.
 *
 * ⚠️ Écart au rendu, la marge minimale (story `backlog-admin-32`, D1 et D2) : le logo MORD dans
 * la marge intérieure de son cadre, par des marges verticales négatives posées en CSS. Sa boîte
 * de mise en page rétrécit d'autant, son rendu non : le cadre ne grandit pas tant que le logo
 * reste à `marge_min_*` px du bord au moins. Aucune mesure en JS.
 *   - bureau : au-delà, le cadre grandit (le curseur n'est jamais muet) ;
 *   - mobile : l'en-tête étroit garde ses hauteurs fixes (`AxeBanner`, « chaque ligne porte SA
 *     hauteur »), le logo plafonne donc à `logoPlafondMobilePx(marge)` : 44 px à la marge par
 *     défaut (statu quo de `backlog-mobile-1`, D6), 60 px au plancher. Le plafond vit dans le
 *     RENDU : `logoHeightPx('mobile', …)` rend toujours 64 × échelle, et la donnée
 *     `scale_mobile` n'est pas clampée par lui. `/admin/identite` dit le plafond calculé.
 */
export const LOGO_BASE_HEIGHTS = {
  desktop: 56,
  mobile: 64,
} as const

export const LOGO_SCALE_MIN = 0.5
export const LOGO_SCALE_MAX = 3
export const LOGO_SCALE_DEFAULT = 1

export type LogoSlot = keyof typeof LOGO_BASE_HEIGHTS

/**
 * Bornes (px) de la marge minimale entre le logo et le bord de son cadre (D4).
 * - bureau : 36 = la marge du cadre en large (24) + la marge de la rangée (12) ; au-delà,
 *   rien ne change.
 * - mobile : 12 = la marge `p-3` de l'en-tête ; plancher à 4, car le logo s'étend aussi vers
 *   le bas, dans les 8 px de `gap-2` : à 4 px du bord, il touche la ligne 2.
 */
export const LOGO_MARGE_BORNES = {
  desktop: { min: 4, max: 36 },
  mobile: { min: 4, max: 12 },
} as const satisfies Record<LogoSlot, { min: number; max: number }>

/** Défaut des deux slots. En bureau il rompt le statu quo, délibérément (D4). */
export const LOGO_MARGE_DEFAUT = 12

/** Marge `p-3` de l'en-tête étroit et hauteur `h-11` de sa ligne 1 (px), lues par le plafond. */
const MARGE_EN_TETE_ETROIT = 12
const HAUTEUR_LIGNE_LOGO_ETROIT = 44

/**
 * Clampe et retourne le facteur d'échelle effectif. Les valeurs hors bornes ou
 * non finies retombent sur le défaut — défense en profondeur côté client, le
 * schéma Zod refuse déjà ces valeurs côté serveur.
 */
export function resolveLogoScale(raw: number | undefined | null): number {
  if (raw == null || !Number.isFinite(raw)) return LOGO_SCALE_DEFAULT
  if (raw < LOGO_SCALE_MIN) return LOGO_SCALE_MIN
  if (raw > LOGO_SCALE_MAX) return LOGO_SCALE_MAX
  return raw
}

/**
 * Retourne la hauteur effective (px) pour un slot donné.
 */
export function logoHeightPx(slot: LogoSlot, rawScale: number | undefined | null): number {
  return LOGO_BASE_HEIGHTS[slot] * resolveLogoScale(rawScale)
}

/**
 * Marge minimale effective (px) d'un slot. Non fini ou absent : le défaut ; hors bornes :
 * clampée. Défense en profondeur au rendu, le schéma Zod refuse déjà ces valeurs à l'écriture.
 */
export function resolveLogoMarge(slot: LogoSlot, raw: number | undefined | null): number {
  if (raw == null || !Number.isFinite(raw)) return LOGO_MARGE_DEFAUT
  const { min, max } = LOGO_MARGE_BORNES[slot]
  if (raw < min) return min
  if (raw > max) return max
  return raw
}

/**
 * Hauteur maximale (px) du logo dans l'en-tête étroit : la ligne de 44 px, plus ce que le logo
 * prend sur la marge au-dessus et sur l'écart au-dessous, `2 × (12 − marge)` (D2).
 */
export function logoPlafondMobilePx(rawMarge: number | undefined | null): number {
  const marge = resolveLogoMarge('mobile', rawMarge)
  return HAUTEUR_LIGNE_LOGO_ETROIT + 2 * (MARGE_EN_TETE_ETROIT - marge)
}
