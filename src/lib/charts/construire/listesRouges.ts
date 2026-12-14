// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Statuts listes rouges » du territoire (story `backlog-vue-tableau-7`, D7-1 ;
 * contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `RedListBar` l'appelle pour
 * dessiner, l'extracteur de la Vue tableau pour tabuler.
 *
 * Tous les filtres sauf `selectedRedListCategory`, que la barre surligne (D-VT1). Une espèce
 * comptable (`especeKeyFeed`, INV-004) n'entre que dans UNE catégorie : celle du premier `cd_ref`
 * rencontré pour elle, dont on lit la Liste rouge (`sp.listeRouge`, le verdict de la jointure, D7-4).
 * Les taxons absents du catalogue sont écartés, comme dans le graphique (D-VT12).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { RedListBarDatum } from '@/components/dashboards/presentation/RedListBarPresentation'
import { filterObservations } from '@/utils/filterUtils'
import { especeKeyFeed } from '@/lib/especeComptable'
import { categorieListeRouge } from '@/utils/lrMapping'
import { trierSelonOrdreUicn } from '@/lib/charts/codeUicnAxe'

/**
 * Un `cd_ref` représentant par espèce comptable (le premier rencontré) : une espèce repliée dont
 * l'espèce et la sous-espèce divergent de statut ne compte que dans une catégorie.
 */
export function representantsParEspece(observations: readonly SyntheseInsee[]): Map<string, string> {
  const representants = new Map<string, string>()
  for (const o of observations) {
    const sp = especeKeyFeed(o)
    if (sp === null) continue // non-espèce : hors comptage d'espèces
    if (!representants.has(sp)) representants.set(sp, o['Cd Ref'])
  }
  return representants
}

/** Les barres, de NE à EX (l'axe se lit comme l'échelle des menaces). */
export function construireListesRouges(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): RedListBarDatum[] {
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, selectedRedListCategory: null })
  const parCategorie = new Map<string, number>()
  representantsParEspece(dessinees).forEach((cdRef) => {
    const species = speciesData.get(cdRef)
    if (!species) return
    const statut = categorieListeRouge(species.listeRouge)
    parCategorie.set(statut, (parCategorie.get(statut) ?? 0) + 1)
  })
  const barres = Array.from(parCategorie, ([statut, value]) => ({ id: statut, category: statut, value }))
  return trierSelonOrdreUicn(barres, (b) => b.category)
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `redListBar`). */
export function proprietesTableListesRouges(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  return { data: construireListesRouges(commune.observations, speciesData, filters ?? SANS_FILTRE) }
}
