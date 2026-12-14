// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Verrou unitaire reveal-depth de `pruneFocusAware` (Story backlog-realign-tree-e2e,
 * T1 / AC3 / D6).
 *
 * D6 : la profondeur révélée sous le nœud focalisé (`focusDepth + FOCUS_REVEAL_DEPTH`)
 * se vérifie ICI, sur la fonction PURE, et JAMAIS en E2E. Asserter « N+2 niveaux
 * visibles » côté Playwright re-coupterait la spec à la constante `FOCUS_REVEAL_DEPTH`
 * → un changement de constante ré-orphelinerait les specs (le mécanisme exact qu'on
 * referme). L'E2E n'asserte donc que le QUALITATIF (« la cible DEVIENT adressable »),
 * le QUANTITATIF (« exactement focusDepth + depth ») vit dans ce test.
 *
 * On reconstitue `focusSet` / `lineageSet` EXACTEMENT comme le composant (focusKey du
 * filtre → `computeFocusSet` + `findFocusPath`), puis on mesure la profondeur maximale
 * révélée par l'élagage pour un `lodDepth` paramétré.
 */
import { describe, it, expect, vi } from 'vitest'

// `TreeTaxonomique` importe `NoDataAnimation` : on le neutralise, on ne teste qu'une
// fonction pure.
vi.mock('@/components/NoDataAnimation', () => ({ default: () => null }))

import { pruneFocusAware, FOCUS_REVEAL_DEPTH, type TaxonDatum } from '../TreeTaxonomique'
import { computeFocusSet, findFocusPath, focusNodeKey, nodeUid } from '@/lib/treeFocus'
import { BASE_RENDER_DEPTH, MAX_RENDER_DEPTH } from '@/lib/treeLodDepth'

/** Chaîne linéaire `n0`(level 0) → `n1`(1) → … → `n{depthMax}` (level = profondeur). */
function makeChain(depthMax: number): TaxonDatum {
  let node: TaxonDatum = { name: `n${depthMax}`, level: depthMax, value: 1 }
  for (let d = depthMax - 1; d >= 0; d--) {
    node = { name: `n${d}`, level: d, children: [node] }
  }
  return node
}

/** Profondeur absolue maximale d'un arbre élagué (root = 0). */
function maxDepth(node: TaxonDatum, depth = 0): number {
  if (!node.children || node.children.length === 0) return depth
  return Math.max(...node.children.map((c) => maxDepth(c, depth + 1)))
}

/**
 * `focusSet` (ancêtres∪focus∪descendants) + `lineageSet` (racine→focus) pour un focus à
 * la profondeur `focusDepth` — copie fidèle de la dérivation du composant TreeTaxonomique.
 */
function buildFocusSets(root: TaxonDatum, focusDepth: number) {
  const focusKey = focusNodeKey(focusDepth, `n${focusDepth}`)
  const focusSet = computeFocusSet(root, focusKey)
  const path = findFocusPath(root, focusKey) ?? []
  const names = path.map((n) => n.name)
  const lineageSet = new Set<string>()
  for (let i = 0; i < names.length; i++) lineageSet.add(nodeUid(names.slice(0, i + 1)))
  return { focusSet, lineageSet }
}

describe('pruneFocusAware — reveal-depth (backlog-realign-tree-e2e T1, AC3/D6)', () => {
  it('FOCUS_REVEAL_DEPTH est verrouillé à 2 (lock ICI, jamais en E2E)', () => {
    expect(FOCUS_REVEAL_DEPTH).toBe(2)
  })

  // Focus à profondeur 4 (niveau « Ordre ») — strictement > BASE_RENDER_DEPTH, sinon le
  // base-keep (cd <= 3) masquerait la frontière de révélation qu'on mesure.
  const focusDepth = 4
  for (const depth of [1, 2, 3, 4]) {
    it(`révèle la descendance du focus jusqu'à focusDepth+${depth} (lodDepth = focusDepth+${depth})`, () => {
      const chain = makeChain(focusDepth + depth + 3) // marge → frontière bien interne
      const { focusSet, lineageSet } = buildFocusSets(chain, focusDepth)
      const lodDepth = focusDepth + depth
      const pruned = pruneFocusAware(chain, focusSet, lineageSet, BASE_RENDER_DEPTH, lodDepth)
      expect(maxDepth(pruned)).toBe(focusDepth + depth)
    })
  }

  it('lodDepth = focusDepth + FOCUS_REVEAL_DEPTH ⇒ descendance EXACTEMENT à focusDepth+2', () => {
    const chain = makeChain(focusDepth + 5)
    const { focusSet, lineageSet } = buildFocusSets(chain, focusDepth)
    const lodDepth = focusDepth + FOCUS_REVEAL_DEPTH
    const pruned = pruneFocusAware(chain, focusSet, lineageSet, BASE_RENDER_DEPTH, lodDepth)
    expect(maxDepth(pruned)).toBe(focusDepth + FOCUS_REVEAL_DEPTH)
  })

  it('SANS focus (focusSet/lineageSet vides) ⇒ élagage à BASE_RENDER_DEPTH (la cause exacte de l\'orphelinage 10-10)', () => {
    // Le scénario qui a ré-orphéliné les specs : tant qu'aucun focus n'est posé, l'arbre
    // ne se révèle QUE jusqu'à la classe (depth-window de base). Verrou de ce comportement.
    const chain = makeChain(8) // bien plus profond que la base
    const pruned = pruneFocusAware(chain, new Set(), new Set(), BASE_RENDER_DEPTH, BASE_RENDER_DEPTH)
    expect(maxDepth(pruned)).toBe(BASE_RENDER_DEPTH)
  })

  it('nœud feuille (sans enfants) ⇒ profondeur 0, pas de crash sur Math.max([])', () => {
    const leaf: TaxonDatum = { name: 'n0', level: 0, value: 1 }
    const pruned = pruneFocusAware(leaf, new Set(), new Set(), BASE_RENDER_DEPTH, BASE_RENDER_DEPTH)
    expect(maxDepth(pruned)).toBe(0)
  })

  it('le plafond MAX_RENDER_DEPTH borne la révélation (garde-fou explosion famille)', () => {
    // Réplique le plafond du composant : `lodDepth` borné par MAX_RENDER_DEPTH.
    const shallowFocus = 2 // Phylum
    const chain = makeChain(8)
    const { focusSet, lineageSet } = buildFocusSets(chain, shallowFocus)
    const lodDepth = Math.min(MAX_RENDER_DEPTH, shallowFocus + 10)
    const pruned = pruneFocusAware(chain, focusSet, lineageSet, BASE_RENDER_DEPTH, lodDepth)
    expect(maxDepth(pruned)).toBeLessThanOrEqual(MAX_RENDER_DEPTH)
  })
})
