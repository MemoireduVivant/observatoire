// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Transfos PURES `cube fiche → forme Nivo` des 6 charts « lourds » (story 16-6, A.12 —
 * « la partie chère, à extraire en fonction pure testable »).
 *
 * Aucune dépendance React/store/DB : modules purs, testables hors rendu. Chaque fonction
 * part du **cube fiche** (16-1 journalier / 16-2 statuts / 16-3 structure+saison), JAMAIS
 * des observations ni de `communeData` (forme territoire). Le chemin territoire conserve
 * ses propres fonctions module-scope (`buildSankeyValueMaps`/`buildYearLrCounts`/
 * `buildSunburstTree`/`buildTaxoTreeForCommune`/`computeMap`) — 16-6 ajoute un chemin
 * **parallèle fiche**, pas un remplacement (AC5).
 *
 * ⚠️ Non-additivité (AC4) : le `COUNT(DISTINCT cd_ref)` du bump se calcule en parcourant
 * les `annees[]` du cube par espèce et en dédupliquant dans un `Set` par (année × LR) —
 * JAMAIS en sommant des cellules pré-agrégées.
 */

// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par les présentations partagées avec le territoire (`*Presentation.tsx`).
import type {
  TaxonStatutCubeEspece,
  TaxonStructureEspece,
  TaxonSaisonGroupePoint,
} from '@/types/fiche-taxon'
import type { CalendarDay } from '@/types'
import type { SankeyNode, SankeyLink } from '@/components/dashboards/presentation/SankeyPresentation'
import type { BumpLineSerie } from '@/components/dashboards/presentation/BumpStatutsLRPresentation'
import type { HeatmapRow } from '@/components/dashboards/presentation/HeatmapMoisGroupePresentation'
import type { FicheAnneeRange } from './types'
import { isYearWithinAnneeBound, isAnneeBoundEmpty } from './crossFilterDerive'
import { HIERARCHY_LEAF_BUDGET } from '@/lib/ficheThresholds'
import { especeKey } from '@/lib/especeComptable'

/* Catégories LR plottées par le sankey (axe droit) — `null`/autres → bucket. */
const SANKEY_LR_CODES = ['CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA']
const NON_EVALUE = 'Non évalué'

/* Catégories LR plottées par le bump (pas de bucket « Non évalué » : statuts réels). */
const BUMP_LR_CODES = ['CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA']

const MOIS_LABELS = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]

function sankeyLrCat(lrCode: string | null): string {
  return lrCode && SANKEY_LR_CODES.includes(lrCode) ? lrCode : NON_EVALUE
}

/**
 * [20-2b] Replie un cube statuts `TaxonStatutCubeEspece[]` sur l'ESPÈCE parente (cd_ref_sp) —
 * chemin DÉGRADÉ volume (le grain n'est pas fetché). Un représentant par cd_ref_sp (1ᵉʳ vu →
 * porte le `group2_inpn` + le `lrCode` lus sur son cd_ref réel) ; les `annees[]` sont UNIONNÉES
 * (une espèce est présente une année si N'IMPORTE lequel de ses taxons infra l'est). Ainsi le
 * dénombrement (sankey +1 par espèce, bump `Set` par année×LR) compte l'espèce repliée UNE fois,
 * même si SSES et espèce divergent de statut. `especeKey()` = repli gracieux quand le cube ne
 * porte pas `cd_ref_sp` (chaque cd_ref reste distinct, comportement historique) et exclusion
 * quand elle vaut `null` (pas une espèce — INV-004). Pur, ne mute PAS les entrées.
 */
function foldStatutsCubeBySpecies(
  especes: ReadonlyArray<TaxonStatutCubeEspece>,
): TaxonStatutCubeEspece[] {
  const bySp = new Map<string, TaxonStatutCubeEspece>()
  for (const e of especes) {
    const sp = especeKey(e)
    if (sp === null) continue
    const existing = bySp.get(sp)
    if (existing) {
      existing.annees = existing.annees.concat(e.annees)
    } else {
      bySp.set(sp, { ...e, cd_ref: sp, annees: [...e.annees] })
    }
  }
  return [...bySp.values()]
}

/* ------------------------------------------------------------------ */
/* Sankey — cube statuts (16-2) → { nodes, links }                     */
/* ------------------------------------------------------------------ */

