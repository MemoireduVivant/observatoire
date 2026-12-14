// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story prep-postEpic10-3 (T2 — focus-map) — cœur **pur** du modèle d'interaction
 * « focus-map » de l'arbre du vivant `/especes`. À la sélection d'un nœud (clic ou
 * filtre du panneau droit), on ne remplace plus la vue (drill-down) : on **illumine**
 * la lignée concernée (ancêtres jusqu'à Vivant + le nœud + toute sa descendance) et
 * on **grise** le reste, qui reste présent.
 *
 * Tout est isolé ici (sans React/DOM) pour être déterministe et testé (AC1 « fonction
 * pure et testée »), et réutilisable tel quel par une future page `/arbre` plein écran (ex-Epic 11, dissous 2026-06-05).
 *
 * Modèle de clé : `${level}:${name}` — `level` désambiguïse le bucket « Inconnu »
 * présent à plusieurs rangs (regne/phylum/…). Même convention que `cdRefByNode`
 * (`buildTaxoTree`) et que la source du focus (filtre taxo actif).
 */

/** Sous-ensemble de `TaxonDatum` nécessaire au calcul du focus (covariant). */
export interface FocusTreeNode {
  name: string
  level?: number
  children?: readonly FocusTreeNode[]
}

/** Clé canonique d'un nœud de l'arbre — `${level}:${name}`.
 *
 * ⚠️ Réservée à la **localisation** du nœud focus (sélection utilisateur = un taxon
 * unique, ex. `4:Isopoda`) : `findFocusPath`, `deriveFocusKey`. **Jamais** à
 * l'appartenance ensembliste : `${level}:${name}` collisionne pour le bucket « Inconnu »
 * (et tout homonyme) présent au même rang sous des lignées différentes — la famille
 * « Inconnu » sous Isopoda partagerait `5:Inconnu` avec celle sous Decapoda. Pour
 * l'appartenance (focus-map, coloriage), utiliser `nodeUid` (chemin complet, path-unique).
 */
export function focusNodeKey(level: number | undefined, name: string): string {
  return `${level ?? ''}:${name}`
}

/**
 * Identité **path-unique** d'un nœud = chemin de noms (racine → nœud) joint par `.`.
 * Réplique EXACTEMENT le `uid` calculé par `@nivo/tree` (identity="name" :
 * `[...ancestorIds, name].join('.')`) → désambiguïse les homonymes (« Inconnu » présent
 * sous plusieurs lignées). C'est l'identité utilisée par le `focusSet` et le coloriage,
 * matchée côté rendu via `node.uid` / `link.target.uid` de Nivo.
 */
export function nodeUid(pathNames: readonly string[]): string {
  return pathNames.join('.')
}

/**
 * Chemin du **root (inclus) jusqu'au nœud** dont la clé vaut `focusKey`, ou `null`
 * si introuvable. Le root (Vivant) est en tête → la lignée colorée inclut bien Vivant.
 */
export function findFocusPath(root: FocusTreeNode | null, focusKey: string | null): FocusTreeNode[] | null {
  if (!root || !focusKey) return null
  if (focusNodeKey(root.level, root.name) === focusKey) return [root]
  if (root.children) {
    for (const child of root.children) {
      const sub = findFocusPath(child, focusKey)
      if (sub) return [root, ...sub]
    }
  }
  return null
}

/**
 * `focusSet = {ancêtres(focus) ∪ focus ∪ descendants(focus)}` exprimé en **uids
 * path-uniques** (`nodeUid`, chemin de noms joint par `.` — réplique le `uid` Nivo).
 * Set **vide** si `focusKey` est `null` ou introuvable — le consommateur interprète
 * « vide ⇒ aucun focus ⇒ tout coloré ». Pur (AC1).
 *
 * L'identité path-unique (et non `${level}:${name}`) est INDISPENSABLE : sinon la
 * famille « Inconnu » descendante du focus colorerait toutes les autres « Inconnu »
 * (mêmes `level:name`) sous des lignées sœurs hors focus.
 */
export function computeFocusSet(root: FocusTreeNode | null, focusKey: string | null): Set<string> {
  const set = new Set<string>()
  const path = findFocusPath(root, focusKey)
  if (!path) return set
  // Ancêtres (Vivant → … ) + le nœud focus : chaque préfixe du chemin = un uid.
  const names = path.map((n) => n.name)
  for (let i = 0; i < names.length; i++) set.add(nodeUid(names.slice(0, i + 1)))
  // Descendance du nœud focus (récursive, jusqu'aux feuilles) — uid = chemin étendu.
  const focus = path[path.length - 1]
  const addDescendants = (node: FocusTreeNode, prefix: readonly string[]) => {
    node.children?.forEach((child) => {
      const childPath = [...prefix, child.name]
      set.add(nodeUid(childPath))
      addDescendants(child, childPath)
    })
  }
  addDescendants(focus, names)
  return set
}

/** Profondeur absolue (root = 0) du nœud focus, ou `null` si introuvable. */
export function focusNodeDepth(root: FocusTreeNode | null, focusKey: string | null): number | null {
  const path = findFocusPath(root, focusKey)
  return path ? path.length - 1 : null
}

/**
 * Source unique du focus (D-source) : dérive la `focusKey` du **filtre taxo actif**.
 * On prend le rang **le plus profond** renseigné (Famille > Ordre > Classe > Phylum >
 * Règne) ; une valeur multi-sélection prend son premier élément. `null` si aucun
 * filtre taxo actif (état de base = tout coloré). Pur (testé).
 */
export interface TaxoFilterState {
  selectedRegne?: string | string[] | null
  selectedPhylum?: string | string[] | null
  selectedClasse?: string | string[] | null
  selectedOrdre?: string | string[] | null
  selectedFamille?: string | string[] | null
}

const FILTER_LEVELS: ReadonlyArray<readonly [number, keyof TaxoFilterState]> = [
  [5, 'selectedFamille'],
  [4, 'selectedOrdre'],
  [3, 'selectedClasse'],
  [2, 'selectedPhylum'],
  [1, 'selectedRegne'],
]

export function deriveFocusKey(filters: TaxoFilterState | null | undefined): string | null {
  if (!filters) return null
  for (const [level, key] of FILTER_LEVELS) {
    const raw = filters[key]
    const name = Array.isArray(raw) ? raw[0] : raw
    if (name) return focusNodeKey(level, name)
  }
  return null
}

/** Boîte englobante d'un nuage de points (coords contenu). `null` si vide. */
export interface FocusBox {
  x: number
  y: number
  w: number
  h: number
}

export function computeBoxFromPoints(points: ReadonlyArray<{ x: number; y: number }>): FocusBox | null {
  if (points.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  }
  return { x: minX, y: minY, w: Math.max(0, maxX - minX), h: Math.max(0, maxY - minY) }
}
