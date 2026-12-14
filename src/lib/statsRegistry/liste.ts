// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { extractListeEspeces } from '../statDataExtractors'
import type { StatDefinition } from './types'
import { BASE_FILTERS } from './baseFilters'

export const LISTE_STATS: StatDefinition[] = [
  {
    key: 'listeEspeces',
    availableContexts: ['taxon'],
    title: 'Liste des espèces',
    icon: 'List',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: true,
    component: null,
    dataRequirements: ['synthese', 'taxonomie', 'statuts'],
    category: 'liste',
    kind: 'table',
    table: { mode: 'liste' },
    description: 'Tableau filtrable de toutes les espèces observées',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extractListeEspeces,
    exportProfile: {
      pdfEnabled: false,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    tableOrder: 1,
    info: {
      method: "Tableau de toutes les espèces observées sur le territoire, triable par nom scientifique, nom vernaculaire, groupe ou nombre d'observations. Chaque ligne correspond à un taxon valide (cd_ref TaxRef). Le lien INPN renvoie vers la fiche nationale de l'espèce.",
      insight: "Permet d'identifier rapidement les espèces présentes sur le territoire et de repérer les plus observées. Utile pour préparer des inventaires naturalistes ou des rapports de biodiversité.",
    },
  },
]
