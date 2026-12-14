// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Statuts de conservation » (Waffle) du territoire (story `backlog-vue-tableau-7`,
 * D7-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur
 * `WaffleStatutsConservation` l'appelle pour dessiner (et pour le territoire comparé), l'extracteur
 * de la Vue tableau pour tabuler.
 *
 * Mêmes espèces que « Statuts listes rouges » (`construireListesRouges` : tous les filtres sauf la
 * catégorie LR, une espèce comptable dans UNE catégorie, sans liste rouge ⇒ « Non évalué »), dans
 * l'ordre du Waffle : par nombre d'espèces décroissant.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { WaffleStatutItem } from '@/components/dashboards/presentation/WaffleStatutsConservationPresentation'
import { construireListesRouges } from './listesRouges'

export interface WaffleConstruit {
  data: WaffleStatutItem[]
  total: number
}

/** Les cellules du Waffle ; `null` sans espèce. */
export function construireWaffleStatuts(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): WaffleConstruit | null {
  const categories = construireListesRouges(observations, speciesData, filters)
  const total = categories.reduce((s, c) => s + c.value, 0)
  if (total === 0) return null
  const data = categories
    .slice()
    .sort((a, b) => b.value - a.value)
    .map((c) => ({ id: c.category, label: `${c.category} (${c.value})`, value: c.value }))
  return { data, total }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `waffle`). */
export function proprietesTableWaffleStatuts(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  return construireWaffleStatuts(commune.observations, speciesData, filters ?? SANS_FILTRE) ?? { data: [], total: 0 }
}
