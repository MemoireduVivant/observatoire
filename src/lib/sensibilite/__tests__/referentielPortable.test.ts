// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Référentiel portable (story `backlog-sensibilite-0`, AC0) : son empreinte est la version citée
 * du référentiel. Elle ne doit dépendre ni de l'ordre des lignes ni de celui des clés, et doit
 * changer au moindre niveau modifié.
 */
import { describe, it, expect } from 'vitest'
import {
  SQL_SOURCE_CRITERES,
  SQL_SOURCE_REGLES,
  SQL_SOURCE_ZONES,
  empreinteReferentiel,
  versionReferentiel,
  type ReferentielPortable,
} from '../../../../scripts/sensibilite/moteur/referentielPortable'

const regle = (id: number, niveau: string, maj: string | null = null) => ({
  id_sensitivity: id,
  cd_nom: 9000001,
  nom_cite: null,
  niveau,
  sensitivity_duration: 10000,
  sensitivity_territory: 'Département',
  id_territory: null,
  date_min: null,
  date_max: null,
  source: 'Référentiel jouet',
  comments: null,
  meta_create_date: '2025-06-20 00:00:00',
  meta_update_date: maj,
})

const ref: ReferentielPortable = {
  regles: [regle(1, '2', '2025-07-03 00:00:00'), regle(2, '1b')],
  zones: [
    { id_sensitivity: 1, type_code: 'DEP', area_code: '80' },
    { id_sensitivity: 2, type_code: 'DEP', area_code: '60' },
  ],
  criteres: [{ id_sensitivity: 1, type: 'METH_OBS', cd_nomenclature: '8' }],
  typesZone: [{ niveau: '2', type_code: 'M10' }],
}

describe('référentiel portable', () => {
  it('empreinte indépendante de l’ordre des lignes et des clés', () => {
    const melange: ReferentielPortable = {
      regles: [...ref.regles].reverse().map((r) => Object.fromEntries(Object.entries(r).reverse()) as typeof r),
      zones: [...ref.zones].reverse(),
      criteres: ref.criteres,
      typesZone: ref.typesZone,
    }
    expect(empreinteReferentiel(melange)).toBe(empreinteReferentiel(ref))
  })

  it('un niveau changé change l’empreinte', () => {
    expect(empreinteReferentiel({ ...ref, regles: [regle(1, '3', '2025-07-03 00:00:00'), regle(2, '1b')] })).not.toBe(
      empreinteReferentiel(ref),
    )
  })

  it('une zone changée change l’empreinte', () => {
    expect(
      empreinteReferentiel({ ...ref, zones: [ref.zones[0], { id_sensitivity: 2, type_code: 'DEP', area_code: '02' }] }),
    ).not.toBe(empreinteReferentiel(ref))
  })

  it('la version cite le nombre de règles, la dernière mise à jour et les sources', () => {
    const v = versionReferentiel(ref)
    expect(v).toContain('2 règles actives')
    expect(v).toContain('mise à jour 2025-07-03')
    expect(v).toContain('Référentiel jouet')
    expect(v).toContain(empreinteReferentiel(ref).slice(0, 12))
  })

  it('les lectures de la source passent par les clés portables, jamais par un identifiant nu', () => {
    expect(SQL_SOURCE_REGLES).toContain("b.mnemonique = 'SENSIBILITE'")
    expect(SQL_SOURCE_REGLES).toContain('n.cd_nomenclature AS niveau')
    expect(SQL_SOURCE_ZONES).toMatch(/t\.type_code, a\.area_code/)
    expect(SQL_SOURCE_CRITERES).toContain('b.id_type = c.id_type_nomenclature')
    for (const sql of [SQL_SOURCE_REGLES, SQL_SOURCE_ZONES, SQL_SOURCE_CRITERES]) {
      expect(sql).toMatch(/r\.active IS TRUE/)
    }
  })
})
