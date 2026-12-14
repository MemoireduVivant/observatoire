// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { buildTreeSource } from '@/components/especes/treeSourceAdapter'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { NodeCoord, SupraCoord } from '../types'

/**
 * Story 23-1 (AC7) — test-charnière HOMONYMES du contrat `NodeCoord` / de la re-clé
 * `cdRefByNode` en `"${rang}:${lbNom}"`. Prouve que deux taxons de même `lbNom` sous
 * des `rang` distincts ne collisionnent PAS — là où une clé nom-seul les fusionnerait,
 * et où `{kind:'species', cdRef}` distingue les espèces homonymes par cd_ref (pas par nom).
 */
function makeEspece(overrides: Partial<EspeceCatalogue>): EspeceCatalogue {
  return {
    cd_ref: 1,
    nom_valide: null,
    nom_vern: null,
    group1_inpn: null,
    group2_inpn: null,
    regne: null,
    phylum: null,
    classe: null,
    ordre: null,
    famille: null,
    cd_ref_regne: null,
    cd_ref_phylum: null,
    cd_ref_classe: null,
    cd_ref_ordre: null,
    cd_ref_famille: null,
    nb_obs: 0,
    nb_communes: 0,
    ...overrides,
  }
}

describe('NodeCoord / cdRefByNode re-keyé "${rang}:${lbNom}" — charnière homonymes', () => {
  it('même lbNom sous deux rangs distincts → deux clés distinctes (pas d’écrasement)', () => {
    // "Chromista" apparaît comme règne (cd_ref 100) ET comme classe (cd_ref 200) — fixture.
    // Une clé nom-seul fusionnerait les deux ; "${rang}:${lbNom}" les sépare.
    const catalogue: EspeceCatalogue[] = [
      makeEspece({ cd_ref: 1, regne: 'Chromista', cd_ref_regne: 100 }),
      makeEspece({ cd_ref: 2, classe: 'Chromista', cd_ref_classe: 200 }),
    ]
    const { cdRefByNode } = buildTreeSource(catalogue)
    expect(cdRefByNode.get('regne:Chromista')).toBe(100)
    expect(cdRefByNode.get('classe:Chromista')).toBe(200)
    expect(cdRefByNode.size).toBe(2)
  })

  it('même lbNom présent aux 5 rangs supra → 5 clés distinctes (le rang discrimine)', () => {
    // Un nom "X" partagé par les 5 rangs : clé nom-seul ⇒ 1 entrée écrasée ;
    // re-clé "${rang}:${lbNom}" ⇒ 5 entrées, une par rang.
    const { cdRefByNode } = buildTreeSource([
      makeEspece({
        cd_ref: 1,
        regne: 'X', cd_ref_regne: 1,
        phylum: 'X', cd_ref_phylum: 2,
        classe: 'X', cd_ref_classe: 3,
        ordre: 'X', cd_ref_ordre: 4,
        famille: 'X', cd_ref_famille: 5,
      }),
    ])
    expect(cdRefByNode.size).toBe(5)
    expect(cdRefByNode.get('regne:X')).toBe(1)
    expect(cdRefByNode.get('phylum:X')).toBe(2)
    expect(cdRefByNode.get('classe:X')).toBe(3)
    expect(cdRefByNode.get('ordre:X')).toBe(4)
    expect(cdRefByNode.get('famille:X')).toBe(5)
  })

  it('espèce homonyme distinguée par cdRef (kind:species), supra par rang+lbNom', () => {
    // Feuilles espèces : keyées par cd_ref (navigation), jamais par nom → deux espèces de
    // même nom vernaculaire restent des coordonnées distinctes.
    const a: NodeCoord = { kind: 'species', cdRef: 4001 }
    const b: NodeCoord = { kind: 'species', cdRef: 4002 }
    expect(a).not.toEqual(b)
    // Deux supra de même lbNom mais rang différent = clés de contrat distinctes.
    const s1: SupraCoord = { kind: 'supra', rang: 'regne', lbNom: 'Chromista' }
    const s2: SupraCoord = { kind: 'supra', rang: 'classe', lbNom: 'Chromista' }
    expect(`${s1.rang}:${s1.lbNom}`).not.toBe(`${s2.rang}:${s2.lbNom}`)
  })
})
