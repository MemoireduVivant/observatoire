// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur du « Rythme de découverte » du territoire (story `backlog-vue-tableau-5`, D5-1 ;
 * contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `DecouvertesAnnuellesBar`
 * l'appelle pour dessiner, l'extracteur de la Vue tableau pour tabuler.
 *
 * Une espèce compte l'année de sa première observation (`especeKeyFeed`, INV-004). `selectedAnnee`
 * est un SURLIGNAGE : le filtrer ferait de toute espèce vue dans l'année une « découverte ».
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import { filterObservations } from '@/utils/filterUtils'
import { especeKeyFeed } from '@/lib/especeComptable'

/** Clé de série unique (mono-barre par année), partagée conteneur, adaptateur fiche et table. */
export const DECOUVERTES_SERIE_KEY = 'Nouvelles espèces'

/** Une ligne par année, valeur = nombre de nouvelles espèces. */
export interface DecouvertesAnnuellesBarDatum {
  année: string
  [key: string]: number | string
}

/** Les barres, sur les filtres tels que passés (le conteneur et le constructeur retirent l'année). */
export function buildDecouvertesData(
  observations: SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): DecouvertesAnnuellesBarDatum[] {
  const filtered = filterObservations(observations, speciesData, filters)

  const firstYearByCdRef = new Map<string, number>()
  filtered.forEach(obs => {
    // [20-2] découvertes = 1ʳᵉ obs par ESPÈCE : clé de comptage repliée cd_ref_sp
    const cdRef = especeKeyFeed(obs)
    if (cdRef === null) return // non-espèce : pas une « découverte » d'espèce
    const year = obs['An Obs']
    const current = firstYearByCdRef.get(cdRef)
    if (current === undefined || year < current) {
      firstYearByCdRef.set(cdRef, year)
    }
  })

  if (firstYearByCdRef.size === 0) return []

  const discoveriesByYear = new Map<number, number>()
  firstYearByCdRef.forEach(year => {
    discoveriesByYear.set(year, (discoveriesByYear.get(year) || 0) + 1)
  })

  const years = Array.from(discoveriesByYear.keys()).sort((a, b) => a - b)
  return years.map(y => ({
    année: String(y),
    [DECOUVERTES_SERIE_KEY]: discoveriesByYear.get(y) || 0,
  }))
}

/** Les barres du graphique : toutes les années, `selectedAnnee` retiré. */
export function construireDecouvertes(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): DecouvertesAnnuellesBarDatum[] {
  return buildDecouvertesData(observations as SyntheseInsee[], speciesData, { ...filters, selectedAnnee: null })
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `bar`, mono-série). */
export function proprietesTableDecouvertes(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  return { points: construireDecouvertes(commune.observations, speciesData, filters ?? SANS_FILTRE), keys: [DECOUVERTES_SERIE_KEY] }
}
