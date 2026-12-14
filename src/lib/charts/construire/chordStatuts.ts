// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Groupes × Statuts LR » (Chord) du territoire (story `backlog-vue-tableau-7`,
 * D7-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `ChordGroupesStatuts`
 * l'appelle pour dessiner (et pour le territoire comparé), l'extracteur de la Vue tableau pour
 * tabuler.
 *
 * Règle de niveau PROPRE au Chord, conservée (story 3 : aligner les règles changerait le
 * graphique, Q-VT2) : le groupe, ou le sous-groupe dès qu'un groupe est posé. Le groupe, le
 * sous-groupe et la Liste rouge posés surlignent : ils sont retirés des données. Les 10 valeurs
 * les plus observées gardent une corde ; une valeur = le nombre d'espèces comptables (INV-004) du
 * croisement, lues sur leur `cd_ref` représentant (D7-4 : `sp.listeRouge`, la liste du graphique).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { ProjectionConstruite } from '@/lib/statsRegistry/extracteurProjete'
import { filterObservations } from '@/utils/filterUtils'
import { ancetresParValeur, HIERARCHIE_TERRITOIRE, valeurTaxo, type NiveauTaxonomique } from '@/lib/drill/niveauTaxonomique'
import { representantsParEspece } from './listesRouges'

export const LR_CATEGORIES = ['CR', 'EN', 'VU', 'NT', 'LC', 'Non évalué']
/**
 * Story `backlog-lr-badge-disparues-infobulle` (AC6) : les disparues ont leur arc sur les pages
 * territoire, sous leur code, au lieu de tomber en « Non évalué ». Elles n'entrent dans `keys` que
 * si le top 10 en porte (AC7 : pas d'arc vide, donc pas d'entrée vide dans la légende des petits
 * arcs). Hors de `LR_CATEGORIES` : le dérivé de la fiche taxon (`crossFilterDerive`) s'aligne sur
 * cette liste-là et ne les sert pas.
 */
export const LR_DISPARUES_CHORD = ['EX', 'EW', 'RE', 'CR*']

/**
 * Arc LR d'une espèce : son code s'il est une catégorie du chord ou une disparue (story
 * `backlog-lr-badge-disparues-infobulle`, AC6), sinon « Non évalué ». Avant, `RE`, `EX`, `EW` et
 * `CR*` y tombaient : la Pie-grièche grise comptait parmi les espèces non évaluées.
 */
export function arcLrChord(lrCode: string): string {
  return LR_CATEGORIES.includes(lrCode) || LR_DISPARUES_CHORD.includes(lrCode) ? lrCode : 'Non évalué'
}

/** Nombre de valeurs du niveau qui gardent une corde. */
export const TOP_CHORD = 10

/** Le niveau du Chord : le groupe, ou le sous-groupe dès qu'un groupe est posé. */
export function niveauChord(filters: FilterState): NiveauTaxonomique {
  return HIERARCHIE_TERRITOIRE[filters.selectedGroupe ? 1 : 0]
}

/** Les filtres qui dessinent le Chord : sans le groupe, le sous-groupe ni la Liste rouge. */
export function filtresChord(filters: FilterState): FilterState {
  return { ...filters, selectedGroupe: null, selectedGroup2: null, selectedRedListCategory: null }
}

/** Valeur du niveau → catégorie LR → nombre d'espèces comptables. */
export function especesParValeurEtLR(
  dessinees: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  niveau: NiveauTaxonomique,
): Map<string, Map<string, number>> {
  const croisements = new Map<string, Map<string, number>>()
  representantsParEspece(dessinees).forEach((cdRef) => {
    const species = speciesData.get(cdRef)
    if (!species) return
    const valeur = valeurTaxo(species, niveau.champ)
    const cat = arcLrChord(species.listeRouge?.['Code Statut'] || '')
    const parLR = croisements.get(valeur) ?? new Map<string, number>()
    parLR.set(cat, (parLR.get(cat) ?? 0) + 1)
    croisements.set(valeur, parLR)
  })
  return croisements
}

