// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Richesse vs Abondance » du territoire (story `backlog-vue-tableau-4`, D4-1 ;
 * contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). `computeFamilleStats` vivait, non exporté,
 * dans le conteneur `ScatterRichesseAbondance` : il en sort pour que la Vue tableau lise les points
 * affichés.
 *
 * Un point par famille : richesse = espèces distinctes repliées (`addEspeceFeed`, INV-004),
 * abondance = Σ observations ; une famille sans espèce ou sans observation n'est pas un point.
 * `selectedFamille` est un filtre de surlignage : il ne réduit pas les données. Le groupe d'une
 * famille est celui de sa première observation (comportement du graphique).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `ScatterRichesseAbondancePresentation`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { ScatterRichessePoint } from '@/components/dashboards/presentation/ScatterRichesseAbondancePresentation'
import { filterObservations } from '@/utils/filterUtils'
import { addEspeceFeed } from '@/lib/especeComptable'

/** Points par famille, dans l'ordre de première rencontre (l'ordre des séries du nuage, donc ses couleurs, ne bouge pas). */
export function construireScatterFamilles(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): ScatterRichessePoint[] {
  // Ignorer selectedFamille pour les données (highlight-filter)
  const filtrees = filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, selectedFamille: null })
  const familles = new Map<string, { nbObs: number; especes: Set<string>; groupe: string }>()
  for (const o of filtrees) {
    const sp = speciesData.get(o['Cd Ref'])
    if (!sp) continue
    const famille = sp.famille || 'Inconnu'
    let stat = familles.get(famille)
    if (!stat) {
      stat = { nbObs: 0, especes: new Set(), groupe: sp.groupe || 'Autre' }
      familles.set(famille, stat)
    }
    stat.nbObs += o['Nb Obs']
    // [20-2] richesse (nb d'espèces par famille) → repli cd_ref_sp
    addEspeceFeed(stat.especes, o)
  }
  return Array.from(familles)
    .filter(([, s]) => s.nbObs > 0 && s.especes.size > 0)
    .map(([id, s]) => ({ id, richesse: s.especes.size, nbObs: s.nbObs, groupe: s.groupe }))
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `scatter`) : les points dessinés. */
export function proprietesTableScatterFamilles(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): { points: ScatterRichessePoint[] } {
  // Par observations décroissantes : l'ordre de la table, que le nuage n'a pas.
  const points = construireScatterFamilles(commune.observations, speciesData, filters ?? SANS_FILTRE)
  return { points: [...points].sort((a, b) => b.nbObs - a.nbObs) }
}
