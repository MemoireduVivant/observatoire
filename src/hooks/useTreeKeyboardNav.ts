// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Epic 23 (story 23-2, AC3/AC4) — navigation clavier WAI-ARIA **Tree** + roving tabindex
 * pour la représentation TABLE de l'arbre du vivant. Le roving tabindex (un seul focusable
 * dans l'arbre à la fois) est le **coût réel, incompressible**, payé UNE fois ici : les
 * représentations SVG suivantes (23-6→23-9) s'adosseront à ce backbone en `aria-hidden`
 * plutôt que de le re-payer (§P8).
 *
 * **Pur de store** (INV-A) : aucune lecture/écriture `useAppStore`. Le hook reçoit la liste
 * plate des lignes visibles (`flattenTaxoTree`) + des callbacks (`onExpand`/`onCollapse`/
 * `onActivate`) et pilote uniquement l'index actif + le focus DOM. Le **cœur de décision**
 * est la fonction PURE `treeNavStep` (exportée, unit-testée sans DOM).
 */

/** Sous-ensemble d'une ligne suffisant à décider la navigation (pur, testable). */
export interface NavRow {
  /**
   * Profondeur RENDUE (1 = racine visible, +1 par cran) — jamais le rang taxonomique.
   *
   * ⛔ **Ce champ s'appelait `level` avant la story `backlog-rangs-taxo-compaction-trou-mobile`,
   * et c'était juste tant que la chaîne de rangs avait toujours cinq maillons.** Depuis la
   * compaction, deux FRÈRES peuvent porter des rangs différents (sous `Chordata`, la classe
   * `Aves` et l'ordre `Squamata` remonté sont au même cran). `findParentIndex` cherchait le
   * premier `level` inférieur : sur `Squamata`, il trouvait `Aves` — un SIBLING, pas le
   * parent — parce que 3 < 4. Même faute exacte que celle déjà trouvée et corrigée dans le
   * rendu imbriqué de `TaxoTreeTable` (`FlatRow.depth`), mais dans la navigation clavier, où
   * elle passait inaperçue : `useTreeKeyboardNav.test.ts` ne fixture que des lignées
   * complètes, où profondeur et rang coïncident partout.
   */
  depth: number
  hasChildren: boolean
  isExpanded: boolean
}

/** Décision de navigation (pure). `undefined` sur un index d'action = pas d'action. */
export interface NavAction {
  /** Nouvel index actif (roving) — inchangé si le mouvement est un no-op. */
  activeIndex: number
  /** Index à déplier (→ sur un nœud fermé). */
  expand?: number
  /** Index à replier (← sur un nœud ouvert). */
  collapse?: number
  /** Index à activer = cross-filter (Enter/Espace). */
  activate?: number
  /**
   * Index à « sélectionner ET explorer » (Maj+Entrée) : équivalent clavier du double clic de
   * l'Empilement et du Rayonnement (story `backlog-especes-vue-derivee-du-filtre-1`, M8).
   */
  zoom?: number
  /** Faut-il `preventDefault` (empêche le scroll natif des flèches). */
  preventDefault: boolean
}

/** Index du PARENT de `index` = première ligne précédente de `depth` inférieure. `-1` si aucun. */
export function findParentIndex(rows: readonly NavRow[], index: number): number {
  const depth = rows[index]?.depth
  if (depth === undefined) return -1
  for (let i = index - 1; i >= 0; i--) {
    if (rows[i].depth < depth) return i
  }
  return -1
}

/** Modificateurs lus par `treeNavStep` (seul Maj compte, et seulement avec Entrée). */
export interface NavModifiers {
  shiftKey?: boolean
}

/**
 * Cœur PUR de la navigation clavier Tree (AC4). Renvoie `null` si la touche n'est pas gérée
 * (l'appelant ne `preventDefault` pas). Implémente : ↑/↓ (ligne visible préc./suiv.), →
 * (déplie ou descend au 1ᵉʳ enfant), ← (replie ou remonte au parent), Home/End, Enter/Espace
 * (active = cross-filter), Maj+Entrée (zoom = sélectionner ET explorer).
 *
 * ⚠️ **Maj+Entrée seulement, pas Maj+Espace** : Entrée est l'action principale d'un `treeitem`,
 * Espace sa sélection. Le geste d'exploration se greffe sur l'action, Espace reste le toggle.
 */
