// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { filterObservations } from '../../utils/filterUtils'
import type { FilterState } from '../../types'
import { construireBumpFamilles, MAX_FAMILLES, volumesParFamille } from '@/lib/charts/construire/famillesParAnnee'
import BumpFamillesPresentation from './presentation/BumpFamillesPresentation'
import type { BumpFamilleSerie, BumpFamillesComparison } from './presentation/BumpFamillesPresentation'
import type { ChartSelection } from './presentation/types'


interface BumpFamillesProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

/**
 * Conteneur TERRITOIRE (story 18-45, T1) : dérivation store-couplée (classement des 10 familles
 * par année + miroir comparaison) et délégation du rendu à `BumpFamillesPresentation` (pure).
 * Geste neutre → `applyFilterEvent` (`selectedFamille`). `activeFamille` dérivé des filtres.
 *
 * Le gate « min 3 années » + le repli « Aucune donnée » sont portés par la présentation (AC9) :
 * le wrapper construit TOUJOURS les séries (plus d'early-return), la présentation décide du repli
 * depuis le nombre d'années distinctes — parité stricte territoire ↔ fiche.
 */
export default function BumpFamilles({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: BumpFamillesProps) {
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [series, setSeries] = useState<BumpFamilleSerie[]>([])

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) { setSeries([]); return }

    // `selectedFamille` est un surlignage ; top 10 plus la famille surlignée. Le constructeur est
    // celui de la Vue tableau (story backlog-vue-tableau-5, D5-1) : la table lit ces séries.
    const { series: result } = construireBumpFamilles(commune.observations, speciesData, filters)
    setSeries(result)
  }, [communeData, speciesData, codeZone, filters])

  // AC5 — comparisonRanksByYear : Map<famille, Map<année, rang>> côté territoire comparé.
  // Calculé sur le même top MAX_FAMILLES local que le territoire courant pour matcher
  // l'affichage (sinon le rang 11+ d'une famille hors-top n'aurait pas de sens visuel).
  // observedFamilies = Set des familles présentes dans le territoire comparé (toutes années,
  // y compris hors top-N) → permet de distinguer dans le tooltip "Hors top 10" de "Non observée".
  const comparisonRanks = useMemo<BumpFamillesComparison>(() => {
    if (!comparisonCode || !communeData || !speciesData) return { ranks: new Map(), observedFamilies: new Set() }
    const compComm = communeData.get(comparisonCode)
    if (!compComm) return { ranks: new Map(), observedFamilies: new Set() }
    const filtersWithoutFamille: FilterState = { ...filters, selectedFamille: null }
    const obsFiltered = filterObservations(compComm.observations, speciesData, filtersWithoutFamille)
    const familleByYear = volumesParFamille(obsFiltered, speciesData)
    const years = Array.from(new Set(obsFiltered.map(o => o['An Obs']))).sort()
    if (years.length === 0) return { ranks: new Map(), observedFamilies: new Set() }

    // Total par famille pour sélectionner le top
    const familleTotal = new Map<string, number>()
    familleByYear.forEach((ym, f) => {
      let t = 0
      ym.forEach(n => { t += n })
      familleTotal.set(f, t)
    })
    const observedFamilies = new Set(familleTotal.keys())
    const topFamilles = Array.from(familleTotal.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_FAMILLES)
      .map(([f]) => f)

    // Rang par (famille, année) sur le top local du territoire comparé
    const ranks = new Map<string, Map<number, number>>()
    years.forEach(year => {
      const rankList = topFamilles
        .map(f => ({ f, nb: familleByYear.get(f)?.get(year) ?? 0 }))
        .sort((a, b) => b.nb - a.nb)
      rankList.forEach(({ f, nb }, i) => {
        if (nb === 0) return // pas de rang si pas d'observation cette année
        if (!ranks.has(f)) ranks.set(f, new Map())
        ranks.get(f)!.set(year, i + 1)
      })
    })
    return { ranks, observedFamilies }
  }, [comparisonCode, communeData, speciesData, filters])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const handleSelect = (sel: ChartSelection) => {
    if (sel.dim === 'famille') {
      applyFilterEvent({ filterKey: 'selectedFamille', value: sel.value, source: 'BumpFamilles' })
    }
  }

  return (
    <BumpFamillesPresentation
      series={series}
      onSelect={handleSelect}
      activeFamille={filters.selectedFamille}
      comparison={hasComparison ? comparisonRanks : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
