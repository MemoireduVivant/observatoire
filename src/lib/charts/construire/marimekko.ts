// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur du « Marimekko Groupes × Statuts » du territoire (story `backlog-vue-tableau-7`,
 * D7-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur
 * `MarimekkoGroupesStatuts` l'appelle pour dessiner (et pour le territoire comparé), l'extracteur de
 * la Vue tableau pour tabuler.
 *
 * Niveau de départ « bulle », sans auto-descente ni fratrie (`niveauDeDepart`, story 3) : le
 * Marimekko retire seulement son filtre propre et la Liste rouge, qu'il surligne. Une colonne par
 * valeur du niveau, large de son nombre d'espèces comptables (INV-004) ; une cellule par catégorie
 * LR, lue sur le `cd_ref` représentant (D7-4 : `sp.listeRouge`, la liste du graphique).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `MarimekkoGroupesStatutsPresentation`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { ProjectionConstruite } from '@/lib/statsRegistry/extracteurProjete'
import { filterObservations } from '@/utils/filterUtils'
import {
  ancetresParValeur, HIERARCHIE_TERRITOIRE, niveauDeDepart, valeurTaxo, type NiveauTaxonomique,
} from '@/lib/drill/niveauTaxonomique'
import { representantsParEspece } from './listesRouges'

// Story backlog-lr-badge-disparues-infobulle (AC6) : les disparues ont leur segment, sous
// leur code et avec la couleur de la rampe. Avant, elles tombaient en « Non évalué ».
// ⚠️ Elles n'entrent dans la légende et les dimensions QUE si le territoire en porte (AC7,
// AC négatif) : une légende de douze entrées dont quatre vides partout serait du bruit.
const LR_DISPARUES = ['EX', 'EW', 'RE', 'CR*']

/** Catégories LR dans l'ordre d'affichage (plus menacé → moins menacé). */
export const LR_CATEGORIES_MARIMEKKO = [...LR_DISPARUES, 'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'Non évalué']

// Codes connus, sans « Non évalué » (valeur de repli).
const LR_KNOWN_CODES = new Set(LR_CATEGORIES_MARIMEKKO.slice(0, -1))

export interface MarimekkoEntry {
  id: string
  thickness: number
  EX: number
  EW: number
  RE: number
  'CR*': number
  CR: number
  EN: number
  VU: number
  NT: number
  LC: number
  DD: number
  NA: number
  'Non évalué': number
}

/** Catégories affichées : toutes, sauf les disparues absentes de chaque groupe. */
export function categoriesMarimekko(entries: readonly MarimekkoEntry[]): string[] {
  return LR_CATEGORIES_MARIMEKKO.filter(cat =>
    !LR_DISPARUES.includes(cat) || entries.some(e => (e[cat as keyof MarimekkoEntry] as number) > 0))
}

/** Le niveau du Marimekko : départ « bulle », sans auto-descente. */
export function niveauMarimekko(filters: FilterState): NiveauTaxonomique {
  return HIERARCHIE_TERRITOIRE[niveauDeDepart(filters, 'bulle')]
}

/** Valeur du niveau → catégorie LR → nombre d'espèces comptables, sur les observations passées. */
function especesParValeurEtLR(
  dessinees: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  niveau: NiveauTaxonomique,
): Map<string, Map<string, number>> {
  const croisements = new Map<string, Map<string, number>>()
  representantsParEspece(dessinees).forEach((cdRef) => {
    const species = speciesData.get(cdRef)
    if (!species) return
    const valeur = valeurTaxo(species, niveau.champ)
    const lrCode = species.listeRouge?.['Code Statut'] || ''
    const cat = LR_KNOWN_CODES.has(lrCode) ? lrCode : 'Non évalué'
    const parLR = croisements.get(valeur) ?? new Map<string, number>()
    parLR.set(cat, (parLR.get(cat) ?? 0) + 1)
    croisements.set(valeur, parLR)
  })
  return croisements
}

/** Les observations que dessine le Marimekko : sans son filtre propre ni la Liste rouge. */
function observationsDessinees(observations: readonly SyntheseInsee[], speciesData: Map<string, SpeciesData>, filters: FilterState) {
  const niveau = niveauMarimekko(filters)
  return filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, [niveau.cleFiltre]: null, selectedRedListCategory: null })
}

/** Nombre d'espèces par cellule `'<valeur>|<catégorie>'` (miroir du territoire comparé). */
export function cellulesMarimekko(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): Map<string, number> {
  const cellules = new Map<string, number>()
  especesParValeurEtLR(observationsDessinees(observations, speciesData, filters), speciesData, niveauMarimekko(filters))
    .forEach((parLR, valeur) => parLR.forEach((n, cat) => cellules.set(`${valeur}|${cat}`, n)))
  return cellules
}

export interface MarimekkoConstruit {
  /** Une colonne par valeur du niveau, la plus large à gauche. */
  entries: MarimekkoEntry[]
  niveau: NiveauTaxonomique
  /** Ancêtres de chaque valeur du niveau (C2), par id. */
  ancetres: Record<string, { libelle: string; valeur: string }[]>
}

/** Les colonnes du Marimekko ; `null` sans espèce. */
export function construireMarimekko(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): MarimekkoConstruit | null {
  const niveau = niveauMarimekko(filters)
  const dessinees = observationsDessinees(observations, speciesData, filters)
  const croisements = especesParValeurEtLR(dessinees, speciesData, niveau)
  if (croisements.size === 0) return null
  const entries: MarimekkoEntry[] = Array.from(croisements, ([id, parLR]) => {
    const entry: MarimekkoEntry = {
      id, thickness: 0,
      EX: 0, EW: 0, RE: 0, 'CR*': 0, CR: 0, EN: 0, VU: 0, NT: 0, LC: 0, DD: 0, NA: 0, 'Non évalué': 0,
    }
    parLR.forEach((n, cat) => {
      if (cat in entry) (entry as unknown as Record<string, number>)[cat] = n
      entry.thickness += n
    })
    return entry
  }).sort((a, b) => b.thickness - a.thickness)
  const parValeur = ancetresParValeur(dessinees, speciesData, HIERARCHIE_TERRITOIRE.indexOf(niveau))
  const ancetres = Object.fromEntries(entries.map((e) => [e.id, parValeur.get(e.id) ?? []]))
  return { entries, niveau, ancetres }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `marimekko`) ; le niveau affiché nomme la colonne. */
export function proprietesTableMarimekko(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): ProjectionConstruite {
  const f = filters ?? SANS_FILTRE
  const m = construireMarimekko(commune.observations, speciesData, f)
  if (!m) return { props: {}, contexte: { dimension: niveauMarimekko(f).libelle } }
  return {
    props: { data: m.entries, categories: categoriesMarimekko(m.entries), ancetres: m.ancetres },
    contexte: { dimension: m.niveau.libelle },
  }
}
