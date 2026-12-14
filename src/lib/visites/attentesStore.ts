// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les attentes de visite qui se lisent dans le store territoire, story `backlog-visites-1-moteur`
 * (D1-4).
 *
 * ⛔ Un prédicat vit ICI, nommé, jamais dans le fichier de contenu : le contenu d'une visite ne
 * porte pas de code arbitraire, il désigne une attente par son identifiant.
 *
 * ⚠️ Seul `useAppStore` est observable ainsi. Le store d'une fiche n'existe que par contexte
 * React (D1-5) : ce qui se passe dans une fiche s'attend par `clic`, `visible`, `route` ou
 * `attribut`.
 *
 * La visite OBSERVE le store, elle n'y écrit jamais.
 */
import type { AppState } from '@/store/useAppStore'
import { isValueInFilter } from '@/utils/filterHelpers'

export const ATTENTES_STORE = {
  /** Le mois de mai figure dans le filtre des mois (toggle par `applyFilterEvent`). */
  'mois-mai-pose': (s: AppState) => isValueInFilter(s.filters.selectedMois, 5),
  /**
   * Le groupe « Amphibiens » figure dans le filtre des groupes d'espèces (story
   * `backlog-visites-5-v1-pnr`, D5-3). ⚠️ Un état du store, jamais un clic sur l'option : la liste
   * du filtre vit dans un portail, hors du sous-arbre ancré (story `backlog-visites-3-ancres`).
   */
  'groupe-amphibiens-pose': (s: AppState) => isValueInFilter(s.filters.selectedGroup2, 'Amphibiens'),
  /**
   * La catégorie « Vulnérable » de la Liste rouge NATIONALE (story `backlog-visites-6-v2-herpeto`,
   * D6-3, accueil Espèce). La portée compte : VU européenne n'est pas la France. Sur une instance
   * qui n'offre qu'une portée, le filtre l'écrit lui-même dans `selectedLrPortee`.
   */
  'lr-nationale-vu': (s: AppState) =>
    s.filters.selectedLrPortee === 'nationale' && isValueInFilter(s.filters.selectedRedListCategory, 'VU'),
  /**
   * La classe des amphibiens est le taxon retenu de l'accueil Espèce (story
   * `backlog-visites-13-retours-2026-10-29`, D13-6) : double clic dans la couronne, qui sélectionne
   * et explore. Un simple clic la pose aussi : le tableau s'ouvre sur le même groupe.
   */
  'classe-amphibia-posee': (s: AppState) => isValueInFilter(s.filters.selectedClasse, 'Amphibia'),
} satisfies Record<string, (s: AppState) => boolean>

export type AttenteStoreId = keyof typeof ATTENTES_STORE
