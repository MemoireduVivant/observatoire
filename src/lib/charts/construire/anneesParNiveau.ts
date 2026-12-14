// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeurs des trois stats « année × niveau affiché » du territoire (story
 * `backlog-vue-tableau-5`, D5-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2) :
 * Observations par année, Évolution des groupes (stream), Richesse spécifique par année. Le
 * conteneur l'appelle pour dessiner, l'extracteur de la Vue tableau pour tabuler : la table lit les
 * segments affichés.
 *
 * Niveau affiché : un cran sous le filtre le plus profond (variante `drill`, sans auto-descente,
 * story 3) ; la Richesse garde en plus la fratrie au terminal. `selectedAnnee` est un SURLIGNAGE :
 * toutes les années restent dessinées. Une ligne par année, une clé par valeur du niveau, zéros
 * remplis comme dans le graphique (la table, elle, n'en fait pas de ligne : C1). Chaque série porte
 * ses ancêtres (colonnes de la table, C2), lus dans les observations qui la dessinent.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `GroupsEvolutionStreamPresentation`, `ObservationsAnnuellesBarPresentation` et `RichesseAnnuelleBarPresentation`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { ColonneAncetre } from '@/lib/charts/projeterTable'
import type { ProjectionConstruite } from '@/lib/statsRegistry/extracteurProjete'
import { filterObservations } from '@/utils/filterUtils'
import { especeKeyFeed } from '@/lib/especeComptable'
import {
  ancetresParValeur,
  HIERARCHIE_TERRITOIRE,
  niveauDeDepart,
  resoudreNiveauAffiche,
  valeurTaxo,
  type NiveauTaxonomique,
} from '@/lib/drill/niveauTaxonomique'

/** Une année du graphique : `year`, puis une clé par valeur du niveau affiché. */
export interface AnneeNiveauDatum {
  year: string
  [cle: string]: number | string
}

export interface AnneesParNiveau {
  niveau: NiveauTaxonomique
  /** Une ligne par année, croissante. */
  data: AnneeNiveauDatum[]
  /** Valeurs du niveau affiché, triées : l'ordre d'empilement. */
  keys: string[]
  /** Ancêtres de chaque série, du plus général au plus fin. */
  ancetres: Record<string, ColonneAncetre[]>
}

/**
 * Le cœur commun : agrège `mesure` par (année × valeur du niveau d'indice `indice`) sur les
 * observations déjà filtrées. Les espèces se comptent par `especeKeyFeed` (INV-004) : un taxon
 * qui n'est pas une espèce n'ajoute rien, mais sa série existe (à zéro), comme dans le graphique.
 */
function agreger(
  dessinees: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  indice: number,
  mesure: 'nbObs' | 'nbEspeces',
): AnneesParNiveau {
  const niveau = HIERARCHIE_TERRITOIRE[indice]
  const parAnnee = new Map<number, Map<string, { obs: number; especes: Set<string> }>>()
  const valeurs = new Set<string>()
  for (const obs of dessinees) {
    const espece = speciesData.get(obs['Cd Ref'])
    if (!espece) continue
    const valeur = valeurTaxo(espece, niveau.champ)
    valeurs.add(valeur)
    const annee = obs['An Obs']
    const cases = parAnnee.get(annee) ?? new Map()
    parAnnee.set(annee, cases)
    const cellule = cases.get(valeur) ?? { obs: 0, especes: new Set<string>() }
    cases.set(valeur, cellule)
    cellule.obs += obs['Nb Obs']
    const sp = especeKeyFeed(obs)
    if (sp !== null) cellule.especes.add(sp)
  }
  const keys = Array.from(valeurs).sort()
  const data = Array.from(parAnnee.keys())
    .sort((a, b) => a - b)
    .map((annee) => {
      const cases = parAnnee.get(annee)!
      const ligne: AnneeNiveauDatum = { year: String(annee) }
      for (const k of keys) {
        const c = cases.get(k)
        ligne[k] = c ? (mesure === 'nbObs' ? c.obs : c.especes.size) : 0
      }
      return ligne
    })
  return { niveau, data, keys, ancetres: Object.fromEntries(ancetresParValeur(dessinees, speciesData, indice)) }
}

/** Observations par année : la somme des observations, empilée par valeur du niveau. */
export function construireObsAnnuelles(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): AnneesParNiveau {
  const sansAnnee: FilterState = { ...filters, selectedAnnee: null }
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, sansAnnee)
  return agreger(dessinees, speciesData, niveauDeDepart(filters, 'drill'), 'nbObs')
}

/** Évolution des groupes (stream) : le même agrégat que les barres d'observations par année. */
export const construireEvolutionGroupes = construireObsAnnuelles

/** Richesse spécifique par année : les espèces comptables distinctes, fratrie au terminal. */
export function construireRichesseAnnuelle(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): AnneesParNiveau {
  const { indice, observationsDessinees } = resoudreNiveauAffiche({
    observations, speciesData,
    filters: { ...filters, selectedAnnee: null },
    variante: 'drill', autoDescente: false, fratrie: true, mesure: 'nbEspeces',
  })
  return agreger(observationsDessinees, speciesData, indice, 'nbEspeces')
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

type Construire = typeof construireObsAnnuelles

/**
 * Props du projecteur (famille `bar`, forme longue) : les barres du graphique, plus les ancêtres
 * de chaque série ; le niveau affiché nomme la colonne.
 */
function proprietesTable(construire: Construire) {
  return (commune: CommuneData, speciesData: Map<string, SpeciesData>, filters?: FilterState): ProjectionConstruite => {
    const { niveau, data, keys, ancetres } = construire(commune.observations, speciesData, filters ?? SANS_FILTRE)
    return { props: { data, keys, ancetres }, contexte: { dimension: niveau.libelle } }
  }
}

export const proprietesTableObsAnnuelles = proprietesTable(construireObsAnnuelles)
export const proprietesTableEvolutionGroupes = proprietesTable(construireEvolutionGroupes)
export const proprietesTableRichesseAnnuelle = proprietesTable(construireRichesseAnnuelle)
