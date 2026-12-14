// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext, type ReactNode } from 'react'

/**
 * Fournit un mapping stable nom_categorie -> couleur pour chaque champ taxonomique.
 * Clé externe : nom du champ ('groupe', 'group2', 'ordre', 'famille', 'redList', 'statut')
 * Clé interne : valeur de la catégorie (ex. 'Oiseaux') -> couleur hex
 */
export type ComparisonColorMaps = Map<string, Map<string, string>>

const ComparisonColorContext = createContext<ComparisonColorMaps | null>(null)

export function ComparisonColorProvider({ maps, children }: { maps: ComparisonColorMaps; children: ReactNode }) {
  return <ComparisonColorContext.Provider value={maps}>{children}</ComparisonColorContext.Provider>
}

export function useComparisonColorMaps(): ComparisonColorMaps | null {
  return useContext(ComparisonColorContext)
}
