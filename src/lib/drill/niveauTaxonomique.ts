// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Niveau taxonomique AFFICHÉ par un graphique à drill du territoire, et les données qui le
 * dessinent (story `backlog-vue-tableau-3`, D3-1). PUR : ni store, ni React.
 *
 * Avant cette story, la hiérarchie `groupe → group2 → ordre → famille` était recopiée dans cinq
 * conteneurs, le niveau de départ calculé de trois façons et l'auto-descente recopiée trois fois,
 * le tout dans des `useEffect` qu'aucun extracteur ne peut appeler. Le graphique, sa table, son CSV
 * et son PDF lisent désormais le niveau ici : ils regroupent au même niveau par construction.
 *
 * Les écarts de comportement entre graphiques sont CONSERVÉS et deviennent des options nommées
 * (D3-2) : `variante` (règle de départ), `autoDescente`, `fratrie`. Les aligner changerait le
 * graphique : c'est la question Q-VT2 du cadrage, hors de cette story.
 */
import type { FilterState, SyntheseInsee } from '@/types'
import { filterObservations } from '@/utils/filterUtils'
import type { SpeciesData } from '@/utils/dataJoiner'
import { especeKeyFeed } from '@/lib/especeComptable'
import {
  filtresFratrie,
  getTaxonomicDrillLevel,
  type TaxonomicField,
  type TaxonomicFilterKey,
} from '@/lib/taxonomicDrilldown'

export interface NiveauTaxonomique {
  champ: TaxonomicField
  cleFiltre: TaxonomicFilterKey
  /** Nom du rang, en-tête de colonne (C3 du cadrage). */
  libelle: string
  libellePluriel: string
  /** Titre du graphique à ce niveau. */
  titre: string
  /** Mot de la phrase d'action des infobulles : « Cliquez pour filtrer par {motAction} ». */
  motAction: string
}

/**
 * Les 4 niveaux du territoire, du plus général au plus fin. Une seule paire de libellés pour les
 * groupes INPN (Q-VT1, D3-3) : `groupe` « Groupe », `group2` « Sous-groupe ».
 */
export const HIERARCHIE_TERRITOIRE: readonly NiveauTaxonomique[] = [
  { champ: 'groupe',  cleFiltre: 'selectedGroupe',  libelle: 'Groupe',      libellePluriel: 'Groupes',      titre: 'Groupes taxonomiques',      motAction: 'groupe taxonomique' },
  { champ: 'group2',  cleFiltre: 'selectedGroup2',  libelle: 'Sous-groupe', libellePluriel: 'Sous-groupes', titre: 'Sous-groupes taxonomiques', motAction: 'sous-groupe' },
  { champ: 'ordre',   cleFiltre: 'selectedOrdre',   libelle: 'Ordre',       libellePluriel: 'Ordres',       titre: 'Ordres',                    motAction: 'ordre' },
  { champ: 'famille', cleFiltre: 'selectedFamille', libelle: 'Famille',     libellePluriel: 'Familles',     titre: 'Familles',                  motAction: 'famille' },
]

const INDICE_FAMILLE = HIERARCHIE_TERRITOIRE.length - 1

/** Niveau de la hiérarchie pour un champ. */
export function niveauPourChamp(champ: TaxonomicField): NiveauTaxonomique {
  return HIERARCHIE_TERRITOIRE.find((n) => n.champ === champ)!
}

/** Valeur d'une espèce à un niveau, repli « Inconnu » sur une valeur vide (trou TaxRef). */
export function valeurTaxo(espece: Readonly<Record<TaxonomicField, string>>, champ: TaxonomicField): string {
  return espece[champ] || 'Inconnu'
}

/**
 * Règle de départ d'un graphique :
 * - `'bulle'` (Bubble, Pie, Marimekko) : ordre → 3, sous-groupe → 2, groupe → 1, sinon 0. Une
 *   famille posée seule laisse le départ au groupe ;
 * - `'heatmap'` : famille → 3, ordre ET sous-groupe → 2, groupe → 1 ;
 * - `'drill'` (Stream, Obs. par année, Richesse, Swarm) : un cran sous le filtre le plus profond,
 *   plafonné à la famille (`getTaxonomicDrillLevel`).
 */
export type VarianteDepart = 'bulle' | 'heatmap' | 'drill'

/** Indice dans `HIERARCHIE_TERRITOIRE` du niveau de départ. Un filtre multi-valeurs compte comme posé. */
export function niveauDeDepart(filters: FilterState, variante: VarianteDepart): number {
  switch (variante) {
    case 'bulle':
      if (filters.selectedOrdre)  return 3
      if (filters.selectedGroup2) return 2
      if (filters.selectedGroupe) return 1
      return 0
    case 'heatmap':
      if (filters.selectedFamille) return 3
      if (filters.selectedOrdre)   return 2
      if (filters.selectedGroup2)  return 2
      if (filters.selectedGroupe)  return 1
      return 0
    case 'drill':
      return HIERARCHIE_TERRITOIRE.indexOf(niveauPourChamp(getTaxonomicDrillLevel(filters).field))
  }
}

/** Ce que compte `comptes` : la somme des observations, ou les espèces comptables distinctes (INV-004). */
export type MesureNiveau = 'nbObs' | 'nbEspeces'

export interface EntreeNiveauAffiche {
  observations: readonly SyntheseInsee[]
  speciesData: Map<string, SpeciesData>
  /**
   * Filtres DÉJÀ retouchés par l'appelant (le graphique retire le filtre qu'il surligne :
   * `selectedMois`, `selectedAnnee`…). Le module ne décide pas lequel retirer.
   */
  filters: FilterState
  variante: VarianteDepart
  /** Tant que le niveau n'a qu'une valeur, descendre (plafonné à la famille). */
  autoDescente: boolean
  /** Au terminal, garder la fratrie du nœud sélectionné (`filtresFratrie`). */
  fratrie: boolean
  mesure: MesureNiveau
}

