// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Glissement sémantique « rencontre → recensement » des fiches explorables
 * (Epic 15, story 15-10b — D4 / AC4).
 *
 * Le GESTE d'exploration est identique sur une fiche espèce et sur une fiche taxon
 * supra ; seul le SENS émotionnel diffère : sur une espèce on parle de la *rencontre*
 * d'une bête en un lieu, sur un taxon supra (famille, ordre…) on *recense* un groupe
 * agrégé. Cette nuance vit dans UNE constante à deux variantes, dérivée du grain
 * (jamais un `if rang` éparpillé surface par surface) :
 *   - le grain est fixé par construction (la fiche espèce passe `'espece'`, la fiche
 *     taxon supra passe `'supra'`) — c.-à-d. « dérivé du rang » connu de la garde.
 *
 * Pur, sans I/O, sans React : importable par `FicheEtatVide`, le message `tooLarge`
 * et tout futur libellé qui doit suivre la nuance.
 */

/** Grain d'une fiche explorable du point de vue de la copy (D4). */
export type FicheGrain = 'espece' | 'supra'

export interface FicheGrainCopy {
  /** Sujet par défaut quand le nom du taxon est absent (« cette espèce » / « ce taxon »). */
  defautSujet: string
  /** Participe passé accordé (féminin, accord sur « observation ») — « rencontrée » / « recensée ». */
  observeePP: string
  /** Nom du geste d'agrégat (« recensement ») — porté par le message `tooLarge` (supra). */
  recensementNom: string
}

/**
 * Deux variantes, une constante (AC4). `espece` = registre de la rencontre ;
 * `supra` = registre du recensement.
 */
export const FICHE_GRAIN_COPY: Record<FicheGrain, FicheGrainCopy> = {
  espece: {
    defautSujet: 'cette espèce',
    observeePP: 'rencontrée',
    recensementNom: 'relevé',
  },
  supra: {
    defautSujet: 'ce taxon',
    observeePP: 'recensée',
    recensementNom: 'recensement',
  },
}
