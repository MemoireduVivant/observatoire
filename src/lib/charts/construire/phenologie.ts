// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeurs de la phénologie mensuelle du territoire (story `backlog-vue-tableau-5`, D5-1 ;
 * contrat `docs/tables/contrat-vue-tableau.md`, D-VT2) : la courbe (`PhenoLine`) et la rose
 * (`RadialBarPhenologie`, mode simple). Les conteneurs les appellent pour dessiner, l'extracteur de
 * la Vue tableau pour tabuler.
 *
 * Les observations filtrées, sauf `selectedMois` (un SURLIGNAGE), sommées par mois. La courbe porte
 * les mois en toutes lettres, la rose leurs libellés courts : la présentation de la rose retrouve le
 * mois PAR CE LIBELLÉ (`moisLibelles.ts`), le constructeur les garde tels quels et seule la
 * projection écrit le mois long (C5).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { PhenoLineSerie } from '@/components/dashboards/presentation/PhenoLinePresentation'
import type { RadialBarPhenoSerie } from '@/components/dashboards/presentation/RadialBarPhenologiePresentation'
import { filterObservations } from '@/utils/filterUtils'
import { MOIS_COURTS, MOIS_LONGS } from '@/lib/moisLibelles'

/** Les observations dessinées (tous les filtres sauf le mois) et leur total par mois (index 0 = janvier). */
function parMois(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): { dessinees: SyntheseInsee[]; totaux: number[] } {
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, selectedMois: null })
  const totaux = new Array<number>(12).fill(0)
  for (const obs of dessinees) {
    const mois = obs['Mois Obs']
    if (mois === undefined || mois < 1 || mois > 12) continue
    totaux[mois - 1] += obs['Nb Obs']
  }
  return { dessinees, totaux }
}

export interface PhenologieConstruite {
  /** Une série, douze points (zéros compris : un point de courbe à zéro est dessiné). */
  data: PhenoLineSerie[]
  /** Les lignes qui dessinent la courbe (pour les mois non localisés de la diffusion). */
  observationsDessinees: SyntheseInsee[]
}

/** La courbe : douze mois en toutes lettres. */
export function construirePhenologie(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): PhenologieConstruite {
  const { dessinees, totaux } = parMois(observations, speciesData, filters)
  return {
    data: [{ id: 'Observations', data: MOIS_LONGS.map((x, i) => ({ x, y: Math.round(totaux[i]) })) }],
    observationsDessinees: dessinees,
  }
}

/** La rose, mode simple : douze mois courts ; `null` si aucune observation n'a de mois. */
export function construireRosePheno(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): RadialBarPhenoSerie[] | null {
  const { totaux } = parMois(observations, speciesData, filters)
  if (totaux.every((v) => v === 0)) return null
  return [{ id: 'Observations', data: MOIS_COURTS.map((x, i) => ({ x, y: totaux[i] })) }]
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `line`). */
export function proprietesTablePhenologie(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  return { data: construirePhenologie(commune.observations, speciesData, filters ?? SANS_FILTRE).data }
}

/** Props du projecteur (famille `radialBar`). */
export function proprietesTableRosePheno(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  return { data: construireRosePheno(commune.observations, speciesData, filters ?? SANS_FILTRE) ?? [] }
}