export interface NiveauAffiche {
  niveau: NiveauTaxonomique
  /** Indice de `niveau` dans `HIERARCHIE_TERRITOIRE`. */
  indice: number
  /** Les filtres qui dessinent le graphique (fratrie appliquée). Jamais écrits dans le store. */
  filtresDonnees: FilterState
  /** Valeur du niveau → mesure, dans l'ordre de première rencontre (l'appelant trie). */
  comptes: Map<string, number>
  /** Les observations qui dessinent le graphique (`filtresDonnees` appliqués, taxons absents écartés). */
  observationsDessinees: readonly SyntheseInsee[]
}

/**
 * Valeur du niveau `champ` → mesure, sur les observations passées. Les espèces se comptent par
 * `especeKeyFeed` (INV-004) : un compte d'espèces ne se somme jamais depuis des sous-niveaux.
 */
export function compterNiveau(
  filtrees: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  champ: TaxonomicField,
  mesure: MesureNiveau,
): Map<string, number> {
  if (mesure === 'nbObs') {
    const comptes = new Map<string, number>()
    for (const obs of filtrees) {
      const espece = speciesData.get(obs['Cd Ref'])
      if (!espece) continue
      const cle = valeurTaxo(espece, champ)
      comptes.set(cle, (comptes.get(cle) || 0) + obs['Nb Obs'])
    }
    return comptes
  }
  const especes = new Map<string, Set<string>>()
  for (const obs of filtrees) {
    const espece = speciesData.get(obs['Cd Ref'])
    if (!espece) continue
    const sp = especeKeyFeed(obs)
    const cle = valeurTaxo(espece, champ)
    if (!especes.has(cle)) especes.set(cle, new Set())
    if (sp !== null) especes.get(cle)!.add(sp)
  }
  return new Map(Array.from(especes, ([cle, set]) => [cle, set.size]))
}

/**
 * Le niveau qu'un graphique affiche, les filtres qui le dessinent et ses comptes par valeur.
 * Les observations d'une espèce absente du catalogue sont écartées (D-VT12), comme dans les
 * graphiques (`filterObservations`).
 */
export function resoudreNiveauAffiche(entree: EntreeNiveauAffiche): NiveauAffiche {
  const { observations, speciesData, filters, variante, autoDescente, fratrie, mesure } = entree
  const filtresDonnees = fratrie ? filtresFratrie(filters, speciesData) : filters
  const filtrees = filterObservations(observations as SyntheseInsee[], speciesData, filtresDonnees)

  let indice = niveauDeDepart(filters, variante)
  let comptes = compterNiveau(filtrees, speciesData, HIERARCHIE_TERRITOIRE[indice].champ, mesure)
  while (autoDescente && comptes.size <= 1 && indice < INDICE_FAMILLE) {
    indice++
    comptes = compterNiveau(filtrees, speciesData, HIERARCHIE_TERRITOIRE[indice].champ, mesure)
  }
  return { niveau: HIERARCHIE_TERRITOIRE[indice], indice, filtresDonnees, comptes, observationsDessinees: filtrees }
}

/**
 * Pour chaque valeur du niveau d'indice `indice`, ses ANCÊTRES (les niveaux au-dessus, du plus
 * général au plus fin), lus dans les observations qui la dessinent (story `backlog-vue-tableau-4`,
 * C2) : une colonne par niveau au-dessus, posé en filtre ou non (l'auto-descente en saute). Une
 * valeur rattachée à plusieurs ancêtres (« Inconnu », filtre multiple) les porte joints.
 */
export function ancetresParValeur(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  indice: number,
): Map<string, { libelle: string; valeur: string }[]> {
  const niveaux = HIERARCHIE_TERRITOIRE.slice(0, indice)
  const champ = HIERARCHIE_TERRITOIRE[indice].champ
  const valeurs = new Map<string, Set<string>[]>()
  for (const obs of observations) {
    const espece = speciesData.get(obs['Cd Ref'])
    if (!espece) continue
    const cle = valeurTaxo(espece, champ)
    const ensembles = valeurs.get(cle) ?? niveaux.map(() => new Set<string>())
    valeurs.set(cle, ensembles)
    niveaux.forEach((n, i) => ensembles[i].add(valeurTaxo(espece, n.champ)))
  }
  return new Map(
    Array.from(valeurs, ([cle, ensembles]) => [
      cle,
      niveaux.map((n, i) => ({ libelle: n.libelle, valeur: Array.from(ensembles[i]).join(', ') })),
    ]),
  )
}

/**
 * Colonnes ancêtres du niveau affiché pour le `ContexteTable` (C2 du cadrage) : les niveaux
 * au-dessus de `champ` dont le filtre est posé, du plus général au plus fin. Un filtre
 * multi-valeurs se lit en une valeur jointe.
 */
export function colonnesAncetres(
  filters: FilterState,
  champ: TaxonomicField,
): { libelle: string; valeur: string }[] {
  const colonnes: { libelle: string; valeur: string }[] = []
  for (const niveau of HIERARCHIE_TERRITOIRE) {
    if (niveau.champ === champ) break
    const v = filters[niveau.cleFiltre] as string | string[] | null | undefined
    if (v == null || (Array.isArray(v) && v.length === 0) || v === '') continue
    colonnes.push({ libelle: niveau.libelle, valeur: Array.isArray(v) ? v.join(', ') : v })
  }
  return colonnes
}
