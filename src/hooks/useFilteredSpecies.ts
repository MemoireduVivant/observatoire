// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useMemo } from 'react'
import { useAppStore } from '../store/useAppStore'
import { filterObservations } from '../utils/filterUtils'
import type { FilterState, SyntheseInsee } from '../types'
import { etiquetteDiffusionLigne, type EtiquetteDiffusionLigne } from '@/lib/sensibilite/dilution'

export interface SpeciesTableRow {
  cdRef: string
  group1Inpn: string
  group2Inpn: string
  nomComplet: string
  nomVern: string
  nombreObservations: number
  /**
   * L'étiquette « 840 obs. signalées dans une maille 5 km », ou `null` (stories
   * backlog-sensibilite-7 puis backlog-diffusion-etiquette-compte). Calculée sur les lignes du feed
   * de ce `cd_ref` SOUS LES FILTRES ACTIFS (`etiquetteDiffusionLigne`) : tout taxon qui a au moins
   * une observation signalée l'a, taxon mixte compris ; son nombre est celui des signalées, sa
   * somme sur la liste est le chiffre du bouton « Toutes » (`selectedEspece` nul). Sous « Observées
   * ici seulement », le feed filtré n'a plus de signalée : aucune étiquette.
   */
  etiquette: EtiquetteDiffusionLigne | null
}

export function useFilteredSpecies(codeZone: string): {
  rows: SpeciesTableRow[]
  maxObservations: number
} {
  const { speciesData, communeData, filters } = useAppStore()
  const currentCommune = communeData?.get(codeZone)

  const rows = useMemo(() => {
    if (!speciesData || !currentCommune) {
      return []
    }

    const result: SpeciesTableRow[] = []

    // Highlight-filter : ignorer selectedEspece pour garder toutes les lignes visibles
    const filtersWithoutEspece: FilterState = { ...filters, selectedEspece: null }
    const filtered = filterObservations(currentCommune.observations, speciesData, filtersWithoutEspece)

    // Agréger nb_obs par cd_ref, et garder les lignes du feed de chaque cd_ref pour l'étiquette.
    const cdRefTotals = new Map<string, number>()
    const lignesParCdRef = new Map<string, SyntheseInsee[]>()
    filtered.forEach(obs => {
      cdRefTotals.set(obs['Cd Ref'], (cdRefTotals.get(obs['Cd Ref']) ?? 0) + obs['Nb Obs'])
      const l = lignesParCdRef.get(obs['Cd Ref'])
      if (l) l.push(obs)
      else lignesParCdRef.set(obs['Cd Ref'], [obs])
    })

    cdRefTotals.forEach((totalObs, cdRef) => {
      const species = speciesData.get(cdRef)
      if (!species || totalObs === 0) return

      result.push({
        cdRef,
        group1Inpn: species.groupe || '',
        group2Inpn: species.group2 || '',
        nomComplet: species.nomComplet || species.nomValide || '',
        nomVern: species.nomVern || '',
        nombreObservations: totalObs,
        etiquette: etiquetteDiffusionLigne(lignesParCdRef.get(cdRef) ?? []),
      })
    })

    return result
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speciesData, currentCommune, codeZone, filters])

  const maxObservations = useMemo(
    () => rows.reduce((max, r) => r.nombreObservations > max ? r.nombreObservations : max, 1),
    [rows]
  )

  return { rows, maxObservations }
}
