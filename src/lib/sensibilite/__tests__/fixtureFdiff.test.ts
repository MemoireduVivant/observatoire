// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Cohérence de la fixture F-diff (story `backlog-sensibilite-2`, AC3 et AC4).
 *
 * Ce test ne prouve pas que les attendus sont justes : ils sont écrits à la main, c'est leur
 * raison d'être. Il prouve qu'ils ne se contredisent pas, que les trois listes de cas (SQL,
 * catalogue, attendus) sont égales, et que personne n'a touché la fixture sans réécrire son
 * empreinte.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { GRAINS, type Grain } from '../correspondance'
import { DOSSIER_FIXTURE, calculerSha256Sums } from '../../../../scripts/sensibilite/empreinteFixture'
import { lireSchemaMin } from '../../../../scripts/sensibilite/schemaMin'

interface ZoneAttendue {
  type_code: string
  area_code: string
  appartenance: 'exacte' | 'diluee'
}

interface ObservationAttendue {
  cas: string
  id_synthese: number
  cd_ref: number
  grain: Grain
  unite: { type_code: string; area_code: string } | null
  comptee: boolean
  motif: string
  zones: ZoneAttendue[]
}

interface Attendus {
  version: number
  date_reference: string
  types_zone_publics: string[]
  observations: ObservationAttendue[]
}

const lire = (f: string) => fs.readFileSync(path.join(DOSSIER_FIXTURE, f), 'utf8')
const attendus: Attendus = JSON.parse(lire('attendus.json'))
const donnees = lire('donnees.sql')
const catalogue = lire('catalogue-des-cas.md')

const casDuSql = [...donnees.matchAll(/^\s*-- (CAS-\d{2})\s*$/gm)].map((m) => m[1])
const casDuCatalogue = [...catalogue.matchAll(/^\| (CAS-\d{2}) \|/gm)].map((m) => m[1])
const casDesAttendus = [...new Set(attendus.observations.map((o) => o.cas))]

