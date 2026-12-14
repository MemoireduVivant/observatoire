// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { buildTreeSource } from '../treeSourceAdapter'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

/** Fabrique une ligne catalogue minimale (champs non testés à null). */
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

describe('buildTreeSource', () => {
  const catalogue: EspeceCatalogue[] = [
    makeEspece({
      cd_ref: 9001, regne: 'Fungi', phylum: 'Basidiomycota', classe: 'Agaricomycetes',
      ordre: 'Agaricales', famille: 'Amanitaceae',
      cd_ref_regne: 5000, cd_ref_phylum: 5001, cd_ref_classe: 5002,
      cd_ref_ordre: 5003, cd_ref_famille: 5004,
    }),
    makeEspece({
      cd_ref: 9002, regne: 'Fungi', phylum: 'Basidiomycota', classe: 'Agaricomycetes',
      ordre: 'Agaricales', famille: 'Tricholomataceae',
      cd_ref_regne: 5000, cd_ref_phylum: 5001, cd_ref_classe: 5002,
      cd_ref_ordre: 5003, cd_ref_famille: null, // cd_ref famille absent
    }),
  ]

  it('observedCdRefs = catalogue complet (clés String(cd_ref))', () => {
    const { observedCdRefs } = buildTreeSource(catalogue)
    expect(observedCdRefs.size).toBe(2)
    expect(observedCdRefs.has('9001')).toBe(true)
    expect(observedCdRefs.has('9002')).toBe(true)
  })

  it('speciesData porte la taxonomie par cd_ref (clé string) + cdRefSp REPORTÉ TEL QUEL', () => {
    const { speciesData } = buildTreeSource(catalogue)
    // [backlog-comptage-especes-rangs-supra] L'adaptateur ne REPLIE PLUS : il TRANSPORTE
    // les trois états. Une fixture sans `cd_ref_sp` reste `undefined` ici, et c'est
    // `buildTaxoTree` qui applique le repli gracieux sur `cd_ref`. Replier dès
    // l'adaptateur écrasait `null` (« pas une espèce ») en une espèce comptable — c'est
    // par là que « Chiroptera » devenait feuille de l'arbre des espèces.
    expect(speciesData.get('9001')).toEqual({
      regne: 'Fungi', phylum: 'Basidiomycota', classe: 'Agaricomycetes',
      ordre: 'Agaricales', famille: 'Amanitaceae', cdRefSp: undefined,
    })
  })

  it('cd_ref_sp explicite (SSES→espèce) propagé dans speciesData.cdRefSp', () => {
    // cd_ref 9101 = sous-espèce, cd_ref_sp 9100 = son espèce parente (ADR-20-04).
    const { speciesData } = buildTreeSource([
      makeEspece({ cd_ref: 9101, cd_ref_sp: 9100, regne: 'Animalia', famille: 'Falconidae' }),
    ])
    expect(speciesData.get('9101')?.cdRefSp).toBe(9100)
  })

  it('cd_ref_sp NULL (taxon au genre/famille) propagé TEL QUEL — jamais replié en espèce', () => {
    // Le cas qui casse tout s'il est aplati : un taxon supra doit rester reconnaissable
    // comme non-espèce jusqu'à `buildTaxoTree`, qui l'écarte de l'arbre (AC6/AC7).
    const { speciesData, observedCdRefs } = buildTreeSource([
      makeEspece({ cd_ref: 60295, cd_ref_sp: null, regne: 'Animalia', famille: null }),
    ])
    expect(speciesData.get('60295')?.cdRefSp).toBeNull()
    // …et il reste dans `observedCdRefs` : appartenance ≠ comptage (contrat inchangé).
    expect(observedCdRefs.has('60295')).toBe(true)
  })

  // Story 23-1 — clé re-keyée `${rang}:${nom}` (monnaie du socle), plus `${level}:${nom}`.
  it('cdRefByNode indexe `${rang}:${nom}` → cd_ref (premier rencontré)', () => {
    const { cdRefByNode } = buildTreeSource(catalogue)
    expect(cdRefByNode.get('regne:Fungi')).toBe(5000)
    expect(cdRefByNode.get('phylum:Basidiomycota')).toBe(5001)
    expect(cdRefByNode.get('famille:Amanitaceae')).toBe(5004)
  })

  it('cd_ref absent → pas d\'entrée dans cdRefByNode (card sans bouton fiche, 10-8)', () => {
    const { cdRefByNode } = buildTreeSource(catalogue)
    expect(cdRefByNode.has('famille:Tricholomataceae')).toBe(false)
  })

  it('nom de rang vide / null → aucune entrée cdRefByNode (retombe sur bucket Inconnu)', () => {
    const { cdRefByNode } = buildTreeSource([
      makeEspece({ cd_ref: 1, regne: null, cd_ref_regne: 7000, famille: '', cd_ref_famille: 7001 }),
    ])
    expect(cdRefByNode.has('regne:')).toBe(false)
    expect(cdRefByNode.size).toBe(0)
  })

  it('catalogue vide → structures vides', () => {
    const { speciesData, observedCdRefs, cdRefByNode } = buildTreeSource([])
    expect(speciesData.size).toBe(0)
    expect(observedCdRefs.size).toBe(0)
    expect(cdRefByNode.size).toBe(0)
  })
})
