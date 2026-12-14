// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Répartition groupes (Pie) » du territoire (story `backlog-vue-tableau-4`,
 * D4-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `PieGroupes`
 * l'appelle pour dessiner, l'extracteur de la Vue tableau pour tabuler.
 *
 * Niveau affiché par `resoudreNiveauAffiche` : départ « bulle », auto-descente, SANS fratrie (écart
 * conservé, Q-VT2 du cadrage). Secteurs BRUTS triés par observations décroissantes, chacun avec
 * ses ancêtres (colonnes de la table, C2) ; le pliage « Autres < 2 % » est celui de
 * `regroupementAutres.ts`, appliqué par la présentation et par le projecteur (D4-3).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `PieGroupesPresentation`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { PieGroupesInput } from '@/components/dashboards/presentation/PieGroupesPresentation'
import type { ProjectionConstruite } from '@/lib/statsRegistry/extracteurProjete'
import { ancetresParValeur, resoudreNiveauAffiche, type NiveauTaxonomique } from '@/lib/drill/niveauTaxonomique'

export interface PieGroupesConstruit {
  niveau: NiveauTaxonomique
  /** Secteurs bruts (avant « Autres »), par observations décroissantes ; vide sans observation. */
  secteurs: PieGroupesInput[]
}

export function construirePieGroupes(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): PieGroupesConstruit {
  const { niveau, indice, comptes, observationsDessinees } = resoudreNiveauAffiche({
    observations, speciesData, filters,
    variante: 'bulle', autoDescente: true, fratrie: false, mesure: 'nbObs',
  })
  const ancetres = ancetresParValeur(observationsDessinees, speciesData, indice)
  const secteurs = Array.from(comptes, ([id, value]) => ({ id, value, ancetres: ancetres.get(id) ?? [] }))
    .sort((a, b) => b.value - a.value)
  return { niveau, secteurs }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `pie`) ; le niveau affiché nomme la colonne. */
export function proprietesTablePieGroupes(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): ProjectionConstruite {
  const { niveau, secteurs } = construirePieGroupes(commune.observations, speciesData, filters ?? SANS_FILTRE)
  return { props: { data: secteurs }, contexte: { dimension: niveau.libelle } }
}
