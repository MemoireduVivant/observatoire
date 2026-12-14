// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le réglage de chargement RÉSOLU (story `backlog-chargement-orbes`, D2) : ce que `ChargementProvider`
 * fait descendre du layout jusqu'à `<Spinner>`.
 *
 * Toutes les couleurs sont déjà en `#rrggbb`. ⛔ Jamais de `getComputedStyle` pour colorer l'orbe : le
 * défaut de `--color-spinner` est en `oklch`, que la librairie rejette en silence (orbe grise).
 */
import { COULEURS_INTERFACE, hex6, type ThemeResolu } from '@/lib/themeResolve'
import type { EtatOrbe, StyleChargement, TeinteChargement } from './etatsOrbe'

export interface ReglageChargement {
  style: StyleChargement
  etat: EtatOrbe
  teinte: TeinteChargement
  /** La couleur de chargement réglée, sinon l'équivalent hex du défaut de `@theme` (`#e17100`). */
  hexSpinner: string
  /** Les 7 couleurs des graphiques résolues. */
  hexRampe: readonly string[]
  /** Taille de l'orbe de l'écran d'attente des fiches, en px. */
  tailleOrbeFiche: number
}

/** L'équivalent hex du défaut `var(--color-amber-600)` (garde `themeDefautsCss.test.ts`). */
const DEFAUT_SPINNER_HEX = COULEURS_INTERFACE.find((c) => c.champ === 'spinner_color')!.defautHex

/** Les replis des trois champs sont ceux de `resolveTheme` : ce module ne fait que les assembler. */
export function resolveChargement(theme: ThemeResolu): ReglageChargement {
  return Object.freeze({
    style: theme.spinner_style,
    etat: theme.spinner_orbe_etat,
    teinte: theme.spinner_teinte,
    hexSpinner: hex6(theme.spinner_color ?? DEFAUT_SPINNER_HEX),
    hexRampe: Object.freeze(theme.chart_ramp.map(hex6)),
    tailleOrbeFiche: theme.spinner_orbe_taille_fiche,
  })
}
