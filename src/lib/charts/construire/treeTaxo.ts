// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de l'Arbre du vivant du territoire (story `backlog-vue-tableau-6`, T5 ; contrat
 * `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `TreeTaxonomique` l'appelle pour
 * dessiner en mode territoire, l'extracteur de la Vue tableau pour tabuler.
 *
 * Mesure : nombre d'espèces DISTINCTES (`buildTaxoTree`, ADR-20-04), rangs vides compactés,
 * part propre des nœuds internes (INV-008). Le drill de ce graphique est LOCAL (`drillPath`) : il
 * arrive ici par l'état de vue que publie le conteneur (D6-5). Sans état de vue (PDF), la racine.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState } from '@/types'
import type { EtatVue } from '@/lib/statsRegistry/types'
import { buildSpeciesRepresentatives } from '@/utils/dataJoiner'
import { filterObservations } from '@/utils/filterUtils'
import { buildTaxoTree, computeAggregates, type TaxonDatum } from '@/lib/especes/buildTaxoTree'

/**
 * L'arbre complet du territoire, filtres appliqués (sans filtres : toutes les observations),
 * valeurs des nœuds internes agrégées. `null` : aucune observation retenue.
 */
export function construireArbreDuVivant(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): TaxonDatum | null {
  const filtered = filters ? filterObservations(commune.observations, speciesData, filters) : commune.observations
  if (filtered.length === 0) return null
  // [20-3] Déduplication par espèce repliée : le Set des cd_ref REPRÉSENTATIFS (pas `cd_ref_sp`
  // brut) — un `cd_ref_sp` d'espèce non observée seule n'a pas d'entrée au catalogue et serait
  // exclu de l'arbre (sous-comptage). Le représentant porte la taxonomie de son espèce.
  const observedCdRefs = new Set(buildSpeciesRepresentatives(filtered, speciesData).values())
  const root = buildTaxoTree(speciesData, observedCdRefs)
  if (root) computeAggregates(root) // AC8 (story 1) : valeurs agrégées pour les nœuds internes
  return root
}

/**
 * Chaîne des nœuds de la racine au nœud de `chemin` (noms), racine incluse. Un maillon
 * introuvable (filtres changés) ramène à la racine, comme le reset F3 du graphique.
 */
export function cheminArbreDuVivant(racine: TaxonDatum, chemin: readonly string[]): TaxonDatum[] {
  const chaine = [racine]
  for (const nom of chemin) {
    const enfant = chaine[chaine.length - 1].children?.find((c) => c.name === nom)
    if (!enfant) return [racine]
    chaine.push(enfant)
  }
  return chaine
}

/**
 * Props du projecteur (famille `tree`) : le nœud affiché (au `chemin` de l'état de vue, la racine
 * sinon), rattaché à ses ancêtres par une chaîne à enfant unique (colonnes Règne, Classe… au-dessus).
 */
export function proprietesTableTreeTaxo(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
  etatVue?: EtatVue,
): { data: TaxonDatum | null } {
  const racine = construireArbreDuVivant(commune, speciesData, filters)
  if (!racine) return { data: null }
  const chaine = cheminArbreDuVivant(racine, etatVue?.chemin ?? [])
  let data = chaine[chaine.length - 1]
  for (let i = chaine.length - 2; i >= 0; i--) data = { ...chaine[i], ownValue: undefined, children: [data] }
  return { data }
}
