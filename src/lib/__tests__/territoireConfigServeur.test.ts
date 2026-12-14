// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `resolveTerritoireConfig` (story `backlog-territoires-4-vm-generique`, D4-5, AC6) : les 7 types
 * historiques sans requête et à l'identique, un type générique par le registre publié joint à
 * l'accueil, tout le reste à `null`. `getTypesTerritoire` (story `backlog-territoires-5`, D5-1,
 * AC2) partage la même lecture.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/seuilEmprise', () => ({
  lireEtatEmprise: vi.fn(),
  getSeuilEmprise: vi.fn(),
  filtreEmpriseActif: (e: { publiee: boolean; partsCalculees: boolean }) => e.publiee && e.partsCalculees,
}))

import pool from '@/lib/db'
import { getSeuilEmprise, lireEtatEmprise } from '@/lib/seuilEmprise'
import { getTerritoireConfig, TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import {
  getTypesTerritoire,
  invaliderTypesGeneriques,
  resolveTerritoireConfig,
  sqlEtatsTypes,
  sqlZonesMontreesTypes,
  sqlRegistreTypes,
  TYPES_GENERIQUES_TTL_ECHEC_MS,
  TYPES_GENERIQUES_TTL_MS,
} from '@/lib/territoireConfigServeur'

const mockQuery = vi.mocked(pool.query)
const mockEtatEmprise = vi.mocked(lireEtatEmprise)
const mockSeuil = vi.mocked(getSeuilEmprise)
// Sans emprise publiée par défaut : `getTypesTerritoire` ne lit alors rien de plus (D8T-3).
beforeEach(() => {
  mockEtatEmprise.mockResolvedValue({ publiee: false, partsCalculees: false })
})
const reponse = (rows: unknown[]) => ({ rows, rowCount: rows.length }) as never

/** Une ligne du registre publié, comme la rend `pg` (sans compte : l'état se lit à part). */
function ligne(id_type: string, opts: { famille?: string; construit?: boolean } = {}) {
  return {
    id_type,
    code_source: id_type.toUpperCase(),
    libelle: `Lib ${id_type}`,
    libelle_singulier: `Lib1 ${id_type}`,
    famille: opts.famille ?? 'administratif',
    construit: opts.construit ?? true,
  }
}
/** Une ligne d'état (`zones_servies` en texte, comme un `int` peut revenir). */
const etat = (area_type: string, a_des_observations: boolean, zones_servies: number | string) => ({ area_type, a_des_observations, zones_servies })
const historiques = () => TERRITOIRE_ORDER.map((t) => ligne(t, { famille: t === 'mailles' ? 'grille' : 'administratif' }))
const pgErreur = (code: string, message = 'erreur') => Object.assign(new Error(message), { code })

describe('resolveTerritoireConfig', () => {
  beforeEach(() => {
    mockQuery.mockReset()
    invaliderTypesGeneriques()
    vi.useRealTimers()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('type historique : la config de getTerritoireConfig, à l’identique, sans requête', async () => {
    for (const type of TERRITOIRE_ORDER) {
      expect(await resolveTerritoireConfig(type), type).toBe(getTerritoireConfig(type))
    }
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('type générique construit : la config constante, id_type et code source en données', async () => {
    mockQuery.mockResolvedValueOnce(reponse([...historiques(), ligne('dep')]))
    expect(await resolveTerritoireConfig('dep')).toEqual({
      vm: 'web.observatoire_zonage',
      codeCol: 'code_zone',
      nomCol: 'nom_zone',
      typeCol: 'type_zone',
      typeVal: 'dep',
      areaTypeCode: 'DEP',
      maxZonesForSearch: 200,
      listIconName: 'LandPlot',
      generique: true,
    })
    const [sql, params] = mockQuery.mock.calls[0] as unknown as [string, unknown[] | undefined]
    expect(sql).toBe(sqlRegistreTypes())
    expect(params).toBeUndefined()
  })

  it('grille générique : ni liste ni recherche (D5-9)', async () => {
    mockQuery.mockResolvedValueOnce(reponse([ligne('m5', { famille: 'grille' })]))
    expect(await resolveTerritoireConfig('m5')).toMatchObject({ maxZonesForSearch: 0, listIconName: 'LayoutGrid', areaTypeCode: 'M5' })
  })

  it('le registre exclut la famille instance, marque un type sans ligne d’accueil, et ne lit aucun compte (SQL)', () => {
    const sql = sqlRegistreTypes()
    expect(sql).toContain('diffusion.zonage_type')
    expect(sql).toContain("t.famille <> 'instance'")
    expect(sql).toMatch(/EXISTS \(SELECT 1 FROM web\.home_global_stats h WHERE h\.area_type = t\.id_type\) AS construit/)
    // Sur le chemin des routes : la garde de concordance y verrait un chiffre servi.
    expect(sql).not.toMatch(/total_obs|nb_zones/)
  })

  it('générique à construire (sans ligne d’accueil), absent, ou de famille instance : null', async () => {
    mockQuery.mockResolvedValueOnce(reponse([ligne('m1', { construit: false }), ligne('emprise', { famille: 'instance' })]))
    expect(await resolveTerritoireConfig('m1')).toBeNull()
    expect(await resolveTerritoireConfig('dep')).toBeNull()
    expect(await resolveTerritoireConfig('emprise')).toBeNull()
  })

  it('générique construit, même vide : servi (D5-2), sans lire l’état', async () => {
    mockQuery.mockResolvedValueOnce(reponse([ligne('scot')]))
    expect(await resolveTerritoireConfig('scot')).toMatchObject({ typeVal: 'scot' })
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('type mal formé : null sans requête', async () => {
    for (const t of ['m5;drop', 'M5', '5m', '', 'a'.repeat(33), "m5' OR '1'='1"]) {
      expect(await resolveTerritoireConfig(t), t).toBeNull()
    }
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('une clé héritée d’Object n’est pas un type historique', async () => {
    mockQuery.mockResolvedValueOnce(reponse([]))
    expect(await resolveTerritoireConfig('constructor')).toBeNull()
  })

  it('lecture en échec : null pour un générique, journalisé, historiques toujours servis', async () => {
    mockQuery.mockRejectedValueOnce(new Error('timeout'))
    expect(await resolveTerritoireConfig('m5')).toBeNull()
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(await resolveTerritoireConfig('com')).toBe(getTerritoireConfig('com'))
    // L'échec est gardé : un second appel ne retape pas la base, et ne journalise pas de nouveau.
    expect(await resolveTerritoireConfig('m5')).toBeNull()
    expect(mockQuery).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledTimes(1)
  })

  it('zonage absent (42P01) : null, sans journal, gardé 60 s comme un succès', async () => {
    vi.useFakeTimers()
    mockQuery.mockRejectedValue(pgErreur('42P01', 'relation "diffusion.zonage_type" does not exist'))
    expect(await resolveTerritoireConfig('m5')).toBeNull()
    expect(console.error).not.toHaveBeenCalled()
    vi.advanceTimersByTime(TYPES_GENERIQUES_TTL_ECHEC_MS + 1)
    await resolveTerritoireConfig('m5')
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('cache : une requête pour deux appels, et pour deux appels concurrents', async () => {
    mockQuery.mockResolvedValue(reponse([ligne('m5')]))
    await Promise.all([resolveTerritoireConfig('m5'), resolveTerritoireConfig('dep')])
    await resolveTerritoireConfig('m5')
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('le cache expire : 60 s après un succès, 5 s après un échec', async () => {
    vi.useFakeTimers()
    mockQuery.mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(reponse([ligne('m5')]))
    expect(await resolveTerritoireConfig('m5')).toBeNull()
    vi.advanceTimersByTime(TYPES_GENERIQUES_TTL_ECHEC_MS + 1)
    expect((await resolveTerritoireConfig('m5'))?.areaTypeCode).toBe('M5')
    vi.advanceTimersByTime(TYPES_GENERIQUES_TTL_MS - 1)
    await resolveTerritoireConfig('m5')
    expect(mockQuery).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(2)
    await resolveTerritoireConfig('m5')
    expect(mockQuery).toHaveBeenCalledTimes(3)
  })
})

describe('getTypesTerritoire', () => {
  beforeEach(() => {
    mockQuery.mockReset()
    invaliderTypesGeneriques()
    vi.useRealTimers()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  /** Branche la base par texte SQL : registre et états, chacun rendu ou en échec. */
  function brancher(registre: unknown[] | Error, etats: unknown[] | Error): void {
    mockQuery.mockImplementation((async (sql: string) => {
      const r = sql === sqlRegistreTypes() ? registre : sql === sqlEtatsTypes() ? etats : new Error(`requête inattendue : ${sql}`)
      if (r instanceof Error) throw r
      return reponse(r)
    }) as never)
  }
  const historiquesEtats = () => TERRITOIRE_ORDER.map((t) => etat(t, true, 12))

  it('nominal : historiques et génériques, libellés du registre, états joints, deux requêtes', async () => {
    brancher([...historiques(), ligne('dep'), ligne('reg'), ligne('m1', { construit: false })], [...historiquesEtats(), etat('dep', true, '12'), etat('reg', true, 1)])
    const types = await getTypesTerritoire([])
    expect(types.filter((t) => t.enabled).map((t) => t.key)).toEqual([...TERRITOIRE_ORDER, 'dep'])
    expect(types.find((t) => t.key === 'dep')).toMatchObject({ libelle: 'Lib dep', etat: 'construit', nbZones: 12 })
    expect(types.find((t) => t.key === 'reg')).toMatchObject({ etat: 'construit', proposable: true, avertissement: 'une_seule_zone', enabled: false })
    expect(types.find((t) => t.key === 'm1')).toMatchObject({ etat: 'a_construire', enabled: false })
        expect(mockQuery).toHaveBeenCalledTimes(2)
  })

  it('l’état n’est lu qu’ici, et il ne passe que des booléens et des zones (SQL)', () => {
    expect(sqlEtatsTypes()).toBe('SELECT area_type, (total_obs > 0) AS a_des_observations, nb_zones AS zones_servies FROM web.home_global_stats')
  })

  it('registre absent (42P01) : l’état des historiques vient de l’accueil, aucun générique', async () => {
    brancher(pgErreur('42P01'), [etat('com', true, 4), etat('znieff', false, 0)])
    const types = await getTypesTerritoire(null)
    expect(types.map((t) => t.key)).toEqual(TERRITOIRE_ORDER)
    expect(types.find((t) => t.key === 'com')?.etat).toBe('construit')
    expect(types.find((t) => t.key === 'znieff')?.etat).toBe('vide')
    expect(console.error).not.toHaveBeenCalled()
  })

  it('accueil d’avant la story 4 (42703 sur nb_zones) : statu quo, états inconnus, aucun générique', async () => {
    brancher([...historiques(), ligne('dep')], pgErreur('42703', 'column "nb_zones" does not exist'))
    const types = await getTypesTerritoire([])
    expect(types.map((t) => [t.key, t.etat, t.enabled])).toEqual(TERRITOIRE_ORDER.map((k) => [k, 'inconnu', true]))
  })

  it('délai : statu quo, la ligne stockée gardée telle quelle', async () => {
    brancher(new Error('timeout'), new Error('timeout'))
    const stocke = [{ key: 'com', label: 'Communes', enabled: true, order: 0 }, { key: 'mailles', label: 'M', enabled: false, order: 1 }]
    const types = await getTypesTerritoire(stocke)
    expect(types.filter((t) => t.enabled).map((t) => t.key)).toEqual(['com'])
    expect(types.every((t) => t.etat === 'inconnu')).toBe(true)
  })

  it('valeur stockée non tableau : traitée comme vide', async () => {
    brancher(new Error('timeout'), new Error('timeout'))
    const types = await getTypesTerritoire('x' as never)
    expect(types.map((t) => t.key)).toEqual(TERRITOIRE_ORDER)
  })
})

describe('D8T-3 : les zones montrées par l’emprise (story backlog-territoires-8)', () => {
  beforeEach(() => {
    mockQuery.mockReset()
    invaliderTypesGeneriques()
    mockSeuil.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  const historiquesEtats = () => TERRITOIRE_ORDER.map((t) => etat(t, true, 12))
  function brancher(montrees: unknown[] | Error): void {
    mockQuery.mockImplementation((async (sql: string) => {
      if (sql === sqlRegistreTypes()) return reponse([...historiques(), ligne('dep'), ligne('reg')])
      if (sql === sqlEtatsTypes()) return reponse([...historiquesEtats(), etat('dep', true, 96), etat('reg', true, 13)])
      if (sql === sqlZonesMontreesTypes()) {
        if (montrees instanceof Error) throw montrees
        return reponse(montrees)
      }
      throw new Error(`requête inattendue : ${sql}`)
    }) as never)
  }

  it('emprise absente : aucune requête de plus, liste d’avant la story', async () => {
    mockEtatEmprise.mockResolvedValue({ publiee: false, partsCalculees: false })
    brancher([])
    const types = await getTypesTerritoire([])
    expect(mockQuery).toHaveBeenCalledTimes(2)
    expect(types.find((t) => t.key === 'reg')).toMatchObject({ proposable: true, raison: null })
    expect(mockSeuil).not.toHaveBeenCalled()
  })

  it('emprise publiée avec ses parts : une requête de plus, seuil et exceptions en paramètres positionnels', async () => {
    mockEtatEmprise.mockResolvedValue({ publiee: true, partsCalculees: true })
    mockSeuil.mockResolvedValue({ seuil_pct: 10, toujours: [{ type: 'dep', code: '62' }], jamais: [{ type: 'dep', code: '80' }, { type: 'reg', code: '11' }] })
    brancher([{ area_type: 'dep', zones_montrees: 5 }, { area_type: 'reg', zones_montrees: '1' }])
    const types = await getTypesTerritoire([])
    expect(mockQuery).toHaveBeenCalledTimes(3)
    const appel = mockQuery.mock.calls.find((c) => c[0] === sqlZonesMontreesTypes()) as unknown as [string, unknown[]]
    expect(appel[1]).toEqual([['dep:80', 'reg:11'], ['dep:62'], 10])
    expect(appel[0]).not.toMatch(/\b80\b|\b62\b/)
    expect(types.find((t) => t.key === 'dep')).toMatchObject({ proposable: true })
    expect(types.find((t) => t.key === 'reg')).toMatchObject({ proposable: true, avertissement: 'une_zone_dans_le_territoire' })
  })

  it('SQL : vues par diffusion() et vm(), zone jointe par son code source, colonnes qualifiées', () => {
    const sql = sqlZonesMontreesTypes()
    expect(sql).toContain('web.territoire_stats_summary')
    expect(sql).toContain('diffusion.zonage_zone')
    expect(sql).toMatch(/ze\.code_source = t\.code_source AND ze\.code = s\.code/)
    expect(sql).not.toMatch(/nb_obs|total_obs/)
  })

  it('erreur de la requête : statu quo de la story 5, la liste se rend et l’erreur est journalisée', async () => {
    mockEtatEmprise.mockResolvedValue({ publiee: true, partsCalculees: true })
    mockSeuil.mockResolvedValue({ seuil_pct: 0, toujours: [], jamais: [] })
    brancher(pgErreur('57014', 'timeout'))
    const types = await getTypesTerritoire([])
    expect(types.find((t) => t.key === 'reg')).toMatchObject({ proposable: true, raison: null })
    expect(console.error).toHaveBeenCalled()
  })

  it('un type sans ligne dans la liste de l’accueil compte 0 zone montrée', async () => {
    mockEtatEmprise.mockResolvedValue({ publiee: true, partsCalculees: true })
    mockSeuil.mockResolvedValue({ seuil_pct: 0, toujours: [], jamais: [] })
    brancher([{ area_type: 'dep', zones_montrees: 5 }])
    const types = await getTypesTerritoire([])
    expect(types.find((t) => t.key === 'reg')).toMatchObject({ proposable: false, raison: 'aucune_zone_dans_le_territoire' })
  })
})
