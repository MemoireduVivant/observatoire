// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Top espèces » du territoire (story `backlog-vue-tableau-4`, D4-1 ; contrat
 * `docs/tables/contrat-vue-tableau.md`, D-VT2). `buildTopEspecesData` vivait dans le conteneur
 * `TopEspecesBar` (story 18-56) : il en sort, inchangé, pour que l'extracteur de la Vue tableau
 * l'appelle aussi. La table lit les barres affichées.
 *
 * Chaque barre porte, sans qu'il soit dessiné, le grain de diffusion de ses lignes
 * (`grainDiffusionExport`, série `backlog-sensibilite`, story 7, AC8) : la colonne
 * `COLONNE_GRAIN_DIFFUSION` de l'export ne disparaît pas.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `TopEspecesBarPresentation` (`nomFrancaisEspece` sur `nomVern`, liste TaxRef brute).
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { TopEspeceBar } from '@/components/dashboards/presentation/TopEspecesBarPresentation'
import type { GrainDiffusionExport } from '@/lib/sensibilite/dilution'
import { filterObservations } from '@/utils/filterUtils'
import { buildSpeciesRepresentatives } from '@/utils/dataJoiner'
import { especeKeyFeed } from '@/lib/especeComptable'
import { grainDiffusionExport } from '@/lib/sensibilite/dilution'

/** Nombre de barres dessinées. */
export const TOP_ESPECES = 15

export interface TopSpeciesItem {
  espece: string
  nomVern: string
  nbObs: number
  cdRef: string
  groupe: string
  nomValide: string
  /** Grain de diffusion des lignes de l'espèce (non dessiné, lu par l'export). */
  grainDiffusion: GrainDiffusionExport
}

/**
 * Les 15 espèces les plus observées, en ordre d'AFFICHAGE Nivo (rang croissant, `.reverse()`
 * interne, verrouillé par `TopEspecesBar.test.tsx`). `selectedEspece` est un filtre de
 * surlignage : il ne réduit pas les données.
 */
export function buildTopEspecesData(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState
): TopSpeciesItem[] {
  // Ignorer selectedEspece pour les données (highlight-filter)
  const filtersWithoutEspece: FilterState = { ...filters, selectedEspece: null }
  const filtered = filterObservations(observations as SyntheseInsee[], speciesData, filtersWithoutEspece)

  // [20-3] repli sous-espèce → espèce (cd_ref_sp) : une barre par espèce repliée.
  // Le nom/groupe/cdRef sont résolus via le cd_ref REPRÉSENTATIF (qui porte toujours
  // la taxonomie), pas via `cd_ref_sp` brut (souvent absent de speciesData).
  const representatives = buildSpeciesRepresentatives(filtered, speciesData)

  const speciesCounts = new Map<string, {
    nbObs: number; nomVern: string; nomValide: string; groupe: string; cdRef: string; lignes: SyntheseInsee[]
  }>()
  filtered.forEach(obs => {
    if (!speciesData.has(obs['Cd Ref'])) return
    const sp = especeKeyFeed(obs)
    if (sp === null) return // non-espèce : hors « top espèces » (Q1-bis)
    const existing = speciesCounts.get(sp)
    if (existing) {
      existing.nbObs += obs['Nb Obs']
      existing.lignes.push(obs)
    } else {
      const rep = representatives.get(sp)
      const spData = rep ? speciesData.get(rep) : undefined
      if (!rep || !spData) return
      speciesCounts.set(sp, {
        nbObs: obs['Nb Obs'],
        nomVern: spData.nomVern || spData.nomValide,
        nomValide: spData.nomValide,
        groupe: spData.group2 || spData.groupe || 'Autre',
        cdRef: rep,
        lignes: [obs],
      })
    }
  })

  if (speciesCounts.size === 0) return []

  const top15 = Array.from(speciesCounts.values())
    .sort((a, b) => b.nbObs - a.nbObs)
    .slice(0, TOP_ESPECES)
    .reverse()

  return top15.map(sp => ({
    espece: sp.nomVern.length > 25 ? sp.nomVern.substring(0, 24) + '…' : sp.nomVern,
    nomVern: sp.nomVern,
    nbObs: sp.nbObs,
    cdRef: sp.cdRef,
    groupe: sp.groupe,
    nomValide: sp.nomValide,
    grainDiffusion: grainDiffusionExport(sp.lignes),
  }))
}

/** Barres de la présentation : rang DÉCROISSANT (#1 en tête), la présentation ré-inverse pour Nivo. */
export function barresTopEspeces(items: readonly TopSpeciesItem[]): TopEspeceBar[] {
  return [...items].reverse().map((sp) => ({
    cdRef: sp.cdRef,
    nomVern: sp.nomVern,
    nomValide: sp.nomValide,
    groupe: sp.groupe,
    nbObs: sp.nbObs,
    grainDiffusion: sp.grainDiffusion,
  }))
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `topEspeces`) : les barres dans l'ordre du graphique. */
export function proprietesTableTopEspeces(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): { bars: TopEspeceBar[] } {
  return { bars: barresTopEspeces(buildTopEspecesData(commune.observations, speciesData, filters ?? SANS_FILTRE)) }
}
