// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC4) : sous un filtre, le KPI « Observations » de
 * la fiche dit la PART (« 38 observations sur 412 »), comme l'en-tête de l'accueil Espèce sous filtre
 * d'observation (« 1 204 espèces sur 9 553 », story 7).
 *
 * Le total est celui du taxon, toutes périodes et tous lieux : le KPI serveur de l'ouverture (`/stats`
 * froid, URL nue), déjà compté en observations distinctes (INV-009). Pas de part sous le seul défaut
 * admin d'année : il cadre toute fiche à l'ouverture, ce n'est pas un filtre que le visiteur a posé.
 * Pas de part non plus quand elle vaut le total : « 412 sur 412 » n'apprend rien.
 *
 * ⚠️ Ni quand elle le DÉPASSE : sous plusieurs lieux, la fiche somme les zones (Q3 option A, INV-009),
 * et une observation à cheval sur deux communes compte deux fois ; « 520 sur 412 » serait faux en
 * apparence alors que chaque nombre est juste. Le KPI garde alors son libellé d'avant.
 */
export function totalSiPart(valeur: number, total: number | null | undefined, filtreUserActif: boolean): number | null {
  if (!filtreUserActif || total === null || total === undefined) return null
  return valeur >= total ? null : total
}