/** Lignes `(id_synthese, id_source, code, cd_nom, …)` du bloc VALUES des observations. */
const lignesObservations = [
  ...donnees.matchAll(/^\s*\((\d+),\s*(\d+),\s*(NULL|'[^']*'),\s*(\d+),\s*'((?:POINT|POLYGON)[^']*)'/gm),
].map((m) => ({ id: Number(m[1]), source: Number(m[2]), code: m[3], cdNom: Number(m[4]), wkt: m[5] }))

const UNITE_PAR_GRAIN: Partial<Record<Grain, string>> = {
  commune: 'COM',
  maille5: 'M5',
  maille10: 'M10',
  departement: 'DEP',
}

describe('fixture F-diff : les trois listes de cas sont égales', () => {
  it('le SQL porte des cas numérotés sans trou ni doublon', () => {
    expect(casDuSql.length).toBeGreaterThanOrEqual(20)
    expect(casDuSql).toEqual(casDuSql.map((_, i) => `CAS-${String(i + 1).padStart(2, '0')}`))
  })

  it('catalogue = SQL', () => {
    expect(casDuCatalogue).toEqual(casDuSql)
  })

  it('attendus = SQL', () => {
    expect(casDesAttendus).toEqual(casDuSql)
  })

  it('chaque observation du SQL a ses attendus, et réciproquement', () => {
    expect(lignesObservations.map((l) => l.id)).toEqual(attendus.observations.map((o) => o.id_synthese))
  })
})

describe('fixture F-diff : les attendus ne se contredisent pas', () => {
  it.each(attendus.observations.map((o) => [`${o.cas} (obs ${o.id_synthese})`, o] as const))(
    '%s',
    (_nom, o) => {
      expect(GRAINS).toContain(o.grain)
      expect(o.motif.length).toBeGreaterThan(10)
      expect(o.motif).not.toMatch(/\n/)

      const typeUnite = UNITE_PAR_GRAIN[o.grain]
      if (typeUnite) expect(o.unite?.type_code).toBe(typeUnite)
      else expect(o.unite).toBeNull()

      expect(o.comptee).toBe(o.grain !== 'non_diffuse')

      if (o.grain === 'departement' || o.grain === 'non_diffuse') expect(o.zones).toEqual([])
      for (const z of o.zones) {
        expect(attendus.types_zone_publics).toContain(z.type_code)
        expect(z.appartenance).toBe(o.grain === 'precis' ? 'exacte' : 'diluee')
      }
      const cles = o.zones.map((z) => `${z.type_code}:${z.area_code}`)
      expect(new Set(cles).size).toBe(cles.length)
    },
  )

  it('une observation diluée apparaît au moins dans la maille 10 km qui la contient', () => {
    for (const o of attendus.observations.filter((x) => x.grain === 'maille10')) {
      expect(o.zones).toContainEqual({ type_code: 'M10', area_code: o.unite!.area_code, appartenance: 'diluee' })
    }
  })

  it('le taxon entièrement non diffusé n’a aucune observation comptée', () => {
    const t4 = attendus.observations.filter((o) => o.cd_ref === 9000004)
    expect(t4.length).toBeGreaterThan(0)
    expect(t4.every((o) => !o.comptee)).toBe(true)
  })
})

describe('fixture F-diff : données sûres et canoniques', () => {
  it('taxons dans la plage réservée (9 000 001 et au-delà), jamais une vraie espèce', () => {
    for (const l of lignesObservations) expect(l.cdNom).toBeGreaterThanOrEqual(9000001)
    for (const o of attendus.observations) expect(o.cd_ref).toBeGreaterThanOrEqual(9000001)
    for (const m of donnees.matchAll(/^\s*\((\d{7}), '/gm)) expect(Number(m[1])).toBeGreaterThanOrEqual(9000001)
  })

  // CAS-35 (story backlog-territoires-9) : la distance au bord doit tomber entre la précision (10 m) et
  // 10 × k unités de Lambert 93 (k = 1,000246 au point), une fenêtre de 2,5 mm qu'aucune coordonnée
  // entière n'atteint (il faudrait une précision d'au moins 4 065 m, que le territoire jouet ne loge
  // pas sans monter jusqu'à `non_diffuse`). Seule exception, au millimètre.
  const COORDONNEES_DECIMALES = ['607989.999']

  it('WKT à précision fixe : coordonnées en mètres entiers, sauf l’exception nommée de CAS-35', () => {
    const wkts = [...donnees.matchAll(/'((?:MULTI)?(?:POINT|POLYGON)\s*\([^']*)'/g)].map((m) => m[1])
    expect(wkts.length).toBeGreaterThan(30)
    const decimales: string[] = []
    for (const w of wkts) {
      for (const n of w.match(/-?\d+(?:\.\d+)?/g) ?? []) {
        if (/^-?\d+$/.test(n)) continue
        expect(n).toMatch(/^\d+\.\d{3}$/)
        decimales.push(n)
      }
    }
    expect(decimales).toEqual(COORDONNEES_DECIMALES)
  })

  it('aucun identifiant de nomenclature écrit dans les observations (jointure par code)', () => {
    for (const l of lignesObservations) expect(l.code).toMatch(/^(NULL|'(0|1|1b|2|3|4|5)')$/)
  })

  it('fichiers en fins de ligne LF, sans tabulation', () => {
    for (const f of ['attendus.json', 'catalogue-des-cas.md', 'donnees.sql', 'schema_min.sql']) {
      const c = lire(f)
      expect(c).not.toMatch(/\r/)
      expect(c).not.toMatch(/\t/)
    }
  })
})

describe('fixture F-diff : le contrôle de dérive lit tout le schéma (AC6)', () => {
  const colonnes = lireSchemaMin()

  it('lit chaque colonne GeoNature de schema_min.sql, et aucune du schéma fixture', () => {
    const [partieGeoNature, partieFixture] = lire('schema_min.sql').split('CREATE SCHEMA fixture;')
    const declarees = [...partieGeoNature.matchAll(/^ {2}"?\w+"? [a-z]/gm)].length
    expect(lireSchemaMin(`CREATE SCHEMA fixture;${partieFixture}`)).toEqual([])
    expect(colonnes.length).toBeGreaterThanOrEqual(50)
    expect(colonnes.length).toBe(declarees)
  })

  it('normalise le type sans perdre ce qui le distingue', () => {
    const geom = colonnes.find((c) => c.table === 'l_areas' && c.colonne === 'geom')
    expect(geom?.type).toBe('geometry(multipolygon,2154)')
    expect(colonnes.find((c) => c.colonne === 'precision')?.type).toBe('integer')
    expect(colonnes.find((c) => c.colonne === 'date_min')?.type).toBe('timestamp without time zone')
  })
})

describe('fixture mdv : les listes de cas MDV-nn sont égales (story backlog-sensibilite-8)', () => {
  const sqlMdv = lire('mdv/depuis_fdiff.sql') + lire('mdv/import_tardif.sql')
  const attendusMdv: { cas_repris: string[]; observations: ObservationAttendue[] } = JSON.parse(lire('mdv/attendus_mdv.json'))
  const casSqlMdv = [...sqlMdv.matchAll(/^\s*-- (MDV-\d{2})\s*$/gm)].map((m) => m[1]).sort()
  const casCatalogueMdv = [...catalogue.matchAll(/^\| (MDV-\d{2}) \|/gm)].map((m) => m[1])
  /** Lignes `(id, …)` qui suivent un en-tête `-- MDV-nn`. */
  const idsSqlMdv = [...sqlMdv.matchAll(/-- MDV-\d{2}\s*\n\s*\((\d+),/g)].map((m) => Number(m[1])).sort()

  it('SQL = catalogue = attendus, numérotés sans trou', () => {
    expect(casSqlMdv).toEqual(casSqlMdv.map((_, i) => `MDV-${String(i + 1).padStart(2, '0')}`))
    expect(casCatalogueMdv).toEqual(casSqlMdv)
    expect(attendusMdv.observations.map((o) => o.cas)).toEqual(casSqlMdv)
    expect(attendusMdv.observations.map((o) => o.id_synthese).sort()).toEqual(idsSqlMdv)
  })

  it('les cas repris existent dans F-diff et leurs observations sont celles que projette le SQL', () => {
    const repris = attendus.observations.filter((o) => attendusMdv.cas_repris.includes(o.cas))
    expect(new Set(repris.map((o) => o.cas))).toEqual(new Set(attendusMdv.cas_repris))
    const ids = lire('mdv/depuis_fdiff.sql').match(/WHERE s\.id_synthese IN \(([^)]*)\)/)![1].split(',').map((x) => Number(x.trim()))
    expect(ids).toEqual(repris.map((o) => o.id_synthese))
    // CAS-13 (point sur une frontière) dépend de l'aller-retour 2154, 4326, 2154 : jamais repris.
    expect(attendusMdv.cas_repris).not.toContain('CAS-13')
  })

  it.each(attendusMdv.observations.map((o) => [o.cas, o] as const))('%s : attendu cohérent, identifiant hors F-diff', (_c, o) => {
    expect(GRAINS).toContain(o.grain)
    expect(o.comptee).toBe(o.grain !== 'non_diffuse')
    if (o.grain === 'non_diffuse') expect(o.zones).toEqual([])
    expect(attendus.observations.map((x) => x.id_synthese)).not.toContain(o.id_synthese)
    expect(o.cd_ref).toBeGreaterThanOrEqual(9000001)
  })

  it('fichiers canoniques : LF, sans tabulation, WKT en mètres entiers', () => {
    for (const f of ['mdv/attendus_mdv.json', 'mdv/depuis_fdiff.sql', 'mdv/import_tardif.sql', 'mdv/schema_mdv.sql']) {
      expect(lire(f)).not.toMatch(/\r|\t/)
    }
    for (const m of sqlMdv.matchAll(/'POINT\(([^)]*)\)'/g)) {
      for (const n of m[1].split(/\s+/)) expect(n).toMatch(/^\d+$/)
    }
  })
})

describe('fixture F-diff : empreinte (AC4)', () => {
  it('SHA256SUMS égale l’empreinte recalculée', () => {
    expect(lire('SHA256SUMS')).toBe(calculerSha256Sums())
  })
})
