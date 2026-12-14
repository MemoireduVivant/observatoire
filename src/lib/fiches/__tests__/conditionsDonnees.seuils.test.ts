// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-31` (AC1 d) : la phrase admin suit la constante de seuil. On change les
 * constantes par `vi.mock` et on relit les phrases : aucun chiffre n'y est recopié.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/ficheThresholds', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ficheThresholds')>()),
  STATUS_MASS_GATE_MIN_SPECIES: 7,
  HIERARCHY_GATE_MIN_DIRECT_CHILDREN: 9,
  HIERARCHY_GATE_MIN_POPULATED_LEVELS: 3,
  GROUP_CARDINALITY_GATE_MIN_GROUPS: 4,
  FAMILLE_CARDINALITY_GATE_MIN_FAMILIES: 6,
  ESPECE_CARDINALITY_GATE_MIN_ESPECES: 8,
}))

const { CONDITIONS_DONNEES } = await import('../conditionsDonnees')

describe('les phrases lisent les constantes de seuil', () => {
  it('masse de statuts', () => {
    expect(CONDITIONS_DONNEES.waffleStatuts.libelle).toContain('moins de 7 espèces')
  })
  it('hiérarchie', () => {
    expect(CONDITIONS_DONNEES.sunburstTaxo.libelle).toContain('moins de 9 sous-groupes')
    expect(CONDITIONS_DONNEES.sunburstTaxo.libelle).toContain('moins de 3 niveaux')
  })
  it('groupes, chord compris', () => {
    expect(CONDITIONS_DONNEES.heatmapGroupe.libelle).toContain('moins de 4 groupes')
    expect(CONDITIONS_DONNEES.chordStatuts.libelle).toContain('moins de 4 groupes')
  })
  it('familles et espèces', () => {
    expect(CONDITIONS_DONNEES.scatterRichesse.libelle).toContain('moins de 6 familles')
    expect(CONDITIONS_DONNEES.topEspeces.libelle).toContain('moins de 8 espèces')
  })
})