/**
 * Flux `group2_inpn → catégorie LR`, valeur = nb d'espèces distinctes par couple.
 * Une ligne = une espèce (cube grain-fin), donc le comptage par couple est un simple
 * incrément. Seuls les nœuds reliés à au moins un lien sont émis.
 *
 * story 18-61 (AC2/AC3/AC4) — `annee` (BORNE de cadrage) FILTRE désormais le comptage : une
 * espèce n'est comptée dans son couple `(group2_inpn → catégorie LR)` que si elle possède AU
 * MOINS une observation (`annees[].an_obs`) dans la borne (clip d'APPARTENANCE, pas re-grain :
 * la catégorie LR/le groupe ne changent pas, seule la présence de l'espèce dans la fenêtre
 * compte). Même prédicat de borne que le bump (`isYearWithinAnneeBound`, source de vérité
 * UNIQUE partagée avec `clipBumpByYear`). `annee` nul OU bornes toutes deux nulles ⇒ comptage
 * TOUTES années (comportement historique, AC4 non-régression). Quand la borne exclut toutes les
 * espèces, `linkMap` reste vide ⇒ `{ nodes: [], links: [] }` (AUCUN nœud orphelin — Nivo Sankey
 * crash si un `link` référence un `node` absent).
 */
export function cubeStatutsToSankey(
  especes: ReadonlyArray<TaxonStatutCubeEspece>,
  annee?: FicheAnneeRange | null,
): { nodes: SankeyNode[]; links: SankeyLink[] } {
  // [20-2b] repli dénombrement : collapse sur cd_ref_sp AVANT le comptage (une espèce = +1).
  const folded = foldStatutsCubeBySpecies(especes)
  // Borne effective : identité quand vide (AC4) ; sinon prédicat d'appartenance par espèce.
  const within = isAnneeBoundEmpty(annee)
    ? () => true
    : (e: TaxonStatutCubeEspece) => e.annees.some(({ an_obs }) => isYearWithinAnneeBound(an_obs, annee))

  const linkMap = new Map<string, number>()
  folded.forEach((e) => {
    if (!within(e)) return
    const groupe = e.group2_inpn || 'Inconnu'
    const cat = sankeyLrCat(e.lrCode)
    const key = `${groupe}→${cat}`
    linkMap.set(key, (linkMap.get(key) ?? 0) + 1)
  })

  const links: SankeyLink[] = Array.from(linkMap.entries()).map(([key, value]) => {
    const [source, target] = key.split('→')
    return { source, target, value }
  })

  const nodeIds = new Set<string>()
  links.forEach((l) => {
    nodeIds.add(l.source)
    nodeIds.add(l.target)
  })
  const nodes: SankeyNode[] = Array.from(nodeIds).map((id) => ({ id }))

  return { nodes, links }
}

/**
 * Sankey RE-DÉRIVÉ PUR de la matière GRAIN-LIGNE filtrée (story S7, ADR-18Cx-01 D2 — JUMEAU
 * structurel de {@link chordGroupesStatutsFromRows}). `group2_inpn` est porté par le grain ; le
 * statut LR par `cd_ref` est résolu via le lookup `statutsParEspece` (contrat 17-2, `statutsFromRows`
 * PERD `group2_inpn` → null, d'où la lecture directe du grain ici). Flux `group2_inpn → catégorie LR`,
 * valeur = nb d'espèces DISTINCTES (`cd_ref` dédupliqué dans un `Set` par couple) — JAMAIS une somme
 * d'observations (le grain a N lignes par espèce). ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style
 * `chordGroupesStatutsFromRows`/`cubeStatutsToSankey`) : AUCUN `filterRows`/`ficheBaseUniverse` interne
 * ni clip année — c'est le binding qui compose (façon 18-35, deux axes possédés neutralisés).
 *
 * Bucketing LR PROPRE au sankey (`sankeyLrCat` : `DD`/`NA` GARDÉS séparés, divergence ASSUMÉE vs le
 * chord qui plie `DD`/`NA`→`'Non évalué'`). `group2_inpn` nul/vide → bucket `'Inconnu'` (divergence
 * assumée vs le chord qui ÉCARTE le null — parité avec `cubeStatutsToSankey`, le repli). Seuls les
 * nœuds reliés à ≥1 lien sont émis (invariant Nivo : un `link` vers un `node` absent CRASHE le Sankey).
 *
 * Parité de forme garantie : à fixture équivalente (1 ligne = 1 `cd_ref`, dédup distinct),
 * `sankeyGroupesStatutsFromRows(grain) ≡ cubeStatutsToSankey(cube)`. Pur, zéro I/O, zéro React.
 */
