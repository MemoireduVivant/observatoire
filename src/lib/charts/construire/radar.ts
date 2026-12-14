// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur du « Profil biodiversité » (Radar) du territoire (story `backlog-vue-tableau-7`,
 * D7-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `RadarComparaison`
 * l'appelle pour dessiner (et pour le territoire comparé), l'extracteur de la Vue tableau pour
 * tabuler.
 *
 * Tous les filtres. Cinq valeurs BRUTES : richesse (espèces comptables, INV-004), abondance
 * (observations), taux d'espèces menacées (%), diversité taxonomique (familles), ancienneté
 * (années d'observation). Le dessin les normalise sur un plafond par axe ; la table donne les
 * valeurs brutes (le choix de la fiche, `rawValuesByKey`).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { RadarPresentationDatum } from '@/components/dashboards/presentation/RadarComparaisonPresentation'
import { filterObservations } from '@/utils/filterUtils'
import { addEspeceFeed } from '@/lib/especeComptable'

/** Libellés d'axe du graphique (retour à la ligne compris). */
export const AXIS_LABELS: Record<string, string> = {
  nb_esp: 'Richesse\nspécifique',
  nb_obs: 'Abondance\n(nb obs)',
  taux_menacees: 'Espèces\nmenacées (%)',
  diversite_taxonomique: 'Diversité\ntaxonomique',
  anciennete_obs: 'Ancienneté\n(nb années)',
}

/** Les mêmes libellés pour la table : l'unité ajoutée aux deux axes qui n'en portent pas (C3). */
const AXIS_LABELS_TABLE: Record<string, string> = {
  ...AXIS_LABELS,
  nb_esp: "Richesse spécifique (nb d'espèces)",
  diversite_taxonomique: 'Diversité taxonomique (nb de familles)',
}

export const AXIS_KEYS = ['nb_esp', 'nb_obs', 'taux_menacees', 'diversite_taxonomique', 'anciennete_obs'] as const
export type AxisKey = typeof AXIS_KEYS[number]
export type ValeursRadar = Record<AxisKey, number>

/** Plafond de référence de chaque axe : évite que les observations écrasent les autres axes. */
const AXIS_REF_MAX: Record<AxisKey, number> = {
  nb_esp: 600,
  nb_obs: 30000,
  taux_menacees: 25,
  diversite_taxonomique: 80,
  anciennete_obs: 20,
}

/** Les cinq valeurs brutes ; `null` sans espèce. */
export function valeursBrutesRadar(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): ValeursRadar | null {
  const especes = new Set<string>()
  const familles = new Set<string>()
  const annees = new Set<number>()
  const menacees = new Set<string>()
  let nbObs = 0
  for (const obs of filterObservations(observations as SyntheseInsee[], speciesData, filters)) {
    const sp = speciesData.get(obs['Cd Ref'])
    if (!sp) continue
    // [20-2] richesse repliée sur cd_ref_sp ; observations et années restent accumulées (D4/AC4).
    addEspeceFeed(especes, obs)
    familles.add(sp.famille || 'Inconnu')
    if (obs['An Obs']) annees.add(obs['An Obs'])
    nbObs += obs['Nb Obs']
    const lr = sp.listeRouge?.['Label Statut']?.toUpperCase() ?? ''
    // ⚠️ Divergence assumée (§Bornes 20-2, cf. KpiCards) : les menacées relèvent de l'ATTRIBUTION
    // DE STATUT par espèce (20-4/20-5), clé gardée sur le cd_ref RÉEL. D7-4 : le même champ de
    // liste rouge que le graphique.
    if (lr.startsWith('VU') || lr.startsWith('EN') || lr.startsWith('CR')) menacees.add(obs['Cd Ref'])
  }
  if (especes.size === 0) return null
  return {
    nb_esp: especes.size,
    nb_obs: nbObs,
    taux_menacees: Math.round((menacees.size / especes.size) * 1000) / 10,
    diversite_taxonomique: familles.size,
    anciennete_obs: annees.size,
  }
}

/** Une ligne par axe, la série `cle` normalisée sur [0, 100] (le dessin). */
export function donneesRadar(valeurs: ValeursRadar, cle: string): RadarPresentationDatum[] {
  return AXIS_KEYS.map((axe) => ({ axe, [cle]: Math.min(100, Math.round((valeurs[axe] / AXIS_REF_MAX[axe]) * 100)) }))
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/**
 * Props du projecteur (famille `radar`) : la série porte le NOM du territoire (l'en-tête de sa
 * colonne), les valeurs brutes viennent de `rawValuesByKey`.
 */
export function proprietesTableRadar(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  const valeurs = valeursBrutesRadar(commune.observations, speciesData, filters ?? SANS_FILTRE)
  if (!valeurs) return {}
  const cle = commune.nom || 'Territoire'
  return { data: donneesRadar(valeurs, cle), keys: [cle], rawValuesByKey: { [cle]: valeurs }, axisLabels: AXIS_LABELS_TABLE }
}
