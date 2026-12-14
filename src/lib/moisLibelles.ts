// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Libellés des mois, une seule source (story `backlog-mobile-3-legende-et-mois`, D8 à D11).
 *
 * ⚠️ **Un libellé de mois est une donnée avant d'être un texte.** La rose phénologique retrouve le
 * numéro du mois PAR SON LIBELLÉ (`RadialBarPhenologiePresentation`, `MONTH_LABEL_TO_NUM`) : le
 * conteneur territoire et l'adaptateur fiche projettent `x: MOIS_COURTS[i]`. Deux tables qui
 * divergent d'un caractère, et le clic sur un mois de la rose ne filtre plus rien, sans erreur.
 * Une nouvelle table de mois se LIT ici, elle ne se recopie jamais (garde `moisLibellesCablage`).
 *
 * Mois courts : variante « Juin, Juil, Août » (celle de la rose). `Intl.DateTimeFormat` rendrait
 * « janv., févr. », une quatrième orthographe qui casserait cette identité.
 *
 * Index 0 = janvier : `MOIS_COURTS[mois - 1]` pour un mois 1 à 12, `MOIS_COURTS[date.getMonth()]`
 * pour un mois JavaScript (c'est ce que passe `monthLegend` de `@nivo/calendar`).
 */
export const MOIS_COURTS = Object.freeze([
  'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc',
] as const)

export const MOIS_LONGS = Object.freeze([
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
] as const)