export function sankeyGroupesStatutsFromRows(
  rows: ReadonlyArray<{ cd_ref: string; cd_ref_sp?: string | null; group2_inpn: string | null; nb_obs: number }>,
  statutsParEspece: Record<string, { lrCode: string | null }>,
): { nodes: SankeyNode[]; links: SankeyLink[] } {
  // [20-2b] Repli sous-espèce → espèce parente : un représentant (1ᵉʳ cd_ref vu) par cd_ref_sp
  // porte le groupe + le statut LR lu sur son cd_ref RÉEL ; on dénombre les cd_ref_sp. Une espèce
  // n'atterrit ainsi que dans UN croisement group×LR même si SSES et espèce divergent de statut
  // (miroir « un représentant par cd_ref_sp » du sankey territoire 20-2). `especeKey()` : repli
  // gracieux si la colonne est absente, exclusion si elle vaut `null` (pas une espèce — INV-004).
  const spToRep = new Map<string, { cdRef: string; groupe: string }>()
  rows.forEach((r) => {
    const sp = especeKey(r)
    if (sp === null) return // non-espèce : jamais de nœud sankey
    if (!spToRep.has(sp)) spToRep.set(sp, { cdRef: r.cd_ref, groupe: r.group2_inpn || 'Inconnu' })
  })
  const linkSets = new Map<string, Set<string>>()
  spToRep.forEach(({ cdRef, groupe }, sp) => {
    const cat = sankeyLrCat(statutsParEspece[cdRef]?.lrCode ?? null)
    const key = `${groupe}→${cat}`
    let set = linkSets.get(key)
    if (!set) { set = new Set(); linkSets.set(key, set) }
    set.add(sp)
  })

  const links: SankeyLink[] = Array.from(linkSets.entries()).map(([key, set]) => {
    const [source, target] = key.split('→')
    return { source, target, value: set.size }
  })

  const nodeIds = new Set<string>()
  links.forEach((l) => {
    nodeIds.add(l.source)
    nodeIds.add(l.target)
  })
  const nodes: SankeyNode[] = Array.from(nodeIds).map((id) => ({ id }))

  return { nodes, links }
}

/* ------------------------------------------------------------------ */
/* Bump — cube statuts (16-2) → LineSerie[] (COUNT DISTINCT non-additif)*/
/* ------------------------------------------------------------------ */

/**
 * Trajectoire annuelle des catégories LR : pour chaque (année × LR), nb d'espèces
 * DISTINCTES. **Non-additif** : on parcourt `annees[]` par espèce et on déduplique le
 * `cd_ref` dans un `Set` par (année × LR) — une espèce CR présente en 2010 ET 2011
 * compte 1/an (pas 2 sommés). Espèces sans LR réelle (NE/NA-bucket) exclues.
 */
export function cubeStatutsToBumpSeries(
  especes: ReadonlyArray<TaxonStatutCubeEspece>,
): { series: BumpLineSerie[]; yMax: number } {
  // [20-2b] repli dénombrement : collapse sur cd_ref_sp (représentant lrCode + années unionnées)
  // AVANT de dédupliquer le Set par (année × LR) → une espèce compte 1/an, jamais 2 (SSES+espèce).
  const folded = foldStatutsCubeBySpecies(especes)
  const yearLr = new Map<number, Map<string, Set<string>>>()
  folded.forEach((e) => {
    const cat = e.lrCode && BUMP_LR_CODES.includes(e.lrCode) ? e.lrCode : null
    if (!cat) return
    e.annees.forEach(({ an_obs }) => {
      if (!yearLr.has(an_obs)) yearLr.set(an_obs, new Map())
      const m = yearLr.get(an_obs)!
      if (!m.has(cat)) m.set(cat, new Set())
      m.get(cat)!.add(e.cd_ref)
    })
  })

  const years = Array.from(yearLr.keys()).sort((a, b) => a - b)
  const series: BumpLineSerie[] = BUMP_LR_CODES
    .filter((cat) => years.some((y) => (yearLr.get(y)?.get(cat)?.size ?? 0) > 0))
    .map((cat) => ({
      id: cat,
      data: years.map((year) => ({ x: year, y: yearLr.get(year)?.get(cat)?.size || null })),
    }))

  const allValues = series.flatMap((s) => s.data.map((d) => d.y).filter((v): v is number => v !== null))
  const yMax = allValues.length > 0 ? Math.max(...allValues) : 10
  return { series, yMax }
}

/* ------------------------------------------------------------------ */
/* Heatmap — saisonnalité groupe (16-3) → matrice mois × group2_inpn   */
/* ------------------------------------------------------------------ */

/**
 * Matrice `group2_inpn × mois` (12 colonnes), `y = log1p(nb_obs)` (échelle couleur),
 * `rawY` brut (labels/tooltip). Lignes triées par total décroissant.
 */
