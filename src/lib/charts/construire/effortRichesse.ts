// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Effort vs Richesse » du territoire (story `backlog-vue-tableau-5`, D5-1 ;
 * contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `EffortRichesseLine` l'appelle
 * pour dessiner, l'extracteur de la Vue tableau pour tabuler.
 *
 * Deux séries en valeurs BRUTES, dans l'ordre `[Espèces, Observations]` : la présentation les
 * normalise en % du maximum pour les superposer, le tooltip et la table gardent le brut. Les espèces
 * se comptent par `addEspeceFeed` (INV-004). `selectedAnnee` est un SURLIGNAGE.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { EffortRichesseRawSerie } from '@/components/dashboards/presentation/EffortRichesseLinePresentation'
import { filterObservations } from '@/utils/filterUtils'
import { addEspeceFeed } from '@/lib/especeComptable'

/** Les deux séries ; vide sans observation. */
export function construireEffortRichesse(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): EffortRichesseRawSerie[] {
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, selectedAnnee: null })

  const parAnnee = new Map<number, { nbObs: number; especes: Set<string> }>()
  for (const obs of dessinees) {
    const an = obs['An Obs']
    const s = parAnnee.get(an) ?? { nbObs: 0, especes: new Set<string>() }
    parAnnee.set(an, s)
    s.nbObs += obs['Nb Obs']
    // [20-2] richesse = nb d'espèces par année → repli cd_ref_sp ; `nbObs` reste accumulé (D4/AC4).
    addEspeceFeed(s.especes, obs)
  }
  if (parAnnee.size === 0) return []

  const annees = Array.from(parAnnee.keys()).sort((a, b) => a - b)
  return [
    { id: 'Espèces', data: annees.map((an_obs) => ({ an_obs, value: parAnnee.get(an_obs)!.especes.size })) },
    { id: 'Observations', data: annees.map((an_obs) => ({ an_obs, value: parAnnee.get(an_obs)!.nbObs })) },
  ]
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `line`, une série par mesure : espèces, puis observations). */
export function proprietesTableEffortRichesse(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  return { series: construireEffortRichesse(commune.observations, speciesData, filters ?? SANS_FILTRE) }
}
