// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Distribution individuelle espèces » du territoire (story
 * `backlog-vue-tableau-4`, D4-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le
 * conteneur `SwarmplotEspeces` l'appelle pour dessiner, l'extracteur de la Vue tableau pour
 * tabuler : la table lit les points affichés.
 *
 * Niveau affiché : un cran sous le filtre le plus profond (`niveauDeDepart`, variante `drill`), ni
 * auto-descente ni fratrie (story 3). Un point par espèce repliée (`especeKeyFeed`, INV-004 : un
 * genre n'est pas un point), nom et niveau lus sur le taxon représentant ; les 300 plus observées.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `SwarmplotEspecesPresentation`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { SwarmEspeceDatum } from '@/components/dashboards/presentation/SwarmplotEspecesPresentation'
import type { ProjectionConstruite } from '@/lib/statsRegistry/extracteurProjete'
import { filterObservations } from '@/utils/filterUtils'
import { buildSpeciesRepresentatives } from '@/utils/dataJoiner'
import { especeKeyFeed } from '@/lib/especeComptable'
import { HIERARCHIE_TERRITOIRE, niveauDeDepart, valeurTaxo, type NiveauTaxonomique } from '@/lib/drill/niveauTaxonomique'

/** Nombre de points dessinés : les espèces les plus observées. */
export const TOP_SWARM = 300

export interface SwarmConstruit {
  niveau: NiveauTaxonomique
  /** Un point par espèce, par observations décroissantes. */
  points: SwarmEspeceDatum[]
}

export function construireSwarm(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): SwarmConstruit {
  const niveau = HIERARCHIE_TERRITOIRE[niveauDeDepart(filters, 'drill')]
  const filtrees = filterObservations(observations as SyntheseInsee[], speciesData, filters)
  const representants = buildSpeciesRepresentatives(filtrees, speciesData)
  const parEspece = new Map<string, number>()
  for (const obs of filtrees) {
    const sp = especeKeyFeed(obs)
    if (sp === null) continue // non-espèce : hors liste d'espèces (Q1-bis)
    parEspece.set(sp, (parEspece.get(sp) ?? 0) + obs['Nb Obs'])
  }
  const points = Array.from(parEspece)
    .sort(([, a], [, b]) => b - a)
    .slice(0, TOP_SWARM)
    .flatMap(([sp, nbObs]) => {
      const rep = representants.get(sp)
      const espece = rep ? speciesData.get(rep) : undefined
      if (!espece) return []
      return [{
        id: sp,
        groupe: valeurTaxo(espece, niveau.champ),
        nbObs,
        nomValide: espece.nomValide || sp,
        nomVern: espece.nomVern || '',
      }]
    })
  return { niveau, points }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `swarm`) ; le niveau affiché nomme la colonne. */
export function proprietesTableSwarm(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): ProjectionConstruite {
  const { niveau, points } = construireSwarm(commune.observations, speciesData, filters ?? SANS_FILTRE)
  return { props: { data: points }, contexte: { dimension: niveau.libelle } }
}