export function saisonGroupeToHeatmap(
  saison: ReadonlyArray<TaxonSaisonGroupePoint>,
): HeatmapRow[] {
  const gmap = new Map<string, Map<number, number>>()
  saison.forEach((p) => {
    if (p.mois_obs < 1 || p.mois_obs > 12) return
    const key = p.group2_inpn || 'Inconnu'
    if (!gmap.has(key)) gmap.set(key, new Map())
    const m = gmap.get(key)!
    m.set(p.mois_obs, (m.get(p.mois_obs) || 0) + p.nb_obs)
  })

  return Array.from(gmap.entries())
    .sort((a, b) => {
      const sumA = Array.from(a[1].values()).reduce((s, v) => s + v, 0)
      const sumB = Array.from(b[1].values()).reduce((s, v) => s + v, 0)
      return sumB - sumA
    })
    .map(([groupe, moisMap]) => ({
      id: groupe,
      data: MOIS_LABELS.map((label, i) => {
        const rawY = Math.max(0, Math.round(moisMap.get(i + 1) || 0))
        return { x: label, y: Math.log1p(rawY), rawY }
      }),
    }))
}

/* ------------------------------------------------------------------ */
/* Calendar — journalier (16-1) → jours @nivo/calendar                 */
/* ------------------------------------------------------------------ */

/**
 * `{ date_iso, nb_obs }` (espèce 16-1 OU taxon 16-1) → `{ day:'YYYY-MM-DD', value }`.
 * Seul des 6 charts câblable en fiche ESPÈCE (le journalier existe pour les deux).
 */
export function journalierToCalendarDays(
  journalier: ReadonlyArray<{ date_iso: string; nb_obs: number }>,
): CalendarDay[] {
  return journalier.map((j) => ({ day: j.date_iso, value: j.nb_obs }))
}

/* ------------------------------------------------------------------ */
/* Hiérarchie taxonomique — structure (16-3) → arbre nest (PARTAGÉ)    */
/* ------------------------------------------------------------------ */

/** Niveaux d'ascendance nestés (pas de `genre` — colonne absente des VMs, décision D1). */
export const TAXO_NEST_LEVELS = ['regne', 'phylum', 'classe', 'ordre', 'famille'] as const
export type TaxoNestLevel = (typeof TAXO_NEST_LEVELS)[number]
export type TaxoHierarchyLevel = 'root' | TaxoNestLevel | 'espece'

/**
 * Nœud d'arbre taxonomique NEUTRE — un seul builder (`buildTaxoHierarchy`), deux rendus
 * (sunburst / treemap) après projection par l'adaptateur fiche. Profondeur
 * `regne → … → famille → espèce`.
 */
export interface TaxoHierarchyNode {
  name: string
  level: TaxoHierarchyLevel
  /** Renseigné uniquement sur les feuilles `espece` (somme `nb_obs` du cube). */
  value?: number
  /**
   * Renseigné uniquement sur les feuilles `espece` — désambiguïse l'id path-based quand deux
   * `cd_ref` distincts partagent le MÊME `nom_valide` SOUS LA MÊME ascendance (cas réel :
   * observations identifiées au genre, ex. `Vertigo`/Vertiginidae). Sans lui, deux feuilles
   * homonymes de même famille collisionnent → « two children with the same key » React.
   */
  cdRef?: string
  children?: TaxoHierarchyNode[]
  /**
   * Nombre d'espèces SOUS le nœud (story `backlog-vue-tableau-6`, D6-3), compté par
   * `especeComptable` sur l'ensemble de ses espèces, jamais une somme des enfants. Il COMPTE, il
   * ne regroupe pas : le grain de l'arbre reste le `cd_ref` brut. Lu par la Vue tableau seule.
   */
  nbEspeces?: number
  /** Nom vernaculaire d'une feuille `espece` (colonne « Nom français » de la table). */
  nomVern?: string
  /** Feuille issue du repli de rang ou du filet « Autres » : ses rangs plus fins existent, non dessinés. */
  regroupe?: boolean
}

/**
 * Clés d'espèce sous chaque nœud (D6-3). Tenues HORS du nœud : l'arbre reste sérialisable et
 * comparable, et le filet « Autres » peut compter l'UNION des espèces qu'il regroupe.
 */
const ESPECES_SOUS = new WeakMap<TaxoHierarchyNode, ReadonlySet<string>>()

/** Le nouveau nœud compte les mêmes espèces que celui dont il est la copie. */
function heriteEspeces<T extends TaxoHierarchyNode>(copie: T, source: TaxoHierarchyNode): T {
  const cles = ESPECES_SOUS.get(source)
  if (cles) ESPECES_SOUS.set(copie, cles)
  return copie
}

