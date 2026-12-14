// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le comparateur du harnais (`scripts/sensibilite/comparaisonCouche.ts`) sait échouer : sans
 * cela, un mode complet vert ne prouverait rien. On lui donne la couche « parfaite » tirée des
 * attendus, puis une mutation par critère.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import {
  comparerCouche,
  type Attendus,
  type LigneCalcul,
  type LigneZone,
} from '../../../../scripts/sensibilite/comparaisonCouche'
import { ORIGINES } from '../coucheDiffusion'

const attendus: Attendus = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../../../scripts/sensibilite/fixture/attendus.json'), 'utf8'),
)

function couchePrise(): { calcul: LigneCalcul[]; publiees: number[]; zones: LigneZone[] } {
  return {
    calcul: attendus.observations.map((o) => ({
      id_synthese: o.id_synthese,
      cd_ref: o.cd_ref,
      sensi_grain: o.grain,
      sensi_origine: o.origine,
      escalade: o.escalade,
      unite_type_code: o.unite?.type_code ?? null,
      unite_area_code: o.unite?.area_code ?? null,
    })),
    publiees: attendus.observations.filter((o) => o.comptee).map((o) => o.id_synthese),
    zones: attendus.observations.flatMap((o) =>
      o.zones.map((z) => ({ id_synthese: o.id_synthese, zone_type_code: z.type_code, zone_area_code: z.area_code, appartenance: z.appartenance })),
    ),
  }
}

const comparer = (c: ReturnType<typeof couchePrise>) => comparerCouche(attendus, c.calcul, c.publiees, c.zones)

describe('comparateur de la couche aux attendus F-diff', () => {
  it('chaque attendu porte une origine connue et un booléen d’escalade', () => {
    for (const o of attendus.observations) {
      expect(ORIGINES).toContain(o.origine)
      expect(typeof o.escalade).toBe('boolean')
    }
  })

  it('aucun écart sur la couche tirée des attendus', () => {
    expect(comparer(couchePrise())).toEqual([])
  })

  it('ignore les zones d’un type non public (département, maille 5 km)', () => {
    const c = couchePrise()
    c.zones.push({ id_synthese: 5, zone_type_code: 'DEP', zone_area_code: 'J1', appartenance: 'diluee' })
    expect(comparer(c)).toEqual([])
  })

  it.each([
    ['grain', (c: ReturnType<typeof couchePrise>) => { c.calcul[3].sensi_grain = 'precis' }],
    ['origine', (c: ReturnType<typeof couchePrise>) => { c.calcul[27].sensi_origine = 'non_sensible' }],
    ['escalade', (c: ReturnType<typeof couchePrise>) => { c.calcul[12].escalade = false }],
    ['unité', (c: ReturnType<typeof couchePrise>) => { c.calcul[1].unite_area_code = 'J0001' }],
    ['cd_ref', (c: ReturnType<typeof couchePrise>) => { c.calcul[17].cd_ref = 9000013 }],
    ['diffusée (comptée)', (c: ReturnType<typeof couchePrise>) => { c.publiees.push(6) }],
    ['zones', (c: ReturnType<typeof couchePrise>) => {
      c.zones.push({ id_synthese: 2, zone_type_code: 'COM', zone_area_code: 'J0001', appartenance: 'diluee' })
    }],
    ['zones', (c: ReturnType<typeof couchePrise>) => {
      c.zones.find((z) => z.id_synthese === 1)!.appartenance = 'diluee'
    }],
    ['absente de obs_sensibilite', (c: ReturnType<typeof couchePrise>) => { c.calcul.pop() }],
    ['observation sans attendu', (c: ReturnType<typeof couchePrise>) => {
      c.calcul.push({ ...c.calcul[0], id_synthese: 900 })
    }],
  ])('rougit sur une mutation : %s', (quoi, muter) => {
    const c = couchePrise()
    muter(c)
    const ecarts = comparer(c)
    expect(ecarts.length).toBeGreaterThan(0)
    expect(ecarts.map((e) => e.quoi)).toContain(quoi)
  })
})
