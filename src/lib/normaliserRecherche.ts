// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Normalisation de recherche, partagée par les champs à suggestion (`rechercheTaxonUnifiee`,
 * `ecranDeChoix`, `suggestionsRang`) et les noms français de taxons (`nomVernaculaire`,
 * `nomsFr`). Module pur, sans import : un module de données peut la tirer sans emporter de
 * composant (déplacée de `rechercheTaxonUnifiee.ts` par `backlog-noms-fr-1`, à l'identique).
 */

/**
 * Minuscules, diacritiques retirés, espaces bordants retirés : « Passériformes » ⇒ « passeriformes ».
 * Les ligatures, que NFD ne décompose pas, s'écrivent en deux lettres comme le fait `unaccent` côté
 * serveur : « Œdicnèmes » ⇒ « oedicnemes ».
 */
export function normaliserRecherche(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').trim()
}
