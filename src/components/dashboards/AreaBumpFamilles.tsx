// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { filterObservations } from '../../utils/filterUtils'
import type { FilterState } from '../../types'
import { construireAreaBumpFamilles } from '@/lib/charts/construire/famillesParAnnee'
import AreaBumpFamillesPresentation from './presentation/AreaBumpFamillesPresentation'
import type { AreaBumpFamilleSerie, AreaBumpFamillesComparison } from './presentation/AreaBumpFamillesPresentation'
import type { ChartSelection } from './presentation/types'


interface AreaBumpFamillesProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

/**
 * Conteneur TERRITOIRE (story 18-46, T1) : dérivation store-couplée (top-10 des familles par
 * VOLUME d'observations année par année + miroir comparaison D4 « toutes familles ») et délégation
 * du rendu à `AreaBumpFamillesPresentation` (pure). Geste neutre → `applyFilterEvent`
 * (`selectedFamille`). `activeFamille` dérivé des filtres.
 *
 * Le gate « min 3 années » + le repli « Aucune donnée » sont portés par la présentation (AC9) :
 * le wrapper construit TOUJOURS les séries (plus d'early-return), la présentation décide du repli
 * depuis le nombre d'années distinctes — parité stricte territoire ↔ fiche.
 */
export default function AreaBumpFamilles({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: AreaBumpFamillesProps) {
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [series, setSeries] = useState<AreaBumpFamilleSerie[]>([])

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) { setSeries([]); return }

    // `selectedFamille` est un surlignage ; top 10 plus la famille surlignée, volume brut (zéro
    // sans observation : ResponsiveAreaBump ne supporte pas `null`). Le constructeur est celui de la
    // Vue tableau (story backlog-vue-tableau-5, D5-1) : la table lit ces séries.
    const { series: result } = construireAreaBumpFamilles(commune.observations, speciesData, filters)
    setSeries(result)
  }, [communeData, speciesData, codeZone, filters])

  // AC5 — Map<famille, Map<année, nb_obs>> côté territoire comparé. Pas de restriction top-N
  // côté comparison (contrairement à BumpFamilles) : on garde toutes les familles pour pouvoir
  // sommer sur les années affichées par la série courante (cf. D4 — sinon plages d'années
  // différentes entre territoires → comparaison faussée).
  const comparisonValuesByYear = useMemo<AreaBumpFamillesComparison>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compComm = communeData.get(comparisonCode)
    if (!compComm) return new Map()
    const filtersWithoutFamille: FilterState = { ...filters, selectedFamille: null }
    const obsFiltered = filterObservations(compComm.observations, speciesData, filtersWithoutFamille)
    const byYear = new Map<string, Map<number, number>>()
    obsFiltered.forEach(o => {
      const sp = speciesData.get(o['Cd Ref'])
      if (!sp) return
      const famille = sp.famille || 'Inconnu'
      const year = o['An Obs']
      if (!byYear.has(famille)) byYear.set(famille, new Map())
      const ym = byYear.get(famille)!
      ym.set(year, (ym.get(year) || 0) + o['Nb Obs'])
    })
    return byYear
  }, [comparisonCode, communeData, speciesData, filters])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const handleSelect = (sel: ChartSelection) => {
    if (sel.dim === 'famille') {
      applyFilterEvent({ filterKey: 'selectedFamille', value: String(sel.value), source: 'AreaBumpFamilles' })
    }
  }

  return (
    <AreaBumpFamillesPresentation
      series={series}
      onSelect={handleSelect}
      activeFamille={filters.selectedFamille}
      comparison={hasComparison ? comparisonValuesByYear : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
