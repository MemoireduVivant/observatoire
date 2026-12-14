// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StatDefinition } from './types'
import { BASE_FILTERS, FILTRES_HORS_DIFFUSION } from './baseFilters'

export const CARTOGRAPHIE_STATS: StatDefinition[] = [
  {
    key: 'cartePointages',
    availableContexts: ['espece', 'taxon'],
    title: 'Carte des observations',
    icon: 'MapPin',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: null,  // rendu externalisé via <ObsMap> dans TerritoirePageClient.tsx (hors componentMap, hors grille comparaison)
    dataRequirements: [],
    category: 'cartographie',
    // AC5 R3-bis Solution A : 'map' = 4e valeur de l'union kind, élimine le special-case
    // `s.key !== 'cartePointages'` au profit du dispatch sémantique `s.kind === 'chart'` (filtre chart) ou `s.kind === 'map'` (rendu hors-grille).
    kind: 'map',
    table: { mode: 'exemptee', raison: "diffusion : une table de pointages porterait des coordonnées que la couche floute ; jamais de coordonnées dans une table" },
    description: 'Points d\'observations géolocalisés sur la carte',
    // Story backlog-sensibilite-7 : les cartes lisent leurs routes, pas `filterObservations`.
    affectedByFilters: FILTRES_HORS_DIFFUSION,
    exportProfile: {
      pdfEnabled: false,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      method: "Points géolocalisés de chaque observation naturaliste enregistrée dans GeoNature sur le territoire. Les observations sont regroupées en clusters colorés par groupe taxonomique dominant. Zoomez pour voir les points individuels.",
      insight: "Visualise la répartition spatiale des observations et identifie les zones les mieux prospectées. Utile pour détecter des lacunes géographiques dans l'effort d'inventaire ou des hotspots de biodiversité.",
    },
  },
]
