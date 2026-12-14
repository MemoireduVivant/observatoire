// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * « VOIR LES FILTRES » DEPUIS UNE ÉTIQUETTE TACTILE (story backlog-smartphone-10, F4, AC4).
 *
 * Sur une valeur déjà filtrée, l'étiquette ne porte aucun bouton qui bascule : elle dit « Déjà
 * filtré » et, si la stat a un entonnoir, offre « Voir les filtres », qui ouvre le calque Filtres
 * de cette stat (story 8), où l'on retire avec la croix.
 *
 * L'entonnoir vit dans l'en-tête de la carte, hors de la présentation et hors de son conteneur de
 * données : on le joint par le DOM de la stat (racine `data-stat-calque-hote`), et on lui demande
 * de s'ouvrir par un événement. Il reste le seul à savoir ouvrir son calque (propriété du calque
 * par son déclencheur, `FilterCountBadgeView`).
 */
import { SELECTEUR_HOTE_CALQUE } from './fermetureCalque'

/** Marqueur posé sur la pastille d'un entonnoir non vide. */
export const ATTR_ENTONNOIR_STAT = 'data-entonnoir-stat'
/** Événement auquel la pastille répond en ouvrant ses filtres (calque, ou popover épinglé). */
export const EVT_OUVRIR_FILTRES_STAT = 'obs:ouvrir-filtres-stat'

function pastilleDe(depuis: Element | null): Element | null {
  return depuis?.closest(SELECTEUR_HOTE_CALQUE)?.querySelector(`[${ATTR_ENTONNOIR_STAT}]`) ?? null
}

/**
 * L'ouvreur des filtres de la stat qui contient `depuis`, ou `null` : hors stat (plein écran),
 * ou stat sans filtre actif. `null` ⇒ l'étiquette affiche la mention seule, jamais un bouton mort.
 */
export function ouvreurEntonnoirDeLaStat(depuis: Element | null): (() => void) | null {
  if (!pastilleDe(depuis)) return null
  // Relue au moment du geste : la pastille a pu être re-rendue entre l'ouverture et le toucher.
  return () => pastilleDe(depuis)?.dispatchEvent(new CustomEvent(EVT_OUVRIR_FILTRES_STAT))
}
