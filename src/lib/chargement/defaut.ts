// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le réglage de chargement sans provider (tests isolés, `global-error`) : la roue, statu quo.
 *
 * ⚠️ En littéraux, jamais `resolveChargement(resolveTheme(undefined))` : ce module est importé par
 * `<Spinner>` (par `ChargementProvider`) sur chaque page, et le résolveur de thème y ajouterait
 * environ 2 Ko gzip (oklch, encres) que la page ne lit pas. La parité avec le résolveur est gardée
 * par `chargement.test.ts`.
 */
import { ETAT_ORBE_DEFAUT, TAILLE_ORBE_FICHE } from './etatsOrbe'
import type { ReglageChargement } from './reglage'

export const REGLAGE_CHARGEMENT_DEFAUT: ReglageChargement = Object.freeze({
  style: 'roue',
  etat: ETAT_ORBE_DEFAUT,
  teinte: 'unie',
  hexSpinner: '#e17100',
  hexRampe: Object.freeze(['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b']),
  tailleOrbeFiche: TAILLE_ORBE_FICHE.defaut,
})
