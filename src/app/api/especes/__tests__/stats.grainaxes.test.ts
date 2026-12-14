// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story opt-in #1 — route /api/especes/[cd_ref]/stats : axes grain-ligne côté espèce.
 * LR/statut → set cd_ref ({cdRef} ou {} pour une espèce) ; groupe appliqué ; `taxo` EXCLU
 * (pas de descendance). Non-régression byte-identique URL nue.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/regionRef', () => ({ getRegionRefCdSig: vi.fn().mockResolvedValue([]) }))

import pool from '@/lib/db'
import { invalidateFicheConfigCache } from '@/lib/adminConfig'
import { GET as getStats } from '../[cd_ref]/stats/route'

const mockQuery = vi.mocked(pool.query)
beforeEach(() => {
  mockQuery.mockReset()
  // ⚠️ A7/D3 — le seuil tenant est CACHÉ : sans cache froid, la route ne l'émet que dans le
  // premier cas exécuté et la séquence de `mockResolvedValueOnce` se décale, silencieusement.
  invalidateFicheConfigCache()
})

// ⚠️ Deux formes de ligne KPI depuis `backlog-comptage-obs-distinctes-1-fiches` : le chemin
// FILTRÉ reste sur la requête historique (`nb_obs`), le chemin FROID lit la VM de comptage
// distinct (`nb_obs_distinct` + son repli). Les mélanger rendrait un `nb_obs` à 0.
const kpiRow = { nb_obs: '500', nb_communes: '12', an_min: 2000, an_max: 2024 }
const kpiRowFroid = { nb_obs_distinct: '500', nb_obs_zone: '640', nb_communes: '12', an_min: 2000, an_max: 2024 }
/** Une ligne non vide par série : sans elle, `coldVmFirstRows` retomberait sur le live et
 *  ajouterait une requête par série — le comptage de requêtes ci-dessous mesurerait alors
 *  une VM VIDE, pas le chemin nominal. */
const serieFroide = [{ an_obs: 2024, mois_obs: 6, nb_obs: '1' }]

function call(qs: string) {
  return getStats(new Request(`http://localhost/api/especes/60630/stats${qs}`), {
    params: Promise.resolve({ cd_ref: '60630' }),
  })
}

describe('especes/stats — LR/statut → set cd_ref (D-B)', () => {
  it('?liste_rouge=VU (espèce VU) → cd_ref = ANY([60630]) sur KPI', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref: 60630 }] } as never) // 0 périmètre (résolveur)
      .mockResolvedValueOnce({ rows: [ { cd_ref: 60630, cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' } ] } as never) // 1 statuts
      .mockResolvedValueOnce({ rows: [kpiRow] } as never) // 2 kpi
      .mockResolvedValueOnce({ rows: [] } as never)        // 3 pheno
      .mockResolvedValueOnce({ rows: [] } as never)        // 4 annuel
      .mockResolvedValueOnce({ rows: [] } as never)        // 5 anMois
    await call('?liste_rouge=VU')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[2]
    expect(kpiSql).toContain('cd_ref = ANY($2::int[])')
    expect(kpiParams).toEqual([60630, [60630]])
  })

  it('?liste_rouge=EN (espèce VU) → set vide → cd_ref = ANY([]) (fiche vide honnête)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ cd_ref: 60630 }] } as never)
      .mockResolvedValueOnce({ rows: [ { cd_ref: 60630, cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' } ] } as never)
      .mockResolvedValueOnce({ rows: [kpiRow] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)
    await call('?liste_rouge=EN')
    expect(mockQuery.mock.calls[2][1]).toEqual([60630, []])
  })
})

describe('especes/stats — groupe appliqué, taxo IGNORÉ', () => {
  // Story comptage 3 — sans lieu, le chemin filtré lit la VM distincte : ses séries NON vides
  // (sinon chaque série retomberait sur sa requête de zone et le comptage mesurerait le repli).
  function mockNoResolver() {
    mockQuery
      .mockResolvedValueOnce({ rows: [kpiRowFroid] } as never)
      .mockResolvedValueOnce({ rows: serieFroide } as never)
      .mockResolvedValueOnce({ rows: serieFroide } as never)
      .mockResolvedValueOnce({ rows: serieFroide } as never)
  }

  it('?groupe=Oiseaux → group2_inpn = ANY (5 requêtes : 4 agrégations + seuil tenant)', async () => {
    mockNoResolver()
    await call('?groupe=Oiseaux')
    // +1 depuis story opt-in #2 : résolution du seuil tenant (admin_config.fiche_config).
    expect(mockQuery).toHaveBeenCalledTimes(5)
    const [kpiSql, kpiParams] = mockQuery.mock.calls[0]
    expect(kpiSql).toContain('group2_inpn = ANY($2::text[])')
    // Même axe dans la sous-requête distincte, porté par le catalogue, au MÊME indice.
    expect(kpiSql).toContain('c.group2_inpn = ANY($2::text[])')
    expect(kpiParams).toEqual([60630, ['Oiseaux']])
  })

  it('?taxo=Paridae → IGNORÉ côté espèce (aucune clause taxo, byte-identique)', async () => {
    mockNoResolver()
    await call('?taxo=Paridae')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[0]
    expect(kpiSql).not.toContain('AND famille =')
    expect(kpiSql).not.toContain('AND nom_valide =')
    expect(kpiParams).toEqual([60630])
  })
})

describe('especes/stats — non-régression byte-identique (AC4)', () => {
  it('URL nue → params [cdRef], pas de clause grain-ligne, 5 requêtes (4 agrégations + seuil)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [kpiRowFroid] } as never)
      .mockResolvedValueOnce({ rows: serieFroide } as never)
      .mockResolvedValueOnce({ rows: serieFroide } as never)
      .mockResolvedValueOnce({ rows: serieFroide } as never)
    await call('')
    // +1 depuis story opt-in #2 : résolution du seuil tenant (admin_config.fiche_config).
    expect(mockQuery).toHaveBeenCalledTimes(5)
    expect(mockQuery.mock.calls[0][1]).toEqual([60630])
    expect(mockQuery.mock.calls[0][0]).not.toContain('cd_ref = ANY')
  })
})
