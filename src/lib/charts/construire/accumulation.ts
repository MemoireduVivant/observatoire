// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Accumulation d'espèces » du territoire (story `backlog-vue-tableau-5`, D5-1 ;
 * contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `AccumulationCurve` l'appelle
 * pour dessiner, l'extracteur de la Vue tableau pour tabuler.
 *
 * Une espèce comptable (`especeKeyFeed`, INV-004) entre dans la courbe l'année de sa première
 * observation ; le point d'une année porte le cumul. `selectedAnnee` est un SURLIGNAGE.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { AccumulationPoint } from '@/components/dashboards/presentation/AccumulationCurvePresentation'
import { filterObservations } from '@/utils/filterUtils'
import { especeKeyFeed } from '@/lib/especeComptable'

export interface AccumulationConstruite {
  id: string
  data: AccumulationPoint[]
}

/** La courbe ; `null` sans espèce. */
export function construireAccumulation(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): AccumulationConstruite | null {
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, selectedAnnee: null })

  const premiereAnnee = new Map<string, number>()
  for (const obs of dessinees) {
    // [20-2] courbe d'accumulation d'ESPÈCES : clé de comptage repliée cd_ref_sp
    const sp = especeKeyFeed(obs)
    if (sp === null) continue // non-espèce : n'entre pas dans la courbe
    const an = obs['An Obs']
    const actuelle = premiereAnnee.get(sp)
    if (actuelle === undefined || an < actuelle) premiereAnnee.set(sp, an)
  }
  if (premiereAnnee.size === 0) return null

  const parAnnee = new Map<number, number>()
  premiereAnnee.forEach((an) => parAnnee.set(an, (parAnnee.get(an) || 0) + 1))

  let cumul = 0
  const data = Array.from(parAnnee.keys())
    .sort((a, b) => a - b)
    .map((x, i) => {
      const precedent = cumul
      cumul += parAnnee.get(x)!
      return { x, y: cumul, previousY: i > 0 ? precedent : undefined }
    })
  return { id: 'Espèces cumulées', data }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `line`, série plate). */
export function proprietesTableAccumulation(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  const courbe = construireAccumulation(commune.observations, speciesData, filters ?? SANS_FILTRE)
  return courbe ? { data: courbe.data, serieId: courbe.id } : {}
}
