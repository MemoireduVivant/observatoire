// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Groupes taxonomiques » du territoire (story `backlog-vue-tableau-4`, D4-1 ;
 * contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `GroupBubble` l'appelle pour
 * dessiner, l'extracteur de la Vue tableau pour tabuler : la table lit les bulles affichées.
 *
 * Niveau affiché par `resoudreNiveauAffiche` (départ « bulle », auto-descente, fratrie au terminal :
 * le comportement du graphique, story 3). Chaque bulle porte, sans qu'ils soient dessinés, son
 * nombre d'espèces (`especeKeyFeed`, INV-004) et ses ancêtres (colonnes de la table, C2).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `GroupBubblePresentation`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { GroupBubbleDatum } from '@/components/dashboards/presentation/GroupBubblePresentation'
import type { ProjectionConstruite } from '@/lib/statsRegistry/extracteurProjete'
import {
  ancetresParValeur,
  compterNiveau,
  resoudreNiveauAffiche,
  type NiveauTaxonomique,
} from '@/lib/drill/niveauTaxonomique'

export interface GroupesConstruits {
  niveau: NiveauTaxonomique
  /** Une bulle par valeur du niveau affiché, triées par observations décroissantes. */
  bulles: GroupBubbleDatum[]
}

export function construireGroupes(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): GroupesConstruits {
  const { niveau, indice, comptes, observationsDessinees } = resoudreNiveauAffiche({
    observations, speciesData, filters,
    variante: 'bulle', autoDescente: true, fratrie: true, mesure: 'nbObs',
  })
  const especes = compterNiveau(observationsDessinees, speciesData, niveau.champ, 'nbEspeces')
  const ancetres = ancetresParValeur(observationsDessinees, speciesData, indice)
  const bulles = Array.from(comptes, ([id, value]) => ({
    id,
    value,
    nbEspeces: especes.get(id) ?? 0,
    ancetres: ancetres.get(id) ?? [],
  })).sort((a, b) => b.value - a.value)
  return { niveau, bulles }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `pie`, via `bubbles`) ; le niveau affiché nomme la colonne. */
export function proprietesTableGroupes(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): ProjectionConstruite {
  const { niveau, bulles } = construireGroupes(commune.observations, speciesData, filters ?? SANS_FILTRE)
  return { props: { bubbles: bulles }, contexte: { dimension: niveau.libelle } }
}
