// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext } from 'react'
import { dimensionEstMultiple } from '@/components/dashboards/presentation/translators'
import type { ChartSelectionDim } from '@/components/dashboards/presentation/types'

/**
 * LE FILTRE DE CETTE DIMENSION EMPILE-T-IL ? (story backlog-smartphone-11)
 *
 * Le bouton de l'étiquette tactile dit « Ajouter {valeur} au filtre » quand le clic empile, et
 * « Filtrer sur {valeur} » quand il remplace. La réponse dépend du MONDE, pas du graphique :
 * `ordre`/`famille` empilent au territoire (`MULTI_FILTERS`) et remplacent en fiche (axe `taxo`,
 * `single`). Une présentation partagée ne sait pas où elle est montée ; le monde le lui dit ici.
 *
 * Défaut sans fournisseur : la vérité du territoire. La fiche pose
 * `dimensionEstMultipleFiche` une fois, dans `FicheCrossFilterBindingBase`.
 *
 * ⛔ La valeur est une FONCTION de module, stable : jamais une flèche créée au rendu, qui ferait
 * re-rendre chaque graphique consommateur à chaque rendu du fournisseur.
 */
const MultipliciteFiltreContext = createContext<(dim: ChartSelectionDim) => boolean>(dimensionEstMultiple)

export const MultipliciteFiltreProvider = MultipliciteFiltreContext.Provider

export function useDimensionEstMultiple(): (dim: ChartSelectionDim) => boolean {
  return useContext(MultipliciteFiltreContext)
}
