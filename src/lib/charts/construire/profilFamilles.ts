// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur du « Profil multi-axes familles » du territoire (story `backlog-vue-tableau-7`,
 * D7-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur
 * `ParallelCoordinatesFamilles` l'appelle pour dessiner, l'extracteur de la Vue tableau pour
 * tabuler.
 *
 * Tous les filtres sauf `selectedFamille`, que la ligne surligne. Une ligne par famille dessinée,
 * AUCUN seuil (l'ancien extracteur gardait les familles d'au moins 3 espèces : sa table était
 * vide quand aucune n'en avait autant). Cinq axes, normalisés min-max pour le dessin ; la table lit
 * les valeurs brutes (`_raw`).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `ParallelCoordinatesFamilles`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { MesureTable } from '@/lib/charts/projeterTable'
import { filterObservations } from '@/utils/filterUtils'
import { addEspeceFeed } from '@/lib/especeComptable'

export interface FamilleRawMetrics {
  famille: string
  nb_esp: number
  nb_obs: number
  nb_statuts_reg: number
  nb_mois_actifs: number
  nb_annees: number
}

export interface ParallelDatum extends Record<string, unknown> {
  id: string
  _raw: FamilleRawMetrics
}

/** Les axes dessinés, dans l'ordre : la clé normalisée, le champ brut, la mesure de la table. */
export const AXES_PROFIL: readonly { id: string; brut: keyof FamilleRawMetrics; mesure: MesureTable }[] = [
  { id: 'nb_esp', brut: 'nb_esp', mesure: 'nb_especes' },
  { id: 'nb_obs', brut: 'nb_obs', mesure: 'nb_obs' },
  { id: 'nb_statuts', brut: 'nb_statuts_reg', mesure: 'nb_statuts' },
  { id: 'nb_mois', brut: 'nb_mois_actifs', mesure: 'nb_mois' },
  { id: 'nb_annees', brut: 'nb_annees', mesure: 'nb_annees' },
]

function normaliser(valeurs: number[]): number[] {
  const min = Math.min(...valeurs)
  const max = Math.max(...valeurs)
  if (max === min) return valeurs.map(() => 0.5)
  return valeurs.map((v) => (v - min) / (max - min))
}

/** Les lignes du graphique, dans l'ordre de première rencontre des familles. */
export function construireProfilFamilles(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): { data: ParallelDatum[] } {
  const parFamille = new Map<string, { especes: Set<string>; obs: number; types: Set<string>; mois: Set<number>; annees: Set<number> }>()
  for (const obs of filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, selectedFamille: null })) {
    const sp = speciesData.get(obs['Cd Ref'])
    if (!sp) continue
    const famille = sp.famille || 'Inconnu'
    const f = parFamille.get(famille) ?? { especes: new Set<string>(), obs: 0, types: new Set<string>(), mois: new Set<number>(), annees: new Set<number>() }
    parFamille.set(famille, f)
    // [20-2] richesse repliée sur cd_ref_sp ; les observations restent accumulées (D4/AC4).
    addEspeceFeed(f.especes, obs)
    f.obs += obs['Nb Obs']
    if (obs['An Obs']) f.annees.add(obs['An Obs'])
    if (obs['Mois Obs']) f.mois.add(obs['Mois Obs'])
    for (const s of sp.statuts) if (s['CD TYPE STATUT (statuts)']) f.types.add(s['CD TYPE STATUT (statuts)'])
  }
  const bruts: FamilleRawMetrics[] = Array.from(parFamille, ([famille, f]) => ({
    famille,
    nb_esp: f.especes.size,
    nb_obs: f.obs,
    nb_statuts_reg: f.types.size,
    nb_mois_actifs: f.mois.size,
    nb_annees: f.annees.size,
  }))
  const normes = AXES_PROFIL.map((a) => normaliser(bruts.map((m) => m[a.brut] as number)))
  const data = bruts.map((m, i) => ({
    id: m.famille,
    famille: m.famille,
    ...Object.fromEntries(AXES_PROFIL.map((a, j) => [a.id, normes[j][i]])),
    _raw: m,
  }))
  return { data }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `parallel`) : les lignes et les axes (champ brut, mesure). */
export function proprietesTableProfilFamilles(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  const { data } = construireProfilFamilles(commune.observations, speciesData, filters ?? SANS_FILTRE)
  return { data, axes: AXES_PROFIL.map((a) => ({ champ: a.brut, mesure: a.mesure })) }
}
