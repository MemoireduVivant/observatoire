// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — helper pur `nodeDatumToSelection` (story prep-postepic10-12).
 * Mappe un nœud d'arbre (mode espèce) vers l'identité du panneau Description,
 * `null` pour les nœuds non-taxon (racine / Inconnu / agrégat « +X autres »).
 */
import { describe, it, expect, vi } from 'vitest'

// Importer TreeTaxonomique tire @nivo/tree + NoDataAnimation. On les neutralise
// comme le test frère TreeTaxonomique.test.tsx — seul
// le helper pur `nodeDatumToSelection` est sous test ici.
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)
vi.mock('@/components/NoDataAnimation', () => ({ default: () => null }))
vi.mock('@nivo/tree', () => ({
  ResponsiveTree: () => null,
  Tree: () => null,
  useNodeMouseEventHandlers: () => ({}),
}))

import { nodeDatumToSelection, type TaxonDatum } from '../TreeTaxonomique'

describe('nodeDatumToSelection', () => {
  it('mappe un nœud supra vers { rang, lbNom, cdRef }', () => {
    const data: TaxonDatum = { name: 'Aves', level: 3, cdRef: 185961 }
    expect(nodeDatumToSelection(data)).toEqual({ rang: 'classe', lbNom: 'Aves', cdRef: 185961 })
  })

  it('porte cdRef=null quand absent', () => {
    const data: TaxonDatum = { name: 'Paridae', level: 5 }
    expect(nodeDatumToSelection(data)).toEqual({ rang: 'famille', lbNom: 'Paridae', cdRef: null })
  })

  it('renvoie null pour la racine (level 0, pas de rang supra)', () => {
    expect(nodeDatumToSelection({ name: 'Vivant', level: 0 })).toBeNull()
  })

  // ⚠️ Fixture mise à jour par `backlog-arbre-inconnu-libelle-honnete` (AC0/D3) : c'est le
  // DRAPEAU qui identifie le bucket, plus son nom. Le cas jumeau ci-dessous prouve que la
  // distinction mord — sans lui, le test resterait vert sur une comparaison de chaîne.
  it('renvoie null pour le bucket de rang non renseigné (drapeau émis)', () => {
    expect(nodeDatumToSelection({ name: 'Inconnu', level: 1, isUnknown: true })).toBeNull()
  })

  it('⭐ renvoie une sélection pour un taxon RÉELLEMENT nommé « Inconnu » mais non marqué', () => {
    // Le jeton d'identité et un homonyme de la base ne doivent pas partager de destin.
    expect(nodeDatumToSelection({ name: 'Inconnu', level: 1 })).toEqual({
      rang: 'regne',
      lbNom: 'Inconnu',
      cdRef: null,
    })
  })

  it('renvoie null pour un agrégat « +X autres » (isRest)', () => {
    expect(nodeDatumToSelection({ name: '… +12 autres', level: 5, isRest: true })).toBeNull()
  })

  it('renvoie null quand level est absent', () => {
    expect(nodeDatumToSelection({ name: 'X' })).toBeNull()
  })
})
