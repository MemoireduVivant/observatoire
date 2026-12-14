// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-contours-3-route-tuiles` : le module des tuiles de contours (D3-2 à D3-8).
 *
 * Validation de z/x/y, version (bascule servie + oid de la VM), SQL de la tuile et de la table.
 * AC3 en unitaire : la tuile applique les fragments partagés de l'accueil (présence, emprise, zones
 * vides), avec leurs paramètres, dans ses trois régimes. Les routes GeoJSON qui servaient de
 * référence sont retirées (story `backlog-contours-7-retrait`, D7-6) : l'assertion porte sur les
 * fragments eux-mêmes, construits sur la colonne de la tuile.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  const query = vi.fn()
  return { ...reel, default: { query }, query }
})

import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { sqlMailleVideToucheUneCommuneRefGeo, sqlZonePorteDesDonnees } from '@/lib/contoursZones'
import { sqlFiltreEmprise, sqlFiltreEmpriseAvecVides, type FiltreAccueil } from '@/lib/seuilEmprise'
import { resolveSeuilEmprise } from '@/lib/seuilEmpriseCore'
import { TERRITOIRE_CONFIG, type TerritoireConfig } from '@/lib/territoireConfig'
import {
  FORME_VERSION_TUILES,
  REVISION_TUILES,
  SQL_DERNIERE_BASCULE_SERVIE,
  SQL_ETAT_CONTOURS,
  VERSION_TUILES_TTL_MS,
  composerVersion,
  signalerSansContours,
  sqlTableContours,
  empriseDeLigne,
  sqlTuileContours,
  validerTuile,
  versionDeRequete,
  versionTuiles,
  viderCacheVersionTuiles,
} from '@/lib/tuilesContours'

const mockQuery = vi.mocked(pool.query)
const COM = TERRITOIRE_CONFIG.com!
const PNR = TERRITOIRE_CONFIG.pnr!
const MAILLES = TERRITOIRE_CONFIG.mailles!
const GENERIQUE: TerritoireConfig = {
  vm: vm('observatoire_zonage'),
  codeCol: 'code_zone',
  nomCol: 'nom_zone',
  typeCol: 'type_zone',
  typeVal: 'scot',
  areaTypeCode: 'SCOT',
  maxZonesForSearch: 200,
  listIconName: 'LandPlot',
  generique: true,
}

const FILTRE: FiltreAccueil = {
  reglage: resolveSeuilEmprise({ seuil_pct: 30, toujours: [{ type: 'com', code: '80021', nom: 'A' }], jamais: [] }),
  enRetard: false,
}

beforeEach(() => {
  mockQuery.mockReset()
  viderCacheVersionTuiles()
})

describe('D3-8 : validation de z, x, y', () => {
  it('accepte une tuile dans la grille', () => {
    expect(validerTuile('8', '129', '88')).toEqual({ z: 8, x: 129, y: 88 })
    expect(validerTuile('0', '0', '0')).toEqual({ z: 0, x: 0, y: 0 })
    expect(validerTuile('12', '4095', '4095')).toEqual({ z: 12, x: 4095, y: 4095 })
  })

  it.each([
    ['-1', '0', '0'],
    ['5', '-1', '0'],
    ['5', '1.5', '0'],
    ['5', '0x1', '0'],
    ['5', '1e3', '0'],
    ['', '0', '0'],
    ['5', '32', '0'], // x = 2^z
    ['5', '0', '32'],
    ['0', '1', '0'],
    ['123', '0', '0'],
    ['31', '0', '0'], // au-delà de ce que ST_TileEnvelope accepte
    ['5', '12345678', '0'],
    ['5', ' 1', '0'],
  ])('refuse z=%j x=%j y=%j', (z, x, y) => {
    expect(validerTuile(z, x, y)).toBeNull()
  })
})

