// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useMemo, useCallback } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { filterObservations } from '../../utils/filterUtils'
import type { FunnelData } from '../../types'
import NoDataAnimation from '../NoDataAnimation'
import FunnelFraicheurPresentation from './presentation/FunnelFraicheurPresentation'
import type { ChartSelection } from './presentation/types'
import { compteEspecesFeed } from '@/lib/especeComptable'
import { construireFraicheur, filtresFraicheur } from '@/lib/charts/construire/fraicheur'

interface FunnelFraicheurProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

/**
 * Conteneur TERRITOIRE de l'entonnoir de fraîcheur (story 16-8, T3). Garde le couplage
 * store (`useAppStore`) + tout le calcul client des cohortes d'**espèces distinctes**
 * par période + la comparaison + la traduction du geste `freshnessPeriod` →
 * `applyYearRangeEvent`, puis délègue le rendu à `<FunnelFraicheurPresentation>`
 * (`metricType='especes'` = comportement historique, non-régression stricte).
 */
export default function FunnelFraicheur({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: FunnelFraicheurProps) {
  const communeData = useAppStore(s => s.communeData)
  const speciesData = useAppStore(s => s.speciesData)
  const filters = useAppStore(s => s.filters)
  const applyYearRangeEvent = useAppStore(s => s.applyYearRangeEvent)

  const currentYear = useMemo(() => new Date().getFullYear(), [])

  // Détecte quelle tranche du funnel correspond au filtre temporel actif
  const activePeriod = useMemo((): string | null => {
    if (filters.anneeDebut === currentYear && !filters.anneeFin) return 'ya'
    if (filters.anneeDebut === currentYear - 5 && !filters.anneeFin) return '5a'
    if (filters.anneeDebut === currentYear - 10 && !filters.anneeFin) return '10a'
    return null
  }, [filters.anneeDebut, filters.anneeFin, currentYear])

  // Traduction du geste neutre (période cliquée) → événement de filtre territoire.
  const handleSelect = useCallback((sel: ChartSelection) => {
    switch (sel.value) {
      case 'hist': applyYearRangeEvent(null); break
      case '10a': applyYearRangeEvent(activePeriod === '10a' ? null : currentYear - 10); break
      case '5a': applyYearRangeEvent(activePeriod === '5a' ? null : currentYear - 5); break
      case 'ya': applyYearRangeEvent(activePeriod === 'ya' ? null : currentYear); break
    }
  }, [activePeriod, currentYear, applyYearRangeEvent])

  // Calcul côté client depuis les observations filtrées (cohérent avec tous les autres graphiques).
  // Filtres année/selectedAnnee/excludeIncompleteYear ignorés : le funnel a ses propres tranches.
  // Le constructeur est celui de la Vue tableau (story backlog-vue-tableau-5, D5-1).
  const data = useMemo<FunnelData | null>(() => {
    if (!communeData || !speciesData || !codeZone) return null
    const commune = communeData.get(codeZone)
    if (!commune) return null
    return construireFraicheur(commune.observations, speciesData, filters, currentYear)
  }, [communeData, speciesData, codeZone, filters, currentYear])

  // AC8 — comparisonStepValues : Map<step, count_espèces> côté territoire comparé.
  // Steps : 'hist' / '10a' / '5a' / 'ya' (préfixes alignés avec les ID Nivo).
  const comparisonStepValues = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compComm = communeData.get(comparisonCode)
    if (!compComm) return new Map()
    const filtered = filterObservations(compComm.observations, speciesData, filtresFraicheur(filters))
    if (filtered.length === 0) return new Map()
    const allSpecies = compteEspecesFeed(filtered)
    const last10 = compteEspecesFeed(filtered.filter(o => o['An Obs'] >= currentYear - 10))
    const last5 = compteEspecesFeed(filtered.filter(o => o['An Obs'] >= currentYear - 5))
    const thisYear = compteEspecesFeed(filtered.filter(o => o['An Obs'] >= currentYear))
    return new Map<string, number>([
      ['hist', allSpecies],
      ['10a', last10],
      ['5a', last5],
      ['ya', thisYear],
    ])
  }, [comparisonCode, communeData, speciesData, filters, currentYear])

  // NoDataAnimation conservé AU CONTENEUR (AC7) : cas « pas de matière territoriale ».
  if (!data || data.total_historique === 0) {
    return <NoDataAnimation message="Aucune donnée de fraîcheur disponible" portee="territoire" />
  }

  return (
    <FunnelFraicheurPresentation
      data={data}
      metricType="especes"
      comparisonStepValues={comparisonCode ? comparisonStepValues : undefined}
      currentTerritoireLabel={currentTerritoireLabel}
      comparisonTerritoireLabel={comparisonTerritoireLabel}
      onSelect={handleSelect}
      activeSelection={{ dim: 'freshnessPeriod', value: activePeriod }}
    />
  )
}
