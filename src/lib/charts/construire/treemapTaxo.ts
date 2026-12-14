// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur du Treemap taxonomique du territoire (story `backlog-vue-tableau-6`, T2 ; contrat
 * `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `TreemapTaxonomique` l'appelle pour
 * dessiner, l'extracteur de la Vue tableau pour tabuler : la table lit les rectangles affichés.
 *
 * - {@link construireTreemapTaxo} : l'arbre complet `règne → classe → ordre → famille`, mesure
 *   = Σ `Nb Obs`, `nbEspeces` sur chaque nœud (D6-3, INV-004 par `especeKeyFeed`).
 * - {@link vueTreemapTaxo} : le nœud AFFICHÉ, déduit des filtres de rang (D6-4). Le graphique
 *   n'a plus de pile de drill locale : le filtre posé par le clic EST le drill.
 * - {@link proprietesTableTreemapTaxo} : les props que reçoit le projecteur, le nœud affiché
 *   rattaché à ses ancêtres (colonnes Règne, Classe… au-dessus de lui).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `TreemapTaxonomiquePresentation` (et le bouton retour de `TreemapTaxonomique`).
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState } from '@/types'
import type { TaxoLevel, TaxoNode } from '@/components/dashboards/presentation/TreemapTaxonomiquePresentation'
import { filterObservations } from '@/utils/filterUtils'
import { especeKeyFeed } from '@/lib/especeComptable'

/** Libellé de la racine (jamais une ligne de table, jamais un rectangle). */
export const RACINE_TREEMAP_TAXO = 'Toutes les observations'

/** À la racine, le Treemap montre trois niveaux sous elle : règne, classe, ordre. */
export const PROFONDEUR_RACINE_TREEMAP = 3

/** Jeton du rang vide (même jeton que les deux autres arbres ; la table l'écrit « Non renseigné »). */
const RANG_VIDE = 'Inconnu'

const NIVEAUX = ['regne', 'classe', 'ordre', 'famille'] as const

/** Nœud en construction : la somme des observations et l'ENSEMBLE des espèces sous lui. */
interface Brut {
  nbObs: number
  especes: Set<string>
  enfants: Map<string, Brut>
}

function brut(): Brut {
  return { nbObs: 0, especes: new Set(), enfants: new Map() }
}

/**
 * L'arbre complet du territoire, filtres appliqués (sans filtres : toutes les observations). Une
 * observation dont le taxon est absent du catalogue est écartée, comme dans le graphique (D-VT12).
 * `null` : aucune observation retenue.
 */
export function construireTreemapTaxo(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): TaxoNode | null {
  const observations = filters ? filterObservations(commune.observations, speciesData, filters) : commune.observations
  const racine = brut()
  for (const o of observations) {
    const sp = speciesData.get(o['Cd Ref'])
    if (!sp) continue
    const cle = especeKeyFeed(o)
    let courant = racine
    if (cle !== null) racine.especes.add(cle)
    for (const niveau of NIVEAUX) {
      const nom = sp[niveau] || RANG_VIDE
      let enfant = courant.enfants.get(nom)
      if (!enfant) {
        enfant = brut()
        courant.enfants.set(nom, enfant)
      }
      if (cle !== null) enfant.especes.add(cle)
      courant = enfant
    }
    courant.nbObs += o['Nb Obs']
  }
  if (racine.enfants.size === 0) return null

  const versNoeud = (id: string, b: Brut, profondeur: number): TaxoNode => {
    const _level: TaxoLevel = NIVEAUX[profondeur]
    if (profondeur === NIVEAUX.length - 1) return { id, _level, value: b.nbObs, nbEspeces: b.especes.size }
    return {
      id,
      _level,
      nbEspeces: b.especes.size,
      children: Array.from(b.enfants, ([nom, e]) => versNoeud(nom, e, profondeur + 1)),
    }
  }
  return {
    id: RACINE_TREEMAP_TAXO,
    _level: 'root',
    nbEspeces: racine.especes.size,
    children: Array.from(racine.enfants, ([nom, e]) => versNoeud(nom, e, 0)),
  }
}

function sommeFeuilles(node: TaxoNode): number {
  if (!node.children) return node.value ?? 0
  return node.children.reduce((s, c) => s + sommeFeuilles(c), 0)
}

/**
 * Coupe l'arbre à `profondeur` niveaux sous `node` : les nœuds du dernier niveau deviennent des
 * feuilles portant la somme de leur sous-arbre, marquées `regroupe` (leurs rangs plus fins existent
 * mais ne sont pas dessinés) ; `nbEspeces` est conservé tel quel.
 */
export function couperTreemap(node: TaxoNode, profondeur: number): TaxoNode {
  if (profondeur === 0 || !node.children) {
    return { ...node, children: undefined, value: node.value ?? sommeFeuilles(node), ...(node.children ? { regroupe: true } : {}) }
  }
  return { ...node, children: node.children.map((c) => couperTreemap(c, profondeur - 1)) }
}

/** Filtres de rang qui font descendre le Treemap, du plus général au plus fin. */
const FILTRES_DRILL = [
  ['regne', 'selectedRegne'],
  ['classe', 'selectedClasse'],
  ['ordre', 'selectedOrdre'],
] as const satisfies readonly (readonly [TaxoLevel, keyof FilterState])[]

export type CleDrillTreemap = (typeof FILTRES_DRILL)[number][1]

/** Valeur d'un filtre si elle désigne UN taxon ; plusieurs valeurs ⇒ aucun nœud unique. */
function valeurUnique(v: unknown): string | null {
  if (typeof v === 'string' && v !== '') return v
  if (Array.isArray(v) && v.length === 1 && typeof v[0] === 'string') return v[0]
  return null
}

/** Chemin (nœuds sous `depart`, `depart` exclu) jusqu'au nœud de rang `niveau` nommé `id`. */
function cheminVers(depart: TaxoNode, niveau: TaxoLevel, id: string): TaxoNode[] | null {
  for (const c of depart.children ?? []) {
    if (c._level === niveau && c.id === id) return [c]
    const sous = cheminVers(c, niveau, id)
    if (sous) return [c, ...sous]
  }
  return null
}

export interface VueTreemapTaxo {
  /** Le nœud que le graphique dessine (racine coupée, ou nœud de drill entier). */
  noeud: TaxoNode
  /** De la racine au nœud affiché (inclus), dans l'arbre complet. */
  chaine: TaxoNode[]
  /** Les filtres de rang qui ont fait descendre la vue, dans l'ordre : le dernier se retire au retour. */
  cibles: { cle: CleDrillTreemap; noeud: TaxoNode }[]
}

/**
 * Le nœud AFFICHÉ, déduit des filtres de rang (D6-4) : on descend, du règne à l'ordre, vers chaque
 * taxon filtré trouvé dans l'arbre. Aucun filtre de rang (ou un filtre à plusieurs valeurs, ou un
 * taxon absent) : la racine coupée à {@link PROFONDEUR_RACINE_TREEMAP} niveaux. Un nœud de drill
 * s'affiche entier, jusqu'aux familles.
 */
export function vueTreemapTaxo(arbre: TaxoNode | null, filters: FilterState): VueTreemapTaxo | null {
  if (!arbre) return null
  const chaine: TaxoNode[] = [arbre]
  const cibles: VueTreemapTaxo['cibles'] = []
  for (const [niveau, cle] of FILTRES_DRILL) {
    const id = valeurUnique(filters[cle])
    if (id === null) continue
    const chemin = cheminVers(chaine[chaine.length - 1], niveau, id)
    if (!chemin) continue
    chaine.push(...chemin)
    cibles.push({ cle, noeud: chemin[chemin.length - 1] })
  }
  const noeud = chaine.length === 1 ? couperTreemap(arbre, PROFONDEUR_RACINE_TREEMAP) : chaine[chaine.length - 1]
  return { noeud, chaine, cibles }
}

/**
 * Props du projecteur (famille `treemap`) : le nœud affiché, rattaché à ses ancêtres par une
 * chaîne à enfant unique, pour que la table porte aussi les rangs au-dessus de lui (C2). La racine
 * n'est jamais une ligne, les ancêtres n'en sont pas non plus (ce ne sont pas des feuilles).
 */
export function proprietesTableTreemapTaxo(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): { data: TaxoNode | null } {
  const arbre = construireTreemapTaxo(commune, speciesData, filters)
  const vue = filters ? vueTreemapTaxo(arbre, filters) : arbre && { noeud: couperTreemap(arbre, PROFONDEUR_RACINE_TREEMAP), chaine: [arbre] }
  if (!vue) return { data: null }
  let data = vue.noeud
  for (let i = vue.chaine.length - 2; i >= 0; i--) data = { ...vue.chaine[i], children: [data] }
  return { data }
}
