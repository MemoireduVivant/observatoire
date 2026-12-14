// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Pré-vol des sources (story `backlog-sensibilite-8`, AC3 et AC4) : le noyau pur, sans base. La
 * sonde elle-même se joue sur `sensi_fixture` dans les deux modes du harnais (`npm run test:diffusion`).
 */
import { describe, it, expect } from 'vitest'
import { confronterInventaire, rapportSources, RELEVE_STATIQUE_MDV, type InventaireMdv } from '../../../../scripts/sensibilite/rapportSources'

describe('rapportSources', () => {
  it('une base où tout est déclaré : aucun avertissement', () => {
    const r = rapportSources(
      [
        { id_source: 2, observations: 10, avec_sinp: 10, traitement: 'ne_pas_diffuser' },
        { id_source: 1, observations: 5, avec_sinp: 5, traitement: 'niveau_calcule' },
      ],
      0,
    )
    expect(r.avertissements).toEqual([])
    expect(r.sources.map((s) => s.id_source)).toEqual([1, 2])
  })

  it('liste chaque cas à signaler, sans rien bloquer', () => {
    const r = rapportSources(
      [
        { id_source: 4, observations: 1200, avec_sinp: 0, traitement: null },
        { id_source: null, observations: 3, avec_sinp: 0, traitement: null },
        { id_source: 5, observations: 7, avec_sinp: 2, traitement: 'niveau_calcule' },
        { id_source: 6, observations: 9, avec_sinp: 0, traitement: 'publique_deja_diffusable' },
      ],
      2,
    )
    expect(r.non_declarees).toEqual([{ id_source: 4, observations: 1200 }])
    expect(r.non_inscrites).toBe(3)
    expect(r.niveau_calcule_sans_sinp).toEqual([{ id_source: 5, observations: 5 }])
    expect(r.grain_declare_orphelins).toBe(2)
    expect(r.avertissements).toHaveLength(4)
    expect(r.avertissements[0]).toMatch(/Source n° 4 : aucune déclaration, 1\s200 observation/)
    expect(r.avertissements.join('\n')).toMatch(/rejouer l'adaptateur/)
  })

  it('une source non inscrite n’est jamais comptée comme une source non déclarée numérotée', () => {
    const r = rapportSources([{ id_source: null, observations: 1, avec_sinp: 0, traitement: null }], 0)
    expect(r.non_declarees).toEqual([])
    expect(r.non_inscrites).toBe(1)
  })
})

describe('confronterInventaire', () => {
  const conforme: InventaireMdv = {
    relations: {
      'mdv.observation': true,
      'mdv.ref_geo': true,
      'mdv.cor_obs_areas': true,
      'gn_synthese.synthese': false,
      'ref_nomenclatures.t_nomenclatures': false,
    },
    ref_geo: { ...RELEVE_STATIQUE_MDV.ref_geo },
    rattachements: { COM: 10, EPCI: 10, M10: 10 },
    sources: { GBIF: 10 },
    observations: 10,
    is_sensitive_vrai: 0,
    gbif_id_vide: 0,
    srid: { 'mdv.observation.geom': 4326, 'mdv.ref_geo.geom': 4326 },
  }

  it('une base conforme au relevé statique concorde partout et dit ce qui manque à la couche', () => {
    const b = confronterInventaire(conforme)
    expect(b.confrontations.filter((c) => !c.concorde)).toEqual([])
    expect(b.manques.join('\n')).toMatch(/Pas de maille 5 km/)
    expect(b.manques.join('\n')).toMatch(/ZNIEFF1, ENS, PNR, RNN|ENS, PNR, RNN, ZNIEFF1/)
    expect(b.manques.join('\n')).toMatch(/ref_nomenclatures/)
  })

  it('un écart au relevé est signalé', () => {
    const b = confronterInventaire({ ...conforme, is_sensitive_vrai: 3, srid: { ...conforme.srid, 'mdv.ref_geo.geom': 2154 } })
    expect(b.confrontations.filter((c) => !c.concorde).map((c) => c.quoi)).toEqual([
      'observations is_sensitive = true',
      'SRID mdv.ref_geo.geom',
    ])
  })
})
