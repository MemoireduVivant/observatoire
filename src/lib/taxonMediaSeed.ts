// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Seed de rotation **hebdomadaire** du pick photo en galerie « En images » d'une
 * fiche taxon supra (story 18-48) — helpers **purs** (aucune dépendance `pg`,
 * `process.env`, ni `new Date()` argless / `now()` / `random()` : AC8).
 *
 * Le carrousel « En images » (route `/api/taxons/[rang]/[cd_ref]/enfants-media`,
 * helper `taxonEnfantsMedia.ts`) choisit, pour chaque espèce fille illustrée, UNE
 * photo parmi ses N photos éligibles par un **offset déterministe** :
 *
 *     idx = (seedBase(rang, weekISO) + cd_ref) % n_photos
 *
 * Deux objectifs (décision B) :
 *   - **Rotation lente** : l'offset dépend du n° de semaine ISO → la photo d'une
 *     même espèce change d'une semaine à l'autre (cache-compatible, TTL = la semaine).
 *   - **Divergence inter-niveau** : `RANG_CONTEXT_WEIGHT` ajoute un décalage DISTINCT
 *     par rang de fiche → une espèce présente dans la galerie d'*Animalia* (règne) ET
 *     de *Chordata* (phylum) y montre une photo différente, sans toucher la route
 *     espèce (qui reste figée sur le rang 0 canonique — décision C/D).
 *
 * Frontière pure/impure (AC8) : c'est la **route** qui appelle
 * `seedBase(rang, isoWeek(new Date()))` et passe le résultat en paramètre SQL `$N` ;
 * ce module ne lit jamais l'horloge. Les tests injectent une `Date` fixe.
 */

import type { TaxonRangSupra } from './taxonRang'

/**
 * Décalage de seed **distinct par rang de fiche** (AC7). Son seul rôle est de faire
 * DIVERGER le pick photo entre niveaux de fiche pour une même espèce : des valeurs
 * distinctes suffisent (on est en modulo `n_photos`, petit) — un incrément trivial
 * est volontairement accepté (question résiduelle PO n°2). `genre`/
 * `espece` absents : la galerie n'existe que pour les 5 rangs supra.
 */
export const RANG_CONTEXT_WEIGHT: Record<TaxonRangSupra, number> = {
  regne: 0,
  phylum: 1,
  classe: 2,
  ordre: 3,
  famille: 4,
}

/**
 * Base de seed servie au modulo SQL du pick photo : `RANG_CONTEXT_WEIGHT[rang]`
 * (décalage inter-niveau) + `weekISO` (rotation hebdomadaire). Pur et déterministe.
 */
export function seedBase(rang: TaxonRangSupra, weekISO: number): number {
  return RANG_CONTEXT_WEIGHT[rang] + weekISO
}

/** Millisecondes dans une semaine (constante locale du calcul ISO). */
const MS_PAR_SEMAINE = 7 * 24 * 60 * 60 * 1000

/**
 * Numéro de **semaine ISO 8601** (1..53) de la date `d`. Algorithme standard « jeudi
 * de la semaine » : la semaine ISO est numérotée par l'année de son jeudi, et la
 * semaine 1 est celle qui contient le 4 janvier. Déterministe (dépend uniquement de
 * `d`) — aucun accès à l'horloge ici : c'est l'appelant (la route) qui fournit la
 * `Date` courante (AC8). `new Date(Date.UTC(...))` n'est utilisé qu'avec des
 * composantes explicites (pas d'horloge) pour neutraliser le fuseau.
 */
export function isoWeek(d: Date): number {
  const cible = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  // Jour ISO : lundi=0 … dimanche=6.
  const jourISO = (cible.getUTCDay() + 6) % 7
  // Se placer sur le jeudi de la semaine courante (porte l'année ISO).
  cible.setUTCDate(cible.getUTCDate() - jourISO + 3)
  const jeudiCourant = cible.getTime()
  // Jeudi de la semaine 1 = la semaine contenant le 4 janvier de l'année ISO.
  cible.setUTCMonth(0, 4)
  const jourISO4Janv = (cible.getUTCDay() + 6) % 7
  cible.setUTCDate(cible.getUTCDate() - jourISO4Janv + 3)
  return 1 + Math.round((jeudiCourant - cible.getTime()) / MS_PAR_SEMAINE)
}