describe('D3-5 : la version', () => {
  /** Un journal simulé : la requête de la bascule servie rend la ligne que son WHERE retient. */
  function base({ oid = 81234 as number | null, journal = [] as Array<{ id: string; fin: string | null; verdict: string }> | null } = {}) {
    mockQuery.mockImplementation((async (sql: string) => {
      if (sql === SQL_ETAT_CONTOURS) return { rows: [{ oid, journal: journal !== null }] }
      if (sql === SQL_DERNIERE_BASCULE_SERVIE) {
        if (journal === null) throw Object.assign(new Error('absente'), { code: '42P01' })
        const servie = [...journal].reverse().find((l) => l.fin !== null && (l.verdict === 'ok' || l.verdict === 'inconclusive'))
        return { rows: servie ? [{ id: servie.id }] : [] }
      }
      throw new Error(`requête inattendue : ${sql}`)
    }) as never)
  }

  it('le WHERE de la bascule servie est celui que simule le test (ok ou inconclusive, fin posée)', () => {
    expect(SQL_DERNIERE_BASCULE_SERVIE).toContain("WHERE fin IS NOT NULL AND verdict IN ('ok', 'inconclusive')")
    expect(SQL_DERNIERE_BASCULE_SERVIE).toMatch(/ORDER BY id DESC\s+LIMIT 1/)
    expect(SQL_DERNIERE_BASCULE_SERVIE).toContain(vm('journal_bascule_vms'))
  })

  it('journal ok : la version porte la bascule et l’oid', async () => {
    base({ journal: [{ id: '40', fin: 't', verdict: 'ok' }] })
    expect(await versionTuiles()).toBe(composerVersion(81234, '40'))
    expect(await versionTuiles()).toMatch(FORME_VERSION_TUILES)
  })

  it('la version porte la révision du format servi, qui périme les copies gardées un an (incident du 2026-11-26)', () => {
    // La table et les tuiles sont « immutable » un an sous leur URL : une copie illisible (gzip
    // recompressé, incident du 2026-11-26) resterait servie par le navigateur tant que `v` ne change
    // pas. La révision change toutes les URL ; l'ancienne forme à deux segments ne passe plus.
    expect(composerVersion(81234, '40')).toBe(`14-1qoi-${REVISION_TUILES}`)
    expect(REVISION_TUILES).toBe('r2')
    expect(FORME_VERSION_TUILES.test(composerVersion(81234, null))).toBe(true)
    expect(FORME_VERSION_TUILES.test('14-1qoi')).toBe(false)
  })

  it('une bascule inconclusive change la version', async () => {
    base({ journal: [{ id: '40', fin: 't', verdict: 'ok' }] })
    const avant = await versionTuiles()
    base({ journal: [{ id: '40', fin: 't', verdict: 'ok' }, { id: '41', fin: 't', verdict: 'inconclusive' }] })
    const apres = await versionTuiles({ frais: true })
    expect(apres).not.toBe(avant)
    expect(apres).toBe(composerVersion(81234, '41'))
  })

  it('une bascule refusée, ou en cours, ne la change pas', async () => {
    base({ journal: [{ id: '40', fin: 't', verdict: 'ok' }] })
    const avant = await versionTuiles()
    base({ journal: [{ id: '40', fin: 't', verdict: 'ok' }, { id: '41', fin: 't', verdict: 'refusee' }, { id: '42', fin: null, verdict: 'ok' }] })
    expect(await versionTuiles({ frais: true })).toBe(avant)
  })

  it('une reconstruction de la VM hors bascule (oid neuf) la change', async () => {
    base({ journal: [{ id: '40', fin: 't', verdict: 'ok' }] })
    const avant = await versionTuiles()
    base({ oid: 99001, journal: [{ id: '40', fin: 't', verdict: 'ok' }] })
    expect(await versionTuiles({ frais: true })).not.toBe(avant)
  })

  it('journal absent (to_regclass nul) : partie bascule à 0, sans lire le journal', async () => {
    base({ journal: null })
    mockQuery.mockImplementation((async (sql: string) => {
      if (sql === SQL_ETAT_CONTOURS) return { rows: [{ oid: 81234, journal: false }] }
      throw new Error('le journal ne doit pas être lu')
    }) as never)
    expect(await versionTuiles()).toBe(`0-${(81234).toString(36)}-${REVISION_TUILES}`)
  })

  it('journal disparu entre les deux lectures (42P01) : partie bascule à 0', async () => {
    mockQuery.mockImplementation((async (sql: string) => {
      if (sql === SQL_ETAT_CONTOURS) return { rows: [{ oid: 81234, journal: true }] }
      throw Object.assign(new Error('absente'), { code: '42P01' })
    }) as never)
    expect(await versionTuiles()).toBe(`0-${(81234).toString(36)}-${REVISION_TUILES}`)
  })

  it('journal vide : partie bascule à 0', async () => {
    base({ journal: [] })
    expect(await versionTuiles()).toBe(composerVersion(81234, null))
  })

  it('VM absente : null (D3-7)', async () => {
    base({ oid: null })
    expect(await versionTuiles()).toBeNull()
  })

  it('lit la VM et le journal par vm()', async () => {
    base()
    await versionTuiles()
    expect(mockQuery.mock.calls[0][1]).toEqual([vm('contours_paliers'), vm('journal_bascule_vms')])
  })

  it('mémoïsée 60 s, relue sans cache sur demande', async () => {
    vi.useFakeTimers()
    try {
      base({ journal: [{ id: '40', fin: 't', verdict: 'ok' }] })
      await versionTuiles()
      await versionTuiles()
      expect(mockQuery.mock.calls.filter(([s]) => s === SQL_ETAT_CONTOURS)).toHaveLength(1)
      await versionTuiles({ frais: true })
      expect(mockQuery.mock.calls.filter(([s]) => s === SQL_ETAT_CONTOURS)).toHaveLength(2)
      vi.advanceTimersByTime(VERSION_TUILES_TTL_MS + 1)
      await versionTuiles()
      expect(mockQuery.mock.calls.filter(([s]) => s === SQL_ETAT_CONTOURS)).toHaveLength(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it('une coupure remonte et n’est pas mise en cache', async () => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('timeout exceeded when trying to connect'), { code: undefined }))
    await expect(versionTuiles()).rejects.toThrow(/timeout/)
    base()
    expect(await versionTuiles()).toBe(composerVersion(81234, null))
  })

  describe('versionDeRequete (D3-6)', () => {
    it('v courant : dans le cache partagé, une seule lecture', async () => {
      base()
      const v = await versionTuiles()
      mockQuery.mockClear()
      expect(await versionDeRequete(v)).toEqual({ courante: v, horsCachePartage: false })
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('v absent : hors cache, sans relecture', async () => {
      base()
      const v = await versionTuiles()
      mockQuery.mockClear()
      expect(await versionDeRequete(null)).toEqual({ courante: v, horsCachePartage: true })
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('v périmé : relu sans cache, hors cache si l’écart demeure', async () => {
      base()
      const v = await versionTuiles()
      mockQuery.mockClear()
      expect(await versionDeRequete(`0-1-${REVISION_TUILES}`)).toEqual({ courante: v, horsCachePartage: true })
      expect(mockQuery).toHaveBeenCalled()
    })

    it('v à l’ancienne forme, sans révision (copie d’avant le 2026-11-26) : hors cache, sans relecture', async () => {
      base()
      const v = await versionTuiles()
      mockQuery.mockClear()
      expect(await versionDeRequete('0-1qoi')).toEqual({ courante: v, horsCachePartage: true })
      expect(mockQuery).not.toHaveBeenCalled()
    })

    it('v en avance sur le cache du processus (bascule de l’instant) : relu, servi dans le cache partagé', async () => {
      base({ journal: [{ id: '40', fin: 't', verdict: 'ok' }] })
      await versionTuiles()
      base({ journal: [{ id: '40', fin: 't', verdict: 'ok' }, { id: '41', fin: 't', verdict: 'ok' }] })
      const neuve = composerVersion(81234, '41')
      expect(await versionDeRequete(neuve)).toEqual({ courante: neuve, horsCachePartage: false })
    })

    it('v mal formé : hors cache, sans relecture', async () => {
      base()
      await versionTuiles()
      mockQuery.mockClear()
      expect((await versionDeRequete('x;DROP')).horsCachePartage).toBe(true)
      expect(mockQuery).not.toHaveBeenCalled()
    })
  })
})

describe('D7-4 (story backlog-contours-7-retrait) : le signal d’une instance sans contours', () => {
  it('une fois par fenêtre de mémoïsation de la version, jamais plus', () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    signalerSansContours(1_000_000)
    signalerSansContours(1_000_000 + VERSION_TUILES_TTL_MS - 1)
    expect(erreur).toHaveBeenCalledTimes(1)
    expect(String(erreur.mock.calls[0][0])).toMatch(/contours_paliers absente/)
    signalerSansContours(1_000_000 + VERSION_TUILES_TTL_MS)
    expect(erreur).toHaveBeenCalledTimes(2)
    erreur.mockRestore()
  })

  it('versionTuiles() ne le déclenche pas : la route des tuiles la lit aussi', async () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockQuery.mockResolvedValueOnce({ rows: [{ oid: null, journal: false }] } as never)
    expect(await versionTuiles()).toBeNull()
    expect(erreur).not.toHaveBeenCalled()
    erreur.mockRestore()
  })
})

describe('D3-2 : la requête de tuile', () => {
  const T = { z: 9, x: 259, y: 175 }

  it('ST_AsMVT, couche zones, étendue 4096, identifiant id_tuile, tampon 64, aucune propriété', () => {
    const { sql } = sqlTuileContours(COM, T, { vides: false })
    expect(sql).toContain("ST_AsMVT(m, 'zones', 4096, 'geom', 'id_tuile')")
    expect(sql).toContain('ST_AsMVTGeom(c.geom, ST_TileEnvelope($2::integer, $3::integer, $4::integer), 4096, 64, true)')
    expect(sql).toContain('margin => 64.0 / 4096')
    expect(sql).toContain('c.palier = $2::integer')
    expect(sql).toContain(vm('contours_paliers'))
    // La sous-requête ne sélectionne que l'identifiant et la géométrie.
    expect(sql).toMatch(/SELECT c\.id_tuile,\s+ST_AsMVTGeom/)
    expect(sql).not.toMatch(/area_name|libelle|sans_obs|area_code AS/)
  })

  it('z, x, y en paramètres positionnels, jamais interpolés', () => {
    const { sql, params } = sqlTuileContours(COM, T, { vides: false })
    expect(params.slice(0, 4)).toEqual(['COM', 9, 259, 175])
    expect(sql).not.toMatch(/\b259\b|\b175\b/)
  })

  it('le typeVal (PNR) passe en $5, jamais interpolé', () => {
    const { sql, params } = sqlTuileContours(PNR, T, { vides: false })
    expect(params).toEqual(['PNR', 9, 259, 175, 'PNR'])
    expect(sql).toContain('z.type_zone = $5')
    expect(sql).not.toContain("'PNR'")
  })

  it('AC3, régime 1 (sans accueil) : la présence, ses paramètres après z, x, y', () => {
    for (const config of [COM, PNR, MAILLES, GENERIQUE]) {
      const tuile = sqlTuileContours(config, T, { vides: false })
      const presence = sqlZonePorteDesDonnees(config, 'c.area_code', 5)
      expect(tuile.sql).toContain(`AND ${presence.clause}\n`)
      expect(tuile.params.slice(4)).toEqual(presence.params)
    }
  })

  it('AC3, régime 2 (emprise de l’accueil) : la présence puis le fragment de sqlFiltreEmprise, numérotés à la suite', () => {
    for (const [type, config] of [['com', COM], ['pnr', PNR], ['mailles', MAILLES]] as const) {
      const filtreZone = (colonne: string, n: number) => sqlFiltreEmprise(FILTRE, colonne, n, type, config.areaTypeCode)
      const tuile = sqlTuileContours(config, T, { vides: false, filtreZone })
      const presence = sqlZonePorteDesDonnees(config, 'c.area_code', 5)
      const emprise = sqlFiltreEmprise(FILTRE, 'c.area_code', 5 + presence.params.length, type, config.areaTypeCode)
      expect(emprise.clause).not.toBe('')
      expect(tuile.sql).toContain(`AND ${presence.clause}${emprise.clause}\n`)
      expect(tuile.params.slice(4)).toEqual([...presence.params, ...emprise.params])
    }
  })

  it('AC3, régime 3 (zones vides) : toutes les zones, règle des mailles, fragment des vides avec la présence', () => {
    for (const [type, config] of [['com', COM], ['mailles', MAILLES]] as const) {
      const filtreZone = (colonne: string, n: number, observee?: string) =>
        sqlFiltreEmpriseAvecVides(FILTRE, colonne, n, type, config.areaTypeCode, observee)
      const tuile = sqlTuileContours(config, T, { vides: true, filtreZone })
      const presence = sqlZonePorteDesDonnees(config, 'c.area_code', 5)
      const mailles = sqlMailleVideToucheUneCommuneRefGeo(config, 'c.area_code', presence.clause, vm('zones_referentiel'), 1)
      const emprise = sqlFiltreEmpriseAvecVides(FILTRE, 'c.area_code', 5 + presence.params.length, type, config.areaTypeCode, presence.clause)
      expect(emprise.clause).not.toBe('')
      expect(tuile.sql).toContain(`AND TRUE${mailles}${emprise.clause}\n`)
      expect(tuile.params.slice(4)).toEqual([...presence.params, ...emprise.params])
      if (config === MAILLES) expect(tuile.sql).toContain('zm.touche_commune')
      else expect(tuile.sql).not.toContain('touche_commune')
    }
  })

  it('aucun paramètre fourni sans être cité, dans tous les régimes (PostgreSQL refuse le surplus : 08P01)', () => {
    const plusGrand = (sql: string) => Math.max(0, ...[...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])))
    for (const [type, config] of [['com', COM], ['pnr', PNR], ['mailles', MAILLES], ['zonage', GENERIQUE]] as const) {
      const emprise = (colonne: string, n: number, observee?: string) =>
        sqlFiltreEmpriseAvecVides(FILTRE, colonne, n, type, config.areaTypeCode, observee)
      for (const filtres of [
        { vides: false },
        { vides: true },
        { vides: false, filtreZone: (c: string, n: number) => sqlFiltreEmprise(FILTRE, c, n, type, config.areaTypeCode) },
        { vides: true, filtreZone: emprise },
        // Le fragment d'emprise sans emprise publiée : clause vide, aucun paramètre.
        { vides: true, filtreZone: (c: string, n: number, o?: string) => sqlFiltreEmpriseAvecVides(null, c, n, type, config.areaTypeCode, o) },
      ]) {
        const { sql, params } = sqlTuileContours(config, T, filtres)
        expect([type, filtres.vides, params.length]).toEqual([type, filtres.vides, plusGrand(sql)])
      }
    }
  })

  it('zones vides sans filtre d’emprise : toutes les zones du type, sans présence', () => {
    const { sql, params } = sqlTuileContours(COM, T, { vides: true })
    expect(sql).toMatch(/AND TRUE\s/)
    expect(sql).not.toContain('EXISTS')
    expect(params).toEqual(['COM', 9, 259, 175])
  })
})

describe('D3-3 : la requête de la table', () => {
  it('une ligne par zone au palier max, triée par id, sans_obs par la présence, bornes de la VM', () => {
    const { sql, params } = sqlTableContours(COM)
    expect(sql).toContain('c.id_tuile AS id')
    expect(sql).toContain('c.area_code AS code')
    expect(sql).toContain(`NOT ${sqlZonePorteDesDonnees(COM, 'c.area_code', 2).clause} AS sans_obs`)
    expect(sql).toMatch(/min\(palier\) AS palier_min, max\(palier\) AS palier_max/)
    expect(sql).toContain('JOIN bornes b ON c.palier = b.palier_max')
    expect(sql).toMatch(/ORDER BY c\.id_tuile\s*$/)
    expect(sql).not.toMatch(/count\s*\(/i)
    expect(params).toEqual(['COM'])
  })

  it('D4-12 (story 4) : l’emprise des zones observées, au palier min, en 4326, jointe à chaque ligne', () => {
    const { sql } = sqlTableContours(COM)
    const presence = sqlZonePorteDesDonnees(COM, 'c.area_code', 2).clause
    const cte = sql.slice(sql.indexOf('emprise AS ('), sql.indexOf('SELECT c.id_tuile'))
    expect(cte).toContain('ST_Transform(ST_SetSRID(ST_Extent(c.geom)::geometry, 3857), 4326) AS g')
    expect(cte).toContain('JOIN bornes b ON c.palier = b.palier_min')
    expect(cte).toContain(`AND ${presence}`)
    for (const [f, col] of [['XMin', 'e_ouest'], ['YMin', 'e_sud'], ['XMax', 'e_est'], ['YMax', 'e_nord']]) {
      expect(sql).toContain(`ST_${f}(e.g) AS ${col}`)
    }
    expect(sql).toContain('CROSS JOIN emprise e')
  })

  it('D4-12 : empriseDeLigne lit les quatre bornes, ou rend null', () => {
    expect(empriseDeLigne({ e_ouest: '1.5', e_sud: 2, e_est: 3, e_nord: 4 } as never)).toEqual([1.5, 2, 3, 4])
    expect(empriseDeLigne({ e_ouest: null, e_sud: 2, e_est: 3, e_nord: 4 })).toBeNull()
    expect(empriseDeLigne(undefined)).toBeNull()
  })

  it('type historique : le nom de ref_geo ; générique : celui du zonage publié', () => {
    const histo = sqlTableContours(COM).sql
    expect(histo).toContain('a.area_name AS nom')
    expect(histo).toContain('ref_geo.l_areas a')
    expect(histo).not.toContain('zonage_zone')
    const gen = sqlTableContours(GENERIQUE)
    expect(gen.sql).toContain('zz.libelle AS nom')
    expect(gen.sql).toContain('zonage_zone zz ON zz.code_source = c.area_type_code AND zz.code = c.area_code')
    expect(gen.sql).not.toContain('ref_geo.l_areas')
    expect(gen.params).toEqual(['SCOT', 'scot'])
  })
})

describe('D5-2 (story backlog-contours-5) : la table à un code', () => {
  it('sans code : la requête d’avant la story, à l’identique', () => {
    expect(sqlTableContours(COM, undefined)).toEqual(sqlTableContours(COM))
    expect(sqlTableContours(GENERIQUE, undefined)).toEqual(sqlTableContours(GENERIQUE))
  })

  it('le code en paramètre positionnel, après ceux de la présence, jamais interpolé', () => {
    const { sql, params } = sqlTableContours(COM, "80001' OR 1=1")
    expect(params).toEqual(['COM', "80001' OR 1=1"])
    expect(sql).not.toContain('80001')
    expect(sql).toContain('AND c.area_code = $2')
    const gen = sqlTableContours(GENERIQUE, 'X1')
    expect(gen.params).toEqual(['SCOT', 'scot', 'X1'])
    expect(gen.sql).toContain('AND c.area_code = $3')
  })

  it('les bornes restent lues même sans la zone : une ligne tant que la VM sert le type, l’identifiant NULL si le code manque', () => {
    const { sql } = sqlTableContours(COM, '80001')
    expect(sql).toMatch(/FROM bornes b\s+CROSS JOIN emprise e\s+LEFT JOIN \S*contours_paliers c\s+ON c\.palier = b\.palier_max\s+AND c\.area_type_code = \$1\s+AND c\.area_code = \$2/)
    expect(sql).toMatch(/WHERE b\.palier_max IS NOT NULL\s*$/)
    // Même SELECT, même emprise, mêmes noms : la forme de la réponse ne change pas.
    const complete = sqlTableContours(COM).sql
    const select = (s: string) => s.slice(s.indexOf('SELECT c.id_tuile'), s.indexOf('FROM', s.indexOf('SELECT c.id_tuile')))
    expect(select(sql)).toBe(select(complete))
    expect(sql.slice(0, sql.indexOf('emprise AS ('))).toBe(complete.slice(0, complete.indexOf('emprise AS (')))
    expect(sql).toContain('LEFT JOIN ref_geo.l_areas a ON a.id_type = bat.id_type AND a.area_code = c.area_code')
  })

  it('aucune emprise calculée sous un code : l’agrégat du type entier n’est pas rejoué à chaque page', () => {
    const { sql } = sqlTableContours(COM, '80001')
    expect(sql).toMatch(/emprise AS \(\s*SELECT NULL::geometry AS g\s*\)/)
    expect(sql).not.toContain('ST_Extent')
    expect(sqlTableContours(COM).sql).toContain('ST_Extent')
  })
})