export function treeNavStep(
  rows: readonly NavRow[],
  activeIndex: number,
  key: string,
  { shiftKey = false }: NavModifiers = {}
): NavAction | null {
  const len = rows.length
  if (len === 0) return null
  const i = Math.max(0, Math.min(activeIndex, len - 1))
  const row = rows[i]

  switch (key) {
    case 'ArrowDown':
      return { activeIndex: Math.min(i + 1, len - 1), preventDefault: true }
    case 'ArrowUp':
      return { activeIndex: Math.max(i - 1, 0), preventDefault: true }
    case 'ArrowRight':
      if (row.hasChildren && !row.isExpanded) return { activeIndex: i, expand: i, preventDefault: true }
      if (row.hasChildren && row.isExpanded) return { activeIndex: Math.min(i + 1, len - 1), preventDefault: true }
      return { activeIndex: i, preventDefault: true } // feuille : no-op
    case 'ArrowLeft':
      if (row.hasChildren && row.isExpanded) return { activeIndex: i, collapse: i, preventDefault: true }
      {
        const parent = findParentIndex(rows, i)
        return { activeIndex: parent >= 0 ? parent : i, preventDefault: true }
      }
    case 'Home':
      return { activeIndex: 0, preventDefault: true }
    case 'End':
      return { activeIndex: len - 1, preventDefault: true }
    case 'Enter':
      if (shiftKey) return { activeIndex: i, zoom: i, preventDefault: true }
      return { activeIndex: i, activate: i, preventDefault: true }
    case ' ':
    case 'Spacebar':
      return { activeIndex: i, activate: i, preventDefault: true }
    default:
      return null
  }
}

/** Ligne consommée par le hook — `NavRow` + une clé stable pour les callbacks d'expansion. */
export interface KeyboardNavRow extends NavRow {
  nodeKey: string
}

export interface UseTreeKeyboardNavOptions<R extends KeyboardNavRow> {
  onExpand: (nodeKey: string) => void
  onCollapse: (nodeKey: string) => void
  onActivate: (row: R) => void
  /**
   * Maj+Entrée (story `backlog-especes-vue-derivee-du-filtre-1`, M8). Absent ⇒ repli sur
   * `onActivate` : un consommateur qui ne connaît pas ce geste garde le comportement d'avant,
   * où Maj+Entrée activait comme Entrée.
   */
  onZoom?: (row: R) => void
  /** Story 23-2 AC11 — gate le scroll fluide du recadrage de la ligne active (défaut false). */
  prefersReducedMotion?: boolean
}

export interface UseTreeKeyboardNavResult {
  /** Index de la ligne portant `tabindex=0` (roving). */
  activeIndex: number
  /** `tabindex` de la ligne `index` : 0 si active, -1 sinon (un seul focusable, AC3). */
  tabIndexFor: (index: number) => 0 | -1
  /** Ref-callback à poser sur chaque ligne (focus programmatique du roving). */
  registerRow: (index: number) => (el: HTMLElement | null) => void
  /** Handler `onKeyDown` du conteneur `role="tree"`. */
  onKeyDown: (e: React.KeyboardEvent) => void
  /** Clic souris : la ligne cliquée devient la ligne active (roving suit le pointeur). */
  setActiveIndex: (index: number) => void
}

export function useTreeKeyboardNav<R extends KeyboardNavRow>(
  rows: readonly R[],
  { onExpand, onCollapse, onActivate, onZoom, prefersReducedMotion = false }: UseTreeKeyboardNavOptions<R>
): UseTreeKeyboardNavResult {
  const [activeIndex, setActiveIndex] = useState(0)
  const rowRefs = useRef<(HTMLElement | null)[]>([])

  // Les lignes rétrécissent (repli) → borne l'index actif dans les limites (évite un
  // roving qui pointe dans le vide, donc un focus perdu).
  useEffect(() => {
    if (activeIndex > rows.length - 1) setActiveIndex(Math.max(0, rows.length - 1))
  }, [rows.length, activeIndex])

  const registerRow = useCallback(
    (index: number) => (el: HTMLElement | null) => {
      rowRefs.current[index] = el
    },
    []
  )

  const focusRow = useCallback(
    (index: number) => {
      const el = rowRefs.current[index]
      if (!el) return
      el.focus({ preventScroll: true })
      // AC11 — recadrage de la ligne active gaté reduced-motion. `try/catch` : jsdom
      // n'implémente pas `scrollIntoView` (throw « Not implemented ») → inerte en test.
      try {
        el.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion ? 'auto' : 'smooth' })
      } catch {
        /* jsdom / environnements sans scrollIntoView — no-op */
      }
    },
    [prefersReducedMotion]
  )

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const step = treeNavStep(rows, activeIndex, e.key, { shiftKey: e.shiftKey })
      if (!step) return
      if (step.preventDefault) e.preventDefault()
      if (step.expand !== undefined) onExpand(rows[step.expand].nodeKey)
      if (step.collapse !== undefined) onCollapse(rows[step.collapse].nodeKey)
      if (step.activate !== undefined) onActivate(rows[step.activate])
      if (step.zoom !== undefined) (onZoom ?? onActivate)(rows[step.zoom])
      if (step.activeIndex !== activeIndex) {
        setActiveIndex(step.activeIndex)
        focusRow(step.activeIndex)
      }
    },
    [rows, activeIndex, onExpand, onCollapse, onActivate, onZoom, focusRow]
  )

  const tabIndexFor = useCallback(
    (index: number): 0 | -1 => (index === activeIndex ? 0 : -1),
    [activeIndex]
  )

  return { activeIndex, tabIndexFor, registerRow, onKeyDown, setActiveIndex }
}
