// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { useMemo } from 'react'
import type { ComparisonColorMaps } from '@/contexts/ComparisonColorContext'
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import { generateColorRamp, generateCategoricalColors } from '@/utils/colors'
import { categorieListeRouge } from '@/utils/lrMapping'

/**
 * Calcule les maps de couleurs stables pour la comparaison de 2 territoires (R3-bis).
 * L'union des groupes des 2 territoires garantit la même couleur pour le même groupe.
 *
 * Extrait de TerritoireComparisonClient.tsx (Phase E) — pas de changement de comportement.
 */
export function useComparisonColorMaps(
  codeBase: string,
  selectedCode: string,
  communeData: Map<string, CommuneData> | null | undefined,
  speciesData: Map<string, SpeciesData> | null | undefined,
  chartRamp: string[]
): ComparisonColorMaps {
  return useMemo<ComparisonColorMaps>(() => {
    const maps: ComparisonColorMaps = new Map()
    if (!communeData || !speciesData || !selectedCode) return maps

    const codes = [codeBase, selectedCode]
    const TAXO_FIELDS = ['groupe', 'group2', 'ordre', 'famille'] as const
    const fieldValues = new Map<string, Set<string>>(
      TAXO_FIELDS.map(f => [f, new Set<string>()])
    )
    const redListValues = new Set<string>()
    const statutValues = new Set<string>()

    for (const code of codes) {
      const zone = communeData.get(code)
      if (!zone) continue
      zone.observations.forEach(obs => {
        const sp = speciesData.get(obs['Cd Ref'])
        if (!sp) return
        TAXO_FIELDS.forEach(field => {
          const val = sp[field as keyof typeof sp] as string
          if (val) fieldValues.get(field)!.add(val)
        })
        const lr = categorieListeRouge(sp.listeRouge)
        redListValues.add(lr)
        ;(sp.statuts ?? []).forEach((s: { 'LABEL STATUT (statuts)'?: string }) => {
          const label = s['LABEL STATUT (statuts)']
          if (label) statutValues.add(label)
        })
      })
    }

    TAXO_FIELDS.forEach(field => {
      const sorted = Array.from(fieldValues.get(field)!).sort()
      const colors = generateColorRamp(sorted.length, chartRamp)
      const colorMap = new Map<string, string>()
      sorted.forEach((val, i) => colorMap.set(val, colors[i]))
      maps.set(field, colorMap)
    })

    const rlSorted = Array.from(redListValues).sort()
    const rlColors = generateColorRamp(rlSorted.length, chartRamp)
    const rlMap = new Map<string, string>()
    rlSorted.forEach((val, i) => rlMap.set(val, rlColors[i]))
    maps.set('redList', rlMap)

    const stSorted = Array.from(statutValues).sort()
    const stColors = generateColorRamp(stSorted.length, chartRamp)
    const stMap = new Map<string, string>()
    stSorted.forEach((val, i) => stMap.set(val, stColors[i]))
    maps.set('statut', stMap)

    const famSorted = Array.from(fieldValues.get('famille')!).sort()
    const famCatColors = generateCategoricalColors(famSorted.length, chartRamp)
    const famCatMap = new Map<string, string>()
    famSorted.forEach((val, i) => famCatMap.set(val, famCatColors[i]))
    maps.set('famille_categorical', famCatMap)

    return maps
  }, [codeBase, selectedCode, communeData, speciesData, chartRamp])
}
