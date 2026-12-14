// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur du « Sankey Groupes → Statuts » du territoire (story `backlog-vue-tableau-7`, D7-1 ;
 * contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `SankeyGroupesStatuts`
 * l'appelle pour dessiner (et pour le territoire comparé), l'extracteur de la Vue tableau pour
 * tabuler.
 *
 * Hiérarchie PROPRE au Sankey, conservée (elle mêle les groupes INPN et la taxonomie
 * scientifique : groupe → classe, règne → embranchement → classe → ordre → famille) : le niveau
 * affiché et son filtre propre suivent le filtre posé le plus profond. Le filtre propre et la Liste
 * rouge surlignent (`filtresHorsPropre`). Un lien = le nombre d'espèces comptables (INV-004) d'un
 * croisement niveau × nœud LR, lues sur leur `cd_ref` représentant (D7-4 : `sp.listeRouge`).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `SankeyPresentation`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { SankeyLink, SankeyNode } from '@/components/dashboards/presentation/SankeyPresentation'
import type { EtatVue } from '@/lib/statsRegistry/types'
import type { ProjectionConstruite } from '@/lib/statsRegistry/extracteurProjete'
import { filterObservations } from '@/utils/filterUtils'
import { isValueInFilter } from '@/utils/filterHelpers'
import { LR_COLORS } from '@/utils/colors'
import { RANG_LIBELLE } from '@/lib/taxonRang'
import { representantsParEspece } from './listesRouges'

export const NON_EVALUE = 'Non évalué'

/**
 * Nœud LR d'une espèce : son code s'il a une couleur de rampe (`LR_COLORS`), sinon « Non évalué ».
 *
 * ⚠️ Story `backlog-lr-badge-disparues-infobulle` (AC6) : la liste figée qui vivait ici
 * (`CR … NA`) rangeait `RE`, `EX`, `EW` et `CR*` en « Non évalué », et le bouton « Masquer
 * "Non évalué" » faisait alors disparaître la Pie-grièche grise. La rampe porte désormais tout
 * code de `LR_SEVERITY_RANK` (garde `especeStatuts.test.ts`, AC6) : seuls `NE`, l'absence de
 * liste et un code inconnu tombent en « Non évalué ».
 */
export function noeudLrSankey(lrCode: string): string {
  return lrCode !== NON_EVALUE && Object.hasOwn(LR_COLORS, lrCode) ? lrCode : NON_EVALUE
}

export type ChampSankey = 'regne' | 'groupe' | 'phylum' | 'classe' | 'ordre' | 'famille'

interface NiveauSankey {
  champ: ChampSankey
  cleFiltre: keyof FilterState
  libelle: string
}

/** La chaîne du Sankey, du plus général au plus fin (le bouton retour la remonte). */
const CHAINE_SANKEY: readonly NiveauSankey[] = [
  { champ: 'regne', cleFiltre: 'selectedRegne', libelle: RANG_LIBELLE.regne },
  { champ: 'groupe', cleFiltre: 'selectedGroupe', libelle: 'Groupe' },
  { champ: 'phylum', cleFiltre: 'selectedPhylum', libelle: RANG_LIBELLE.phylum },
  { champ: 'classe', cleFiltre: 'selectedClasse', libelle: RANG_LIBELLE.classe },
  { champ: 'ordre', cleFiltre: 'selectedOrdre', libelle: RANG_LIBELLE.ordre },
  { champ: 'famille', cleFiltre: 'selectedFamille', libelle: RANG_LIBELLE.famille },
]
const niveauSankey = (champ: ChampSankey) => CHAINE_SANKEY.find((n) => n.champ === champ)!

/** Le niveau affiché : un cran sous le filtre posé le plus profond (la famille reste la famille). */
export function niveauAfficheSankey(filters: FilterState): NiveauSankey {
  if (filters.selectedFamille || filters.selectedOrdre) return niveauSankey('famille')
  if (filters.selectedClasse) return niveauSankey('ordre')
  if (filters.selectedPhylum || filters.selectedGroupe) return niveauSankey('classe')
  if (filters.selectedRegne) return niveauSankey('phylum')
  return niveauSankey('groupe')
}

/**
 * Filtres du Sankey sans sa clé propre (surbrillance des voisins) ni la Liste rouge.
 * Au niveau famille, la clé propre est le filtre lui-même : posée sans son ordre (panneau
 * Filtres, `setLineageFocus`), la retirer viderait tout le périmètre taxonomique et le
 * Sankey montrerait toutes les familles du territoire. On borne alors aux ordres des
 * familles retenues, comme à l'arrivée par le drill ; sans ordre connu, la famille reste.
 */
