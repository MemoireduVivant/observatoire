// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les tableaux du rapport PDF territoire (story `backlog-vue-tableau-2`, D2-4, AC5).
 *
 * Une table par stat déclarée `exportProfile.pdfLayout: 'viz+table'` qui a un extracteur, calculée
 * avec les FILTRES sous lesquels les graphiques ont été capturés à l'écran (D-VT1 : la table
 * redessine le graphique montré ; contrat C9 : table = CSV = PDF). Avant cette story, l'extracteur
 * était appelé sans filtres : un tableau non filtré sous un graphique filtré.
 *
 * ⚠️ `shareMode` (stats choisies pour le partage) et les images capturées peuvent diverger : constat
 * à part, versé dans `deferred-work.md`, hors de cette fonction.
 */
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { ChartTableData } from '@/utils/chartDataExport'
import type { FilterState } from '@/types'

export function construireTableauxPdf({ commune, speciesData, statsOrder, filters }: {
  commune: CommuneData
  speciesData: Map<string, SpeciesData>
  statsOrder: readonly string[]
  filters: FilterState
}): Record<string, ChartTableData> {
  const result: Record<string, ChartTableData> = {}
  for (const key of statsOrder) {
    const statDef = STATS_REGISTRY.find(s => s.key === key)
    if (statDef?.exportProfile?.pdfLayout !== 'viz+table') continue
    if (!statDef.dataExtractor) continue
    try {
      result[key] = statDef.dataExtractor(commune, speciesData, filters)
    } catch (err) {
      console.error('chartTableData extraction failed for', key, err)
    }
  }
  return result
}
