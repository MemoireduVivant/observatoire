// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-zones-vides-2-communes` (AC8) : la page d'une zone sans observation, ouverte par
 * son URL, dit « Aucune observation à Warluzel dans cette base » quand la zone est dans le
 * périmètre que l'accueil montre ; hors du périmètre, ou sans le réglage, rien (« Zone non
 * trouvée » reste).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/db')>()
  return { ...reel, default: { query: vi.fn() } }
})
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getSeuilEmprisePrevisualise: async () => null,
}))

import pool from '@/lib/db'
import { SQL_ETAT_EMPRISE, viderCachesSeuilEmprise } from '@/lib/seuilEmprise'
import { SQL_ETAT_ZONES_VIDES, viderCachesZonesAffichees } from '@/lib/zonesAfficheesServeur'
import { lireZoneSansObservation } from '../zoneSansObservation'

const mockQuery = vi.mocked(pool.query)

function base({
  mode = 'referentiel' as string | null,
  emprise = { parts: false, publiee: false },
  vides = { contours: true, parts_hors_liens: false } as Record<string, boolean>,
  zone = [{ code: '62879', nom: 'Warluzel', dep_nom: 'Pas-de-Calais', nom_ambigu: false, dep_ambigu: false }] as unknown[],
} = {}) {
  mockQuery.mockImplementation((async (sql: string, params?: unknown[]) => {
    if (sql === SQL_ETAT_EMPRISE) return { rows: [emprise] }
    if (sql === SQL_ETAT_ZONES_VIDES) return { rows: [vides] }
    if (/admin_config/.test(sql)) {
      return { rows: params?.[0] === 'zones_affichees' && mode ? [{ value: { mode } }] : [] }
    }
    return { rows: zone }
  }) as never)
}

const requeteZone = () => mockQuery.mock.calls.find(([sql]) => /FROM web\.zones_referentiel zr/.test(String(sql)))

beforeEach(() => {
  mockQuery.mockReset()
  viderCachesZonesAffichees()
  viderCachesSeuilEmprise()
})

describe('lireZoneSansObservation', () => {
  it('zone vide du périmètre : son libellé', async () => {
    base()
    expect(await lireZoneSansObservation('com', '62879')).toBe('Warluzel')
    const [sql, params] = requeteZone()!
    expect(sql).toMatch(/WHERE zr\.area_type = \$1 AND zr\.code = \$2/)
    expect(sql).toMatch(/AND NOT EXISTS \(SELECT 1 FROM web\.territoire_stats_summary s WHERE s\.area_type = \$3 AND s\.code = zr\.code\)/)
    expect(params).toEqual(['COM', '62879', 'com'])
  })

  it('le libellé désambiguïsé d’un homonyme', async () => {
    base({ zone: [{ code: '59001', nom: 'Abancourt', dep_nom: 'Nord', nom_ambigu: true, dep_ambigu: false }] })
    expect(await lireZoneSansObservation('com', '59001')).toBe('Abancourt (Nord)')
  })

  it('code hors du référentiel, observé ou hors de l’emprise : null (« Zone non trouvée » reste)', async () => {
    base({ zone: [] })
    expect(await lireZoneSansObservation('com', '99999')).toBeNull()
  })

  it('avec une emprise : le filtre des zones vides s’applique', async () => {
    base({ emprise: { parts: true, publiee: true }, vides: { contours: true, parts_hors_liens: true } })
    await lireZoneSansObservation('com', '62879')
    const [sql, params] = requeteZone()!
    expect(sql).toMatch(/diffusion\.zonage_part_hors_liens zh WHERE zh\.code_source = \$6 AND zh\.code = zr\.code/)
    expect(params).toEqual(['COM', '62879', 'com', [], [], 'COM', 0])
  })

  it('sans le réglage, pour un autre type sans ses contours (script de la story 2) ou un code mal formé : null, sans lire la zone', async () => {
    base({ mode: null })
    expect(await lireZoneSansObservation('com', '62879')).toBeNull()
    base()
    expect(await lireZoneSansObservation('znieff', '220013580')).toBeNull()
    expect(await lireZoneSansObservation('com', 'x'.repeat(200))).toBeNull()
    expect(requeteZone()).toBeUndefined()
  })

  it('une erreur de base : null (la page suit son chemin d’avant la story)', async () => {
    base()
    mockQuery.mockImplementation((async (sql: string, params?: unknown[]) => {
      if (sql === SQL_ETAT_EMPRISE) return { rows: [{ parts: false, publiee: false }] }
      if (sql === SQL_ETAT_ZONES_VIDES) return { rows: [{ contours: true, parts_hors_liens: false }] }
      if (/admin_config/.test(sql)) return { rows: params?.[0] === 'zones_affichees' ? [{ value: { mode: 'referentiel' } }] : [] }
      throw Object.assign(new Error('coupure'), { code: '57P01' })
    }) as never)
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await lireZoneSansObservation('com', '62879')).toBeNull()
    erreurs.mockRestore()
  })

  it('une ZNIEFF, contours de tous les types présents : son libellé, par son code ref_geo (story backlog-zones-vides-3-autres-types)', async () => {
    base({ vides: { contours: true, contours_tous_types: true, parts_hors_liens: false }, zone: [{ code: '110001793', nom: 'MARAIS DE RABUAIS', dep_nom: null, nom_ambigu: false, dep_ambigu: false }] })
    expect(await lireZoneSansObservation('znieff', '110001793')).toBe('MARAIS DE RABUAIS')
    const [sql, params] = requeteZone()!
    expect(sql).not.toMatch(/touche_commune/)
    expect(params).toEqual(['ZNIEFF1', '110001793', 'znieff'])
  })

  it('une maille vide : seulement si elle touche une commune (AC3)', async () => {
    base({ vides: { contours: true, contours_tous_types: true, parts_hors_liens: false } })
    await lireZoneSansObservation('mailles', '10kmL93E033N699')
    const [sql, params] = requeteZone()!
    expect(sql).toMatch(/s\.code = zr\.code\) AND zr\.touche_commune IS TRUE LIMIT 1$/)
    expect(params).toEqual(['M10', '10kmL93E033N699', 'mailles'])
  })
})
