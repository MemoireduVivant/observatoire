// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constantes partagées entre ObsMap (carte live) et les composants PDF (légende).
 * Les GROUPE_KEYS sont les valeurs group1_inpn de TaxRef (niveau phylum/embranchement)
 * utilisées pour la coloration des clusters dans la carte d'observations.
 */
export const GROUPE_KEYS = [
  'Chordés',
  'Arthropodes',
  'Trachéophytes',
  'Mollusques',
  'Bryophytes',
  'Algues',
  'Fungi',
  'Lichens',
] as const

export type GroupeKey = (typeof GROUPE_KEYS)[number]

export const DEFAULT_COLOR = '#7f8c8d'
