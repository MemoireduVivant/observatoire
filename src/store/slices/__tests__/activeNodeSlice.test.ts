// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — slice `activeNode` (Story prep-postepic10-9).
 *
 * Vérifie la SOURCE DE VÉRITÉ UNIQUE du nœud actif `/especes` : un seul écrivain
 * (`setActiveNode`) pose une identité espèce OU taxon, et `null` la réinitialise.
 * L'union est discriminée par `rang` (`'espece'` ↔ rang supra).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { act } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { useAppStore } from '@/store/useAppStore'

const especeBase: EspeceCatalogue = {
  cd_ref: 60585, nom_valide: 'Vulpes vulpes', nom_vern: 'Renard roux',
  group1_inpn: null, group2_inpn: 'Mammifères', regne: 'Animalia', phylum: 'Chordata',
  classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 1234, nb_communes: 42,
}

beforeEach(() => {
  act(() => useAppStore.getState().setActiveNode(null))
})

describe('activeNodeSlice', () => {
  it('démarre à null', () => {
    expect(useAppStore.getState().activeNode).toBeNull()
  })

  it('pose un nœud actif ESPÈCE (rang espece + cd_ref espèce + payload catalogue)', () => {
    act(() =>
      useAppStore.getState().setActiveNode({
        rang: 'espece', cdRef: especeBase.cd_ref, nom: 'Vulpes vulpes', espece: especeBase,
      })
    )
    const node = useAppStore.getState().activeNode
    expect(node?.rang).toBe('espece')
    expect(node?.cdRef).toBe(60585)
    // Le payload espèce complet est porté (KPI/header de la card).
    expect(node?.rang === 'espece' && node.espece.nb_obs).toBe(1234)
  })

  it('pose un nœud actif TAXON (rang supra + KPI dérivés)', () => {
    act(() =>
      useAppStore.getState().setActiveNode({
        rang: 'famille', cdRef: 186214, nom: 'Canidae', nbObs: 6200, nbEspeces: 2,
      })
    )
    const node = useAppStore.getState().activeNode
    expect(node?.rang).toBe('famille')
    expect(node?.cdRef).toBe(186214)
    expect(node?.rang === 'famille' && node.nbEspeces).toBe(2)
  })

  it('un nouvel appel REMPLACE (mémoire unique, aucune accumulation)', () => {
    act(() => useAppStore.getState().setActiveNode({ rang: 'famille', cdRef: 1, nom: 'A', nbObs: 1, nbEspeces: 1 }))
    act(() => useAppStore.getState().setActiveNode({ rang: 'espece', cdRef: 2, nom: 'B', espece: especeBase }))
    expect(useAppStore.getState().activeNode?.rang).toBe('espece')
    expect(useAppStore.getState().activeNode?.cdRef).toBe(2)
  })

  it('setActiveNode(null) réinitialise', () => {
    act(() => useAppStore.getState().setActiveNode({ rang: 'espece', cdRef: 2, nom: 'B', espece: especeBase }))
    act(() => useAppStore.getState().setActiveNode(null))
    expect(useAppStore.getState().activeNode).toBeNull()
  })
})