/**
 * Rollup pur des colonnes d'ascendance dénormalisées (garde A.12 levée par 16-3 : c'est
 * un `nest`, PAS une requête). Feuilles = espèces, `value = Σ nb_obs(annees)`. Partagé
 * sunburst + treemap.
 */
export function buildTaxoHierarchy(
  especes: ReadonlyArray<TaxonStructureEspece>,
): TaxoHierarchyNode {
  const root: TaxoHierarchyNode = { name: 'root', level: 'root', children: [] }
  const cles = new Map<TaxoHierarchyNode, Set<string>>([[root, new Set()]])
  const compter = (node: TaxoHierarchyNode, cle: string | null) => {
    if (cle !== null) cles.get(node)!.add(cle)
  }

  especes.forEach((e) => {
    const nbObs = e.annees.reduce((s, a) => s + a.nb_obs, 0)
    // INV-004 : la clé de comptage, jamais un regroupement (le grain reste `cd_ref`).
    const cle = especeKey(e)
    let cursor = root
    compter(root, cle)
    for (const lvl of TAXO_NEST_LEVELS) {
      const name = (e[lvl] as string | null) || 'Inconnu'
      let child = cursor.children!.find((c) => c.level === lvl && c.name === name)
      if (!child) {
        child = { name, level: lvl, children: [] }
        cursor.children!.push(child)
        cles.set(child, new Set())
      }
      compter(child, cle)
      cursor = child
    }
    const espName = e.nom_valide || e.nom_vern || e.cd_ref
    const feuille: TaxoHierarchyNode = { name: espName, level: 'espece', value: nbObs, cdRef: e.cd_ref }
    if (e.nom_vern) feuille.nomVern = e.nom_vern
    cles.set(feuille, new Set(cle !== null ? [cle] : []))
    cursor.children!.push(feuille)
  })

  for (const [node, ensemble] of cles) {
    node.nbEspeces = ensemble.size
    ESPECES_SOUS.set(node, ensemble)
  }
  return root
}

/* ------------------------------------------------------------------ */
/* Repli de rang des formes hiérarchiques (S1 lot gel-navigateur)      */
/* ------------------------------------------------------------------ */

/** Niveaux du plus GROSSIER au plus FIN — l'ordre de cette liste EST celui du repli. */
const TAXO_CAP_LEVELS = [...TAXO_NEST_LEVELS, 'espece'] as const

/**
 * Libellé de l'agrégat de repli (AC5) — il doit être **visible** : la fiche ne doit jamais
 * laisser croire qu'elle montre tout.
 */
export const TAXO_AUTRES_LABEL = 'Autres'

/** Nombre de nœuds à chaque niveau (le `root` n'en est pas un). */
function countNodesByLevel(root: TaxoHierarchyNode): Map<TaxoHierarchyLevel, number> {
  const counts = new Map<TaxoHierarchyLevel, number>()
  const walk = (node: TaxoHierarchyNode): void => {
    if (node.level !== 'root') counts.set(node.level, (counts.get(node.level) ?? 0) + 1)
    node.children?.forEach(walk)
  }
  walk(root)
  return counts
}

/**
 * Somme des `value` d'un sous-arbre, nœud inclus.
 *
 * ⚠️ `buildTaxoHierarchy` ne pose `value` que sur les feuilles `espece`, mais rien ne le
 * GARANTIT à l'entrée (fonction exportée). Le `own +` est donc délibéré : un nœud interne
 * porteur d'une valeur est compté une fois, sans double comptage — vérifié par mesure. En
 * revanche les projections Nivo n'émettent `value` que pour les feuilles : une valeur posée
 * sur un nœud interne survit au repli et se perd au rendu. Ne pas en poser.
 */
function sumSubtreeValue(node: TaxoHierarchyNode): number {
  const own = node.value ?? 0
  if (!node.children || node.children.length === 0) return own
  return own + node.children.reduce((s, c) => s + sumSubtreeValue(c), 0)
}

/** Réécrit `node` en coupant tout ce qui est SOUS `level` — les nœuds de `level` deviennent feuilles. */
function truncateAtLevel(node: TaxoHierarchyNode, level: TaxoHierarchyLevel): TaxoHierarchyNode {
  if (node.level === level) {
    // Feuille repliée : porte la somme de son sous-arbre. **Pas de `cdRef` à reporter** — seules
    // les feuilles `espece` en portent un, et `level` n'est JAMAIS `'espece'` ici (ce cas sort
    // par le chemin identité de `capTaxoHierarchy`, qui retourne l'arbre sans appeler cette
    // fonction). Une garde `if (node.cdRef)` serait du code mort donnant à croire que le repli
    // au grain espèce est un chemin vivant.
    const feuille: TaxoHierarchyNode = { name: node.name, level: node.level, value: sumSubtreeValue(node) }
    if (node.nbEspeces !== undefined) feuille.nbEspeces = node.nbEspeces
    if (node.children && node.children.length > 0) feuille.regroupe = true
    return heriteEspeces(feuille, node)
  }
  if (!node.children || node.children.length === 0) return node
  return heriteEspeces({ ...node, children: node.children.map((c) => truncateAtLevel(c, level)) }, node)
}

