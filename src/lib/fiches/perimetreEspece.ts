// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Périmètre de la fiche ESPÈCE : l'espèce seule, ou l'espèce avec ses sous-espèces (story
 * `backlog-fiche-espece-perimetre-sous-especes`, D1/D2). Noyau PUR (ni `pool`, ni React) : importé
 * par le réducteur, les sérialiseurs d'URL, les Client Components et les routes.
 *
 * ⛔ CE QUE CET AXE EST. Un choix du visiteur qui agit sur TOUTE la fiche (chiffres clés, courbes,
 * phénologie, calendrier, carte, seuil « données limitées »), jamais sur un seul bloc. Il se comporte
 * comme un filtre (pastille, « Tout effacer », lien « Vue filtrée »), mais il ne RESTREINT rien : il
 * change la matière elle-même, que le serveur rend pour le groupe. D'où deux prédicats distincts :
 *   - `groupeSousEspecesActif` : le choix est posé (il compte comme un filtre utilisateur, D2) ;
 *   - `vueSousEnsemble` (dans `filterEngine.ts`, à côté des gardes « vide » dont il dérive) : la
 *     page montre un SOUS-ensemble. Le bandeau « Vue filtrée : ce ne sont plus les totaux » serait
 *     faux si le choix était le seul axe actif (on explore un ensemble plus GRAND) : ce prédicat
 *     l'exclut.
 *
 * ⛔ Le client n'envoie JAMAIS de liste de `cd_ref` pour ce périmètre : il envoie `sse=1`, le serveur
 * résout le groupe (`groupeEspece.ts`), patron `getTerritoireConfig`.
 */
import type { FicheFilterState } from './types'

/** Valeurs de l'axe. Absent ⇒ `'seule'` (état d'avant la story, fixtures). */
export type PerimetreEspece = 'seule' | 'avec_sous_especes'

/** Nom du paramètre de requête, court (il voyage dans chaque URL de la fiche en mode groupe). */
export const PARAM_SOUS_ESPECES = 'sse'

/**
 * Lecture SERVEUR du paramètre : strict, seul `sse=1` demande le groupe (un `sse=true` forgé ne pose
 * rien). Helper à part, et non un appel à `parseGeoFilterParams`, pour les routes qui ne lisent que
 * lui (`territoires`, `journalier`, `observations`, `gpkg`, `obs-distinctes`) : la garde
 * `cacheVaryCablage.test.ts` suit les paramètres lus MODULE par module, et un appel au parseur complet
 * lui ferait exiger les 12 axes de filtre dans leur `netlify-vary`.
 */
export function lireSousEspeces(sp: URLSearchParams): boolean {
  return sp.get('sse') === '1'
}

/** Le choix « avec ses sous-espèces » est-il posé ? */
export function groupeSousEspecesActif(state: Pick<FicheFilterState, 'perimetreEspece'>): boolean {
  return state.perimetreEspece === 'avec_sous_especes'
}

/** Libellé du choix « groupe » : « Avec sa sous-espèce » (1) ou « Avec ses sous-espèces ». Pas de nombre. */
export function libellePerimetreEspece(nbSousEspeces: number): string {
  return nbSousEspeces === 1 ? 'Avec sa sous-espèce' : 'Avec ses sous-espèces'
}

/** Libellé du choix par défaut. */
export const LIBELLE_ESPECE_SEULE = 'Espèce seule'