export function filtresHorsPropre(
  filters: FilterState,
  groupFilterKey: keyof FilterState,
  speciesData: Map<string, { ordre?: string; famille?: string }>,
): FilterState {
  const sansPropre: FilterState = { ...filters, [groupFilterKey]: null, selectedRedListCategory: null }
  if (groupFilterKey !== 'selectedFamille' || !filters.selectedFamille || filters.selectedOrdre) return sansPropre
  const ordres = new Set<string>()
  speciesData.forEach(sp => {
    if (sp.ordre && sp.famille && isValueInFilter<string>(filters.selectedFamille, sp.famille)) ordres.add(sp.ordre)
  })
  if (ordres.size === 0) return { ...sansPropre, selectedFamille: filters.selectedFamille }
  // Le store porte les clés de lignée multi-valuées, même si FilterState les type `string`.
  return { ...sansPropre, selectedOrdre: Array.from(ordres).sort() as unknown as string }
}

/** Valeur du niveau → nœud LR → nombre d'espèces comptables, sur les observations passées. */
export function especesParValeurEtNoeudLR(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): Map<string, Map<string, number>> {
  const niveau = niveauAfficheSankey(filters)
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, filtresHorsPropre(filters, niveau.cleFiltre, speciesData))
  const croisements = new Map<string, Map<string, number>>()
  representantsParEspece(dessinees).forEach((cdRef) => {
    const species = speciesData.get(cdRef)
    if (!species) return
    const valeur = species[niveau.champ] || 'Inconnu'
    const cat = noeudLrSankey(species.listeRouge?.['Code Statut'] || '')
    const parLR = croisements.get(valeur) ?? new Map<string, number>()
    parLR.set(cat, (parLR.get(cat) ?? 0) + 1)
    croisements.set(valeur, parLR)
  })
  return croisements
}

export interface SankeyConstruit {
  nodes: SankeyNode[]
  links: SankeyLink[]
  niveau: NiveauSankey
}

/** Les liens et nœuds du Sankey ; `null` sans aucun lien. */
export function construireSankeyStatuts(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): SankeyConstruit | null {
  const links: SankeyLink[] = []
  especesParValeurEtNoeudLR(observations, speciesData, filters).forEach((parLR, source) => {
    parLR.forEach((value, target) => { if (value > 0) links.push({ source, target, value }) })
  })
  if (links.length === 0) return null
  return { ...noeudsEtLiens(links), niveau: niveauAfficheSankey(filters) }
}

function noeudsEtLiens(links: SankeyLink[]): { nodes: SankeyNode[]; links: SankeyLink[] } {
  const ids = new Set<string>()
  links.forEach((l) => { ids.add(l.source); ids.add(l.target) })
  return { nodes: Array.from(ids, (id) => ({ id })), links }
}

/** Ce que le Sankey dessine quand le bouton masque « Non évalué » ; `null` s'il ne reste rien. */
export function sankeyVisible(
  data: { nodes: SankeyNode[]; links: SankeyLink[] },
  masquerNonEvalue: boolean,
): { nodes: SankeyNode[]; links: SankeyLink[] } | null {
  if (!masquerNonEvalue) return data
  const links = data.links.filter((l) => l.target !== NON_EVALUE)
  return links.length === 0 ? null : noeudsEtLiens(links)
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/**
 * Props du projecteur (famille `sankey`) : le niveau nomme la colonne source, les filtres posés au
 * dessus de lui sont des colonnes ancêtres (C2) ; le bouton « Non évalué » est un état de VUE que
 * le conteneur publie (`EtatVue.masquerNonEvalue`).
 */
export function proprietesTableSankeyStatuts(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
  etatVue?: EtatVue,
): ProjectionConstruite {
  const f = filters ?? SANS_FILTRE
  const niveau = niveauAfficheSankey(f)
  const indice = CHAINE_SANKEY.indexOf(niveau)
  const ancetres = CHAINE_SANKEY.slice(0, indice)
    .filter((n) => n.cleFiltre !== niveau.cleFiltre)
    .flatMap((n) => {
      const v = f[n.cleFiltre] as string | string[] | null | undefined
      if (v == null || v === '' || (Array.isArray(v) && v.length === 0)) return []
      return [{ libelle: n.libelle, valeur: Array.isArray(v) ? v.join(', ') : v }]
    })
  const s = construireSankeyStatuts(commune.observations, speciesData, f)
  const visible = s ? sankeyVisible(s, etatVue?.masquerNonEvalue === true) : null
  return { props: visible ?? {}, contexte: { dimension: niveau.libelle, ancetres } }
}
