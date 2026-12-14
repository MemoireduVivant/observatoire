// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Statuts réglementaires » du territoire (story `backlog-vue-tableau-7`, D7-1 ;
 * contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `StatusTreemap` l'appelle pour
 * dessiner, l'extracteur de la Vue tableau pour tabuler.
 *
 * Tous les filtres sauf `selectedStatutReglementaire`, que la tuile surligne. Une tuile par
 * LIBELLÉ de statut (`LABEL STATUT`, celui que le treemap affiche, jamais le type `LB TYPE STATUT`),
 * plus « Non réglementé » pour les espèces sans statut. Une espèce comptable (INV-004) compte une
 * fois par statut, lue sur son `cd_ref` représentant.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { StatusTreemapNode } from '@/components/dashboards/presentation/StatusTreemapPresentation'
import { filterObservations } from '@/utils/filterUtils'
import { representantsParEspece } from './listesRouges'

const NON_REGLEMENTE = 'Non réglementé'

/** L'arbre du treemap : une tuile par statut, triées par nombre d'espèces décroissant. */
export function construireStatutsReglementaires(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): StatusTreemapNode {
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, selectedStatutReglementaire: null })
  const parStatut = new Map<string, Set<string>>()
  const ajouter = (statut: string, sp: string) => {
    const especes = parStatut.get(statut)
    if (especes) especes.add(sp)
    else parStatut.set(statut, new Set([sp]))
  }
  representantsParEspece(dessinees).forEach((cdRef, sp) => {
    const species = speciesData.get(cdRef)
    if (!species) return
    if (species.statuts.length === 0) return ajouter(NON_REGLEMENTE, sp)
    for (const s of species.statuts) ajouter(s['LABEL STATUT (statuts)'] || 'Inconnu', sp)
  })
  const children = Array.from(parStatut, ([id, especes]) => ({ id, value: especes.size })).sort((a, b) => b.value - a.value)
  return { id: 'Statuts Réglementaires', value: 0, children }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `treemap`, arbre sans rang). */
export function proprietesTableStatutsReglementaires(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  return { data: construireStatutsReglementaires(commune.observations, speciesData, filters ?? SANS_FILTRE) }
}