/**
 * Filet « Autres » (AC5) — s'applique à tout nœud dont la fratrie d'enfants dépasse encore le
 * budget après troncature : on garde les `budget` enfants de plus forte valeur (dans leur
 * ordre d'origine, pas réordonnés) et on somme le reste dans UN nœud `Autres`.
 *
 * ⚠️ Ne se déclenche **jamais** dans le cas nominal : si un niveau qualifie, le compte TOTAL
 * de ce niveau est ≤ budget, donc a fortiori celui de chaque fratrie. Il ne mord que sur un
 * arbre où **aucun** niveau ne passe (le niveau branchant le plus grossier dépasse à lui
 * seul) — c'est le filet de sécurité de la borne, pas un second algorithme de lisibilité.
 *
 * ⚠️ **Et « jamais » veut dire jamais, y compris en production.** `buildTaxoHierarchy`
 * matérialisant les 5 rangs, les cardinalités sont monotones du grossier au fin : pour que
 * tous les niveaux dépassent, il faudrait plus de `budget` **règnes** distincts. TaxRef en
 * compte ~7. **Aucune fiche réelle ne verra donc un nœud « Autres »** — le test d'AC5
 * doit fabriquer 300 règnes synthétiques pour l'exercer, et la checklist de revue navigateur
 * attend explicitement son absence sur Insecta. Conséquence assumée, écrite ici pour que nul
 * ne la redécouvre : la clause d'AC5 « la fiche ne doit jamais laisser croire qu'elle montre
 * tout » n'est **pas servie par ce filet** sur les données réelles — un gros taxon replié à
 * l'ordre n'affiche aujourd'hui aucun signal que 900 familles ont été agrégées. Le manque est
 * inscrit en `deferred-work.md` (revue adverse du 2026-08-02) ; il appelle une affordance
 * d'UI, pas un second seuil ici.
 *
 * ⚠️ **Trois défauts connus, tous conditionnés à ce que ce filet morde un jour** (budget
 * abaissé par instance, ou déclencheur élargi). À traiter *avant* ce jour-là, pas après :
 *  1. **Cul-de-sac de cross-filtre** — le nœud porte le `level` de ses frères, donc un clic
 *     émettrait `{col:'<rang>', value:'Autres'}`, qui ne matche aucune ligne de VM ⇒ page
 *     vidée sans message, alors que le tooltip annonce « Cliquez pour filtrer ».
 *  2. **Collision d'`id`** — le nœud n'a ni `cdRef` ni marqueur : il est indiscernable d'un
 *     taxon réellement nommé « Autres ». S'il en existait un dans la même fratrie ET qu'il
 *     survivait au filet, les deux partageraient le même `id` path-based ⇒ `two children with
 *     the same key` React. C'est la classe de bug que `cdRef` corrige sur les feuilles espèce.
 *  3. **Le filet rend `budget + 1` enfants**, pas `budget` (les conservés + l'agrégat) — il
 *     dépasse donc de un la borne qu'il sert à tenir. État volontaire et verrouillé par test.
 */