export interface ChordConstruit {
  matrix: number[][]
  /** Les valeurs du niveau (top 10, par observations décroissantes), puis les catégories LR. */
  keys: string[]
  niveau: NiveauTaxonomique
  /** Nombre de valeurs du niveau avant le top 10. */
  nbValeurs: number
  /** Ancêtres de chaque valeur du niveau (C2), par clé. */
  ancetres: Record<string, { libelle: string; valeur: string }[]>
}

/** La matrice du Chord ; `null` si aucune espèce n'a de catégorie menacée, quasi menacée ou LC. */
export function construireChordStatuts(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): ChordConstruit | null {
  const niveau = niveauChord(filters)
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, filtresChord(filters))
  // Observations par valeur : toutes les lignes, sans repli (ce n'est pas un comptage d'espèces).
  const nbObs = new Map<string, number>()
  for (const o of dessinees) {
    const species = speciesData.get(o['Cd Ref'])
    if (!species) continue
    const valeur = valeurTaxo(species, niveau.champ)
    nbObs.set(valeur, (nbObs.get(valeur) ?? 0) + o['Nb Obs'])
  }
  const croisements = especesParValeurEtLR(dessinees, speciesData, niveau)
  const evaluees = [...LR_DISPARUES_CHORD, ...LR_CATEGORIES.slice(0, 5)]
  const top = Array.from(croisements.keys())
    .sort((a, b) => (nbObs.get(b) ?? 0) - (nbObs.get(a) ?? 0))
    .slice(0, TOP_CHORD)
  // Le garde porte sur les valeurs retenues : un top 10 sans aucune liste rouge ne dessine que « Non évalué ».
  const aDesLR = top.some((g) => evaluees.some((c) => (croisements.get(g)?.get(c) ?? 0) > 0))
  if (!aDesLR) return null
  const disparues = LR_DISPARUES_CHORD.filter((c) => top.some((g) => (croisements.get(g)?.get(c) ?? 0) > 0))
  const lrKeys = [...disparues, ...LR_CATEGORIES]
  const keys = [...top, ...lrKeys]
  const matrix = keys.map(() => new Array<number>(keys.length).fill(0))
  top.forEach((g, gi) => {
    lrKeys.forEach((c, ci) => {
      const v = croisements.get(g)?.get(c) ?? 0
      matrix[gi][top.length + ci] = v
      matrix[top.length + ci][gi] = v
    })
  })
  const parValeur = ancetresParValeur(dessinees, speciesData, HIERARCHIE_TERRITOIRE.indexOf(niveau))
  const ancetres = Object.fromEntries(top.map((g) => [g, parValeur.get(g) ?? []]))
  return { matrix, keys, niveau, nbValeurs: croisements.size, ancetres }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/**
 * Props du projecteur (famille `chord`) : le niveau nomme la colonne ; au-delà de 10 valeurs, la
 * ligne de contexte dit que la table, comme le graphique, n'en garde que dix (C7).
 */
export function proprietesTableChordStatuts(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): ProjectionConstruite {
  const c = construireChordStatuts(commune.observations, speciesData, filters ?? SANS_FILTRE)
  const niveau = c?.niveau ?? niveauChord(filters ?? SANS_FILTRE)
  if (!c) return { props: {}, contexte: { dimension: niveau.libelle } }
  const note = c.nbValeurs > TOP_CHORD
    ? `Les ${TOP_CHORD} ${niveau.libellePluriel.toLowerCase()} les plus observés sur ${c.nbValeurs}`
    : undefined
  return {
    props: { matrix: c.matrix, keys: c.keys, ancetres: c.ancetres },
    contexte: { dimension: niveau.libelle, ...(note ? { note } : {}) },
  }
}
