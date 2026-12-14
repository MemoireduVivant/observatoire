// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeurs des deux stats « familles au fil des années » du territoire (story
 * `backlog-vue-tableau-5`, D5-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2) : le
 * Classement (`BumpFamilles`, rang) et l'Évolution (`AreaBumpFamilles`, volume). Les conteneurs les
 * appellent pour dessiner, l'extracteur de la Vue tableau pour tabuler.
 *
 * Les 10 familles les plus observées (toutes années), plus la famille surlignée hors du top 10.
 * `selectedFamille` est un SURLIGNAGE : il ne retire aucune famille des données.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `BumpFamillesPresentation` et `AreaBumpFamillesPresentation`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { BumpFamilleSerie } from '@/components/dashboards/presentation/BumpFamillesPresentation'
import type { AreaBumpFamilleSerie } from '@/components/dashboards/presentation/AreaBumpFamillesPresentation'
import { filterObservations } from '@/utils/filterUtils'

/** Nombre de familles dessinées (hors famille surlignée). */
export const MAX_FAMILLES = 10

/**
 * En dessous de ce nombre d'années distinctes, les présentations affichent « Données
 * insuffisantes » au lieu du graphique : la table n'a alors rien à tabuler.
 */
export const ANNEES_MIN_BUMP = 3

/** Observations par (famille, année), sur les observations passées (espèce absente écartée). */
export function volumesParFamille(
  observations: readonly Pick<SyntheseInsee, 'Cd Ref' | 'An Obs' | 'Nb Obs'>[],
  speciesData: Map<string, { famille?: string }>,
): Map<string, Map<number, number>> {
  const parFamille = new Map<string, Map<number, number>>()
  for (const o of observations) {
    const sp = speciesData.get(o['Cd Ref'])
    if (!sp) continue
    const famille = sp.famille || 'Inconnu'
    const annees = parFamille.get(famille) ?? new Map<number, number>()
    parFamille.set(famille, annees)
    annees.set(o['An Obs'], (annees.get(o['An Obs']) || 0) + o['Nb Obs'])
  }
  return parFamille
}

interface FamillesDessinees {
  annees: number[]
  volumes: Map<string, Map<number, number>>
  /** Top 10 par observations totales décroissantes, puis la famille surlignée hors top. */
  familles: string[]
}

function famillesDessinees(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): FamillesDessinees {
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, selectedFamille: null })
  const annees = Array.from(new Set(dessinees.map((o) => o['An Obs']))).sort((a, b) => a - b)
  const volumes = volumesParFamille(dessinees, speciesData)
  const totaux = Array.from(volumes, ([f, ym]) => [f, Array.from(ym.values()).reduce((s, n) => s + n, 0)] as const)
  const familles = totaux
    .slice()
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_FAMILLES)
    .map(([f]) => f)
  if (filters.selectedFamille) {
    const surlignees = Array.isArray(filters.selectedFamille) ? filters.selectedFamille : [filters.selectedFamille]
    for (const f of surlignees) if (!familles.includes(f) && volumes.has(f)) familles.push(f)
  }
  return { annees, volumes, familles }
}

export interface BumpFamillesConstruit {
  series: BumpFamilleSerie[]
  volumes: Map<string, Map<number, number>>
}

/** Classement : rang de chaque famille par année parmi les familles dessinées ; `null` sans observation. */
export function construireBumpFamilles(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): BumpFamillesConstruit {
  const { annees, volumes, familles } = famillesDessinees(observations, speciesData, filters)
  const rangs = new Map<number, Map<string, number>>()
  for (const an of annees) {
    const classement = familles
      .map((f) => ({ f, nb: volumes.get(f)?.get(an) ?? 0 }))
      .sort((a, b) => b.nb - a.nb)
    rangs.set(an, new Map(classement.map(({ f }, i) => [f, i + 1])))
  }
  const series = familles
    .map((famille) => ({
      id: famille,
      data: annees.map((x) => {
        const nb = volumes.get(famille)?.get(x) ?? 0
        return { x, y: nb === 0 ? null : (rangs.get(x)?.get(famille) ?? null) }
      }),
    }))
    // Une ligne de bump a besoin de deux points.
    .filter((s) => s.data.filter((d) => d.y !== null).length >= 2)
  return { series, volumes }
}

/** Évolution : le volume par année (zéro sans observation, l'aire n'accepte pas `null`). */
export function construireAreaBumpFamilles(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): { series: AreaBumpFamilleSerie[] } {
  const { annees, volumes, familles } = famillesDessinees(observations, speciesData, filters)
  return {
    series: familles.map((famille) => ({
      id: famille,
      data: annees.map((x) => ({ x, y: volumes.get(famille)?.get(x) ?? 0 })),
    })),
  }
}

/** Nombre d'années distinctes portées par les séries (le seuil des présentations). */
export function anneesDistinctes(series: readonly { data: readonly { x: number }[] }[]): number {
  const set = new Set<number>()
  for (const s of series) for (const d of s.data) set.add(d.x)
  return set.size
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `bump`) : chaque point porte aussi ses observations (annexe). */
export function proprietesTableBumpFamilles(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  const { series, volumes } = construireBumpFamilles(commune.observations, speciesData, filters ?? SANS_FILTRE)
  if (anneesDistinctes(series) < ANNEES_MIN_BUMP) return { series: [] }
  return {
    series: series.map((s) => ({
      id: s.id,
      data: s.data.map((d) => ({ ...d, nbObs: volumes.get(s.id)?.get(d.x) ?? 0 })),
    })),
  }
}

/** Props du projecteur (famille `bump`). */
export function proprietesTableAreaBumpFamilles(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  const { series } = construireAreaBumpFamilles(commune.observations, speciesData, filters ?? SANS_FILTRE)
  return { series: anneesDistinctes(series) < ANNEES_MIN_BUMP ? [] : series }
}
