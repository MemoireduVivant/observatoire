// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Filtres impactant tous les graphiques
// anneeDebut/anneeFin filtrent les observations dans tous les graphiques (pas seulement temporels)
// selectedMois affecte tous les graphiques (bascule sur données phéno ou filtre par espèces visibles)
export const BASE_FILTERS = [
  'selectedGroupe', 'selectedRegne', 'selectedPhylum', 'selectedClasse', 'selectedOrdre',
  'selectedFamille', 'selectedGroup2', 'selectedRedListCategory',
  'selectedStatutReglementaire', 'selectedEspece', 'selectedDate', 'anneeDebut', 'anneeFin',
  'selectedMois', 'selectedAnnee',
  // Story backlog-sensibilite-7 : « Afficher : observées ici seulement », appliqué par
  // `filterObservations`. Toute stat qui lit le feed filtré le suit.
  'selectedDiffusion',
]

/**
 * Les stats qui ne lisent PAS `filterObservations` (route sans ce filtre : calendrier, cartes) :
 * leur badge ne doit pas annoncer « Afficher : observées ici seulement », qu'elles n'appliquent
 * pas (story backlog-sensibilite-7, T0).
 */
export const FILTRES_HORS_DIFFUSION = BASE_FILTERS.filter((k) => k !== 'selectedDiffusion')
// excludeIncompleteYear exclu : valeur par défaut toujours non-null, indiqué par le badge "année partielle" dédié
export const TEMPORAL_FILTERS = BASE_FILTERS
// Alias pour les graphiques phénologiques (selectedMois déjà dans BASE_FILTERS)
export const PHENO_FILTERS = BASE_FILTERS
