// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useMemo } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { filterObservations } from '../../utils/filterUtils'
import { useDrillBack } from '../../hooks/useDrillBack'
import { HIERARCHIE_TERRITOIRE, niveauDeDepart } from '@/lib/drill/niveauTaxonomique'
import { construireSwarm } from '@/lib/charts/construire/swarm'
import SwarmplotEspecesPresentation from './presentation/SwarmplotEspecesPresentation'
import type { ChartSelection } from './presentation/types'
import { especeKeyFeed } from '@/lib/especeComptable'

interface SwarmplotEspecesProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
}

/**
 * Conteneur TERRITOIRE (story 18-50, T1) : dérivation store-couplée (auto-drill `group1→group2→
 * ordre→famille` + projection top-300 des espèces du niveau courant + miroir comparaison) et délégation
 * du rendu à `SwarmplotEspecesPresentation` (pure). Geste neutre `{dim, value:<groupe>}` → `applyFilterEvent`.
 * Le drill (`niveauDeDepart` en variante `drill`, `useDrillBack`) reste ICI (Décision B — la présentation regroupe par le
 * champ `groupe` déjà projeté ; en fiche le champ est mono `group2_inpn`).
 */
export default function SwarmplotEspeces({ codeZone, comparisonCode, currentTerritoireLabel, comparisonTerritoireLabel, onDrillChange }: SwarmplotEspecesProps) {
  useDrillBack(onDrillChange)
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()

  // Un cran sous le filtre le plus profond, plafonné à la famille ; ni auto-descente ni fratrie.
  // Constructeur partagé avec la Vue tableau (story backlog-vue-tableau-4, D4-1).
  const { niveau, points: data } = useMemo(() => {
    const commune = communeData && speciesData && codeZone ? communeData.get(codeZone) : undefined
    if (!commune || !speciesData) return { niveau: HIERARCHIE_TERRITOIRE[niveauDeDepart(filters, 'drill')], points: [] }
    return construireSwarm(commune.observations, speciesData, filters)
  }, [communeData, speciesData, codeZone, filters])
  const groupField = niveau.champ

  // Map cdRef → nb_obs total du territoire comparé pour le miroir tooltip (lookup O(1))
  // P14 / DN5 (code review 2026-05-03) : top-300 appliqué côté miroir pour cohérence stricte
  // avec le swarm courant — espèces hors top-300 comparé renvoient null et affichent "Non observé".
  const comparisonValueMap = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compCommune = communeData.get(comparisonCode)
    if (!compCommune) return new Map()
    // [20-3] miroir keyé par cd_ref_sp (espèce repliée) — DOIT matcher l'`id` des points de `construireSwarm`,
    // sinon `valueMap.get(id)` ne trouve plus l'espèce dans l'autre territoire.
    const allSpObs = new Map<string, number>()
    filterObservations(compCommune.observations, speciesData, filters).forEach(obs => {
      const sp = especeKeyFeed(obs)
      if (sp === null) return // non-espèce : hors liste d'espèces (Q1-bis)
      allSpObs.set(sp, (allSpObs.get(sp) ?? 0) + obs['Nb Obs'])
    })
    return new Map(
      Array.from(allSpObs.entries())
        .sort(([, a], [, b]) => b - a)
        .slice(0, 300)
    )
  }, [comparisonCode, communeData, speciesData, filters])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel
  const filterKey = niveau.cleFiltre

  const handleSelect = (sel: ChartSelection) => {
    applyFilterEvent({ filterKey, value: String(sel.value), source: 'SwarmplotEspeces' })
  }

  return (
    <SwarmplotEspecesPresentation
      data={data}
      colorKey={groupField}
      groupFieldLabel={niveau.motAction}
      selectDim={groupField}
      onSelect={handleSelect}
      activeGroupe={null}
      comparison={hasComparison ? {
        valueMap: comparisonValueMap,
        currentTerritoireLabel: currentTerritoireLabel!,
        comparisonTerritoireLabel: comparisonTerritoireLabel!,
        noValueLabel: 'Hors périmètre',
      } : undefined}
      emptyMessage="Aucune donnée disponible"
      emptyPortee="territoire"
    />
  )
}
