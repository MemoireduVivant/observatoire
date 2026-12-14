// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Fraîcheur des connaissances » du territoire (story `backlog-vue-tableau-5`,
 * D5-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `FunnelFraicheur`
 * l'appelle pour dessiner, l'extracteur de la Vue tableau pour tabuler.
 *
 * Quatre cohortes d'espèces comptables (`compteEspecesFeed`, INV-004) : toutes années, depuis 10 ans,
 * depuis 5 ans, cette année. Les filtres d'années (`anneeDebut`, `anneeFin`, `selectedAnnee`,
 * `excludeIncompleteYear`) sont ignorés : l'entonnoir fait son propre découpage temporel.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, FunnelData, SyntheseInsee } from '@/types'
import { filterObservations } from '@/utils/filterUtils'
import { compteEspecesFeed } from '@/lib/especeComptable'

/** Les filtres de l'entonnoir : tous, sauf ceux qui découpent les années. */
export function filtresFraicheur(filters: FilterState): FilterState {
  return { ...filters, anneeDebut: null, anneeFin: null, selectedAnnee: null, excludeIncompleteYear: false }
}

/** Les quatre cohortes ; `null` sans observation. */
export function construireFraicheur(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
  anneeCourante: number = new Date().getFullYear(),
): FunnelData | null {
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, filtresFraicheur(filters))
  if (dessinees.length === 0) return null
  // [20-2] nombre d'ESPÈCES par tranche → repli cd_ref_sp (miroir client de /api/territoires/funnel).
  const depuis = (an: number) => compteEspecesFeed(dessinees.filter((o) => o['An Obs'] >= an))
  return {
    total_historique: compteEspecesFeed(dessinees),
    depuis_10_ans: depuis(anneeCourante - 10),
    depuis_5_ans: depuis(anneeCourante - 5),
    cette_annee: depuis(anneeCourante),
  }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `funnel`) : le graphique du territoire compte des espèces. */
export function proprietesTableFraicheur(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  return { data: construireFraicheur(commune.observations, speciesData, filters ?? SANS_FILTRE), metricType: 'especes' }
}