function foldExcessSiblings(node: TaxoHierarchyNode, budget: number): TaxoHierarchyNode {
  const children = node.children
  if (!children || children.length === 0) return node

  const folded = children.map((c) => foldExcessSiblings(c, budget))
  if (folded.length <= budget) return heriteEspeces({ ...node, children: folded }, node)

  // Tri par valeur DESC avec tie-break sur le nom (déterminisme : deux frères de même
  // valeur ne doivent pas dépendre de la stabilité du tri du moteur JS).
  // ⚠️ Comparaison BINAIRE, jamais `localeCompare` : sans argument, celui-ci suit la locale
  // ICU du process — `fr-FR` sur le poste dev, souvent `en-US`/`C` en CI ou dans le conteneur
  // Coolify. Sur des noms accentués ou à casse mixte (`Œdipoda`, `Ægithalos`, `dubia`/`Dubia`)
  // deux ex æquo basculeraient d'un environnement à l'autre, c'est-à-dire exactement le
  // non-déterminisme que ce tie-break existe pour supprimer.
  const ranked = folded
    .map((c, index) => ({ c, index, v: sumSubtreeValue(c) }))
    .sort((a, b) => (b.v - a.v) || (a.c.name < b.c.name ? -1 : a.c.name > b.c.name ? 1 : 0))
  const keptIndexes = new Set(ranked.slice(0, budget).map((r) => r.index))

  const kept = folded.filter((_, i) => keptIndexes.has(i))
  const autresValue = ranked
    .slice(budget)
    .reduce((s, r) => s + r.v, 0)
  const level = folded[0].level
  const autres: TaxoHierarchyNode = { name: TAXO_AUTRES_LABEL, level, value: autresValue, regroupe: true }
  // D6-3 : l'UNION des espèces regroupées (une espèce peut, sur des données incohérentes,
  // pendre sous deux frères) ; inconnue si l'arbre ne vient pas de `buildTaxoHierarchy`.
  const regroupes = ranked.slice(budget).map((r) => ESPECES_SOUS.get(r.c))
  if (regroupes.every((e) => e !== undefined)) {
    const union = new Set<string>()
    for (const e of regroupes) for (const k of e!) union.add(k)
    autres.nbEspeces = union.size
    ESPECES_SOUS.set(autres, union)
  }
  return heriteEspeces({
    ...node,
    children: [...kept, autres],
  }, node)
}

/**
 * **Repli de rang** de l'arbre taxonomique (story S1 — AC1, AC5). Fonction PURE :
 * `TaxoHierarchyNode → TaxoHierarchyNode`, sans React, sans store, sans I/O, sans horloge.
 *
 * On replie au niveau le **plus fin** dont le nombre de nœuds reste ≤ `budget`
 * ({@link HIERARCHY_LEAF_BUDGET}). Les nœuds de ce niveau deviennent des feuilles portant la
 * somme de leur sous-arbre ; le **tronc au-dessus est conservé tel quel**
 * (`root > Animalia > Arthropoda > Insecta`).
 *
 * ⚠️ **Aucune connaissance du rang de la fiche** (AC1) : le CHOIX DU NIVEAU ne lit que la
 * FORME de l'arbre (des cardinalités par rang), jamais le rang de la fiche, jamais un seuil
 * d'entrée. C'est ce qui fait qu'une seule branche de code sert Insecta (repli à l'ordre) et
 * une famille de 12 espèces (aucun repli) — il n'existe pas de `if (grosTaxon)`.
 * Nuance à ne pas gommer : le filet « Autres », lui, lit bien les **valeurs** (il garde les
 * frères de plus forte masse). Il ne décide pas du niveau, seulement de qui survit à
 * l'intérieur d'un niveau déjà retenu.
 *
 * Propriétés garanties (verrouillées par `heavyChartTransforms.test.ts`) :
 * - **Identité sous budget** — un arbre dont les espèces tiennent dans le budget ressort
 *   **référentiellement identique** (`cap(x) === x`) : le chemin « rien à faire » ne recopie
 *   ni ne réordonne (AC3, non-régression des petites fiches).
 * - **Idempotence** — `cap(cap(x))` est identique à `cap(x)` (l'arbre replié n'a plus aucun
 *   nœud sous le niveau retenu, donc le niveau le plus fin qualifie et l'identité s'applique).
 * - **Conservation de la masse** — la somme des `value` de l'arbre est inchangée par le
 *   repli comme par le filet « Autres ».
 *
 * ⚠️ **DÉGÉNÉRESCENCE CONNUE, non corrigée — le seul défaut ATTEIGNABLE en production**
 * (revue adverse 2026-08-02, mesuré). Quand le **premier niveau branchant** sous le tronc
 * dépasse à lui seul le budget, le niveau retenu est celui juste au-dessus — qui ne compte
 * qu'**un** nœud. Cas réel : fiche de rang `ordre` à plus de 150 familles (profil Coleoptera
 * / Diptera sur une grosse instance) ⇒ le treemap rend **un rectangle unique plein cadre**,
 * le sunburst quatre anneaux pleins.
 *
 * Le gate de dégénérescence (`passesHierarchyGate`, `ficheVisibility.ts`) **ne peut pas
 * l'attraper** : il est évalué sur l'arbre AVANT repli, où la forme est riche (200 familles
 * branchantes, 2 niveaux peuplés) — et cette évaluation-avant est elle-même délibérée, sans
 * quoi tout gros taxon replié paraîtrait plat et disparaîtrait. Les deux décisions sont
 * justes séparément et laissent ce trou entre elles.
 *
 * ⛔ **Ne pas « réparer » ça d'un patch d'algorithme sans arbitrage.** Les pistes (plancher de
 * feuilles au choix du niveau, descente d'un cran + filet « Autres », ré-évaluation du gate
 * après repli) changent toutes le **rang affiché** d'une fiche réelle : c'est une décision
 * produit, qui passe par la revue navigateur (AC7/T9) et le PO. Suivi en `deferred-work.md`
 * (revue adverse du 2026-08-02).
 *
 * ⚠️ **Pas de drill-down interne au chart** (D3) : l'exploration plus fine se fait en
 * NAVIGUANT vers la fiche du taxon enfant (`/taxon/ordre/[cd_ref]`), où le même algorithme
 * recalcule le plafond sur un sous-arbre plus petit et atteint naturellement la famille puis
 * l'espèce. Un nœud d'ordre devenu feuille conserve son `level` ⇒ le cross-filtre existant
 * (`applyFilterEvent`) fonctionne sans une ligne de câblage neuve (AC4).
 */
