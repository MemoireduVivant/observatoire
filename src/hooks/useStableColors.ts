// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useMemo } from 'react'
import { useComparisonColorMaps } from '../contexts/ComparisonColorContext'
import { generateColorRamp } from '../utils/colors'

/**
 * Retourne un tableau de couleurs stables pour une liste d'items catégoriels.
 *
 * En mode comparaison (ComparisonColorContext actif), les couleurs proviennent
 * du mapping partagé construit à partir de l'union des deux territoires.
 * En mode normal, fallback sur le générateur standard (generateColorRamp par défaut).
 *
 * @param items   Liste triée des noms de catégories (ex. groupes taxonomiques)
 * @param field   Nom du champ ('groupe', 'group2', 'ordre', 'famille', 'redList', 'statut')
 * @param ramp    Rampe de couleurs (issue de useChartRamp)
 * @param gen     Générateur fallback (par défaut generateColorRamp)
 */
export function useStableColors(
  items: string[],
  field: string,
  ramp: string[],
  gen: (count: number, ramp: string[]) => string[] = generateColorRamp,
): string[] {
  const comparisonMaps = useComparisonColorMaps()

  return useMemo(() => {
    if (comparisonMaps && items.length > 0) {
      const fieldMap = comparisonMaps.get(field)
      if (fieldMap) {
        const mapped = items.map(item => fieldMap.get(item))
        if (mapped.every((c): c is string => c !== undefined)) {
          return mapped
        }
      }
    }
    return gen(items.length, ramp)
  }, [items, field, ramp, gen, comparisonMaps])
}
