// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState, useMemo } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { filterObservations } from '../../utils/filterUtils'
import RadialBarPhenologiePresentation from './presentation/RadialBarPhenologiePresentation'
import { moisNonLocalises as calculerMoisNonLocalises } from '@/lib/sensibilite/dilution'
import { useDiffusionAffichage } from '@/contexts/DiffusionAffichageContext'
import { hachuresDiffusionVisible } from '@/lib/diffusionAffichageCore'
import { AUCUN_NON_LOCALISE } from './hachuresNonLocalise'
import type { RadialBarPhenoSerie } from './presentation/RadialBarPhenologiePresentation'
import { chartSelectionToFilterEvent } from './presentation/translators'
import type { ChartSelection } from './presentation/types'
import { MOIS_COURTS } from '@/lib/moisLibelles'
import { construireRosePheno } from '@/lib/charts/construire/phenologie'

interface RadialBarPhenologieProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

// Labels courts des 12 mois (axes du graphique) — index 0 = Janvier. Identité de données de la
// rose : la présentation retrouve le mois par ce libellé (source unique, `@/lib/moisLibelles`).
const MONTH_LABELS = MOIS_COURTS

// Nombre max de séries en mode stacked (au-delà → regrouper dans 'Autres')
const MAX_GROUPES = 8

/**
 * Conteneur territoire (story 16-5, T3) : dérivation store-couplée (somme par mois,
 * mode stacked par groupe, miroir `comparisonMonthValues`) et délégation du rendu à
 * `RadialBarPhenologiePresentation`. Geste neutre → `applyFilterEvent` (`selectedMois`,
 * source identique) ; `activeSelection` dérive des filtres.
 */
export default function RadialBarPhenologie({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: RadialBarPhenologieProps) {
  const [radialData, setRadialData] = useState<RadialBarPhenoSerie[] | null>(null)
  const [isStacked] = useState(false)
  const [moisNonLocalises, setMoisNonLocalises] = useState<ReadonlySet<number>>(() => new Set())
  // Story backlog-sensibilite-11 (AC9) : signal `hachures` coupé ⇒ ni trame ni légende.
  const hachures = hachuresDiffusionVisible(useDiffusionAffichage())

  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()

  // AC3 — comparisonMonthValues key = month index 1-12 (mode simple uniquement).
  const comparisonMonthValues = useMemo<Map<number, number>>(() => {
    if (isStacked || !comparisonCode || !communeData || !speciesData) return new Map()
    const compComm = communeData.get(comparisonCode)
    if (!compComm) return new Map()
    const filtersWithoutMois = { ...filters, selectedMois: null }
    const filtered = filterObservations(compComm.observations, speciesData, filtersWithoutMois)
    const totals = new Map<number, number>()
    filtered.forEach(obs => {
      const mois = obs['Mois Obs']
      if (mois === undefined || mois < 1 || mois > 12) return
      totals.set(mois, (totals.get(mois) || 0) + obs['Nb Obs'])
    })
    return totals
  }, [isStacked, comparisonCode, communeData, speciesData, filters])

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) {
      setRadialData(null)
      setMoisNonLocalises(new Set())
      return
    }

    // Filtrer les observations avec tous les filtres SAUF selectedMois
    const filtersWithoutMois = { ...filters, selectedMois: null }
    const filtered = filterObservations(commune.observations, speciesData, filtersWithoutMois)

    // Story backlog-sensibilite-7 (AC5) : sur les MÊMES lignes filtrées que la rose.
    setMoisNonLocalises(calculerMoisNonLocalises(filtered))

    if (filtered.length === 0) {
      setRadialData(null)
      return
    }

    if (!isStacked) {
      // --- Mode simple : une série avec la somme des observations par mois. Le constructeur est
      // celui de la Vue tableau (story backlog-vue-tableau-5, D5-1) : la table lit ces barres.
      setRadialData(construireRosePheno(commune.observations, speciesData, filters))
    } else {
      // --- Mode stacked : une série par groupe taxonomique (top MAX_GROUPES) ---
      const groupMonthMap = new Map<string, number[]>()

      filtered.forEach(obs => {
        const mois = obs['Mois Obs']
        if (mois === undefined) return
        const monthIdx = mois - 1
        if (monthIdx < 0 || monthIdx >= 12) return

        const species = speciesData.get(obs['Cd Ref'])
        const groupe = species?.groupe || 'Inconnu'

        if (!groupMonthMap.has(groupe)) {
          groupMonthMap.set(groupe, new Array<number>(12).fill(0))
        }
        groupMonthMap.get(groupe)![monthIdx] += obs['Nb Obs']
      })

      const groupTotals = Array.from(groupMonthMap.entries()).map(([id, months]) => ({
        id,
        total: months.reduce((a, b) => a + b, 0),
        months,
      }))
      groupTotals.sort((a, b) => b.total - a.total)

      const topGroupes = groupTotals.slice(0, MAX_GROUPES)
      const autresGroupes = groupTotals.slice(MAX_GROUPES)

      const series: RadialBarPhenoSerie[] = topGroupes.map(({ id, months }) => ({
        id,
        data: MONTH_LABELS.map((month, i) => ({ x: month, y: months[i] })),
      }))

      if (autresGroupes.length > 0) {
        const autresMonths = new Array<number>(12).fill(0)
        autresGroupes.forEach(({ months }) => {
          months.forEach((v, i) => { autresMonths[i] += v })
        })
        series.push({
          id: 'Autres',
          data: MONTH_LABELS.map((month, i) => ({ x: month, y: autresMonths[i] })),
        })
      }

      if (series.length === 0 || series.every(s => s.data.every(d => d.y === 0))) {
        setRadialData(null)
        return
      }

      setRadialData(series)
    }
  }, [communeData, speciesData, codeZone, filters, isStacked])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const activeSelection = useMemo(
    () => ({ dim: 'mois' as const, value: filters.selectedMois }),
    [filters.selectedMois],
  )

  const handleSelect = (sel: ChartSelection) => {
    const event = chartSelectionToFilterEvent(sel, 'RadialBarPhenologie')
    if (event) applyFilterEvent(event)
  }

  return (
    <RadialBarPhenologiePresentation
      data={radialData ?? []}
      isStacked={isStacked}
      onSelect={handleSelect}
      activeSelection={activeSelection}
      comparisonValues={hasComparison ? comparisonMonthValues : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
      moisNonLocalises={hachures ? moisNonLocalises : AUCUN_NON_LOCALISE}
    />
  )
}