export function capTaxoHierarchy(
  root: TaxoHierarchyNode,
  budget: number = HIERARCHY_LEAF_BUDGET,
): TaxoHierarchyNode {
  // Budget non exploitable ⇒ statu quo (jamais une exception sur un chemin de rendu).
  if (!Number.isFinite(budget) || budget < 1) return root

  const counts = countNodesByLevel(root)
  // Arbre sans aucun nœud (root vide) ⇒ rien à replier, et surtout pas de repli « par
  // défaut » sur un niveau inexistant.
  if (counts.size === 0) return root

  // Le niveau le PLUS FIN qui tient dans le budget (scan du fin vers le grossier).
  //
  // ⚠️ La condition `count > 0` n'est PAS cosmétique. Sans elle, un niveau ABSENT compterait
  // 0 et qualifierait donc toujours ; comme le scan s'arrête au PREMIER qualifiant en partant
  // du plus fin, un arbre auquel il manque le niveau `espece` retiendrait `espece`, tomberait
  // sur le chemin identité ci-dessous et ne replierait RIEN — un plafond devenu no-op, sans
  // exception ni log, c'est-à-dire le gel que cette fonction existe pour empêcher.
  // Ce cas est aujourd'hui INATTEIGNABLE par la chaîne réelle : `buildTaxoHierarchy`
  // matérialise les 5 rangs pour chaque espèce (`(e[lvl] as string|null) || 'Inconnu'`), donc
  // les cardinalités sont monotones croissantes du grossier vers le fin et aucun niveau
  // intermédiaire ne peut manquer. Mais cette fonction est **exportée** et cette dépendance
  // vit dans un AUTRE fichier : la garde tient le contrat pour l'appelant qui l'ignorera.
  // Verrou de la dépendance elle-même : `heavyChartTransforms.test.ts`, test « les 5 rangs
  // sont matérialisés même sur colonnes nulles ».
  let target: TaxoHierarchyLevel | null = null
  for (let i = TAXO_CAP_LEVELS.length - 1; i >= 0; i--) {
    const level = TAXO_CAP_LEVELS[i]
    const count = counts.get(level) ?? 0
    if (count > 0 && count <= budget) {
      target = level
      break
    }
  }

  // Aucun niveau ne tient (même le plus grossier branche au-delà du budget) : on replie au
  // niveau branchant le plus grossier et c'est le filet « Autres » qui ramène sous la borne.
  if (target === null) {
    target = TAXO_CAP_LEVELS.find((l) => (counts.get(l) ?? 0) > 1) ?? TAXO_CAP_LEVELS[0]
  }

  // Rien à couper SOUS le niveau retenu ⇒ identité RÉFÉRENTIELLE (AC3) : l'appelant reçoit
  // l'objet MÊME, pas une copie structurellement égale. C'est aussi ce qui rend `cap`
  // idempotent — un arbre déjà replié n'a plus rien sous son niveau le plus fin.
  //
  // ⚠️ Le test porte sur « existe-t-il un nœud PLUS FIN que `target` ? », jamais sur
  // « `target` est-il le dernier de `TAXO_CAP_LEVELS` ? ». Les deux coïncident sur un arbre
  // complet et DIVERGENT partout ailleurs — c'est la formulation par le dernier niveau qui
  // rendait le plafond no-op sur un arbre sans feuilles `espece`, et qui rendait par la même
  // occasion le test d'idempotence vert-par-construction (il repassait par ce court-circuit
  // quelle que soit la justesse de la troncature). Revue adverse 2026-08-02.
  const plusFinsQueTarget = TAXO_CAP_LEVELS.slice(TAXO_CAP_LEVELS.indexOf(target) + 1)
  if (!plusFinsQueTarget.some((l) => (counts.get(l) ?? 0) > 0)) return root

  return foldExcessSiblings(truncateAtLevel(root, target), budget)
}
