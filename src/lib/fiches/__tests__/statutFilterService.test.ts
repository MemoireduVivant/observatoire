// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story opt-in #1 (T2) — résolution serveur du set cd_ref passant LR/statut (voie D-B).
 *
 * `statutFilterPasses` : prédicat PUR (LR / regl / AND inter-axes). `resolveStatutFilterCdRefs` :
 * 2 requêtes (périmètre cd_ref → statuts BDC), classification réelle (`classifyStatuts`),
 * set passant retourné. Périmètre vide ⇒ [] sans 2ᵉ requête.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { resolveStatutFilterCdRefs, statutFilterPasses } from '../statutFilterService'
import type { EspeceStatutsClassed } from '@/lib/especeStatuts'

const mockQuery = vi.mocked(pool.query)
beforeEach(() => { mockQuery.mockReset() })

function classed(over: Partial<EspeceStatutsClassed>): EspeceStatutsClassed {
  return { lr: null, protection: null, determinante: null, ...over }
}

describe('statutFilterPasses — prédicat pur', () => {
  const lrVU = classed({ lr: { code: 'VU', label: 'x', type: 'LR', color: '#000' } })

  it('axes vides → passe toujours', () => {
    expect(statutFilterPasses(classed({}), [], [])).toBe(true)
  })

  it('listeRouge : match code LR (insensible casse), sinon rejet', () => {
    expect(statutFilterPasses(lrVU, ['VU'], [])).toBe(true)
    expect(statutFilterPasses(lrVU, ['vu'], [])).toBe(true)
    expect(statutFilterPasses(lrVU, ['EN'], [])).toBe(false)
    expect(statutFilterPasses(classed({}), ['VU'], [])).toBe(false) // pas de LR classé
  })

  it('statutRegl : protege / znieff sur présence', () => {
    const prot = classed({ protection: { code: 'Art2', label: 'x', type: 'PN' } })
    const zdet = classed({ determinante: { code: 'z', label: 'x', type: 'ZDET' } })
    expect(statutFilterPasses(prot, [], ['protege'])).toBe(true)
    expect(statutFilterPasses(prot, [], ['znieff'])).toBe(false)
    expect(statutFilterPasses(zdet, [], ['znieff'])).toBe(true)
    expect(statutFilterPasses(zdet, [], ['protege', 'znieff'])).toBe(true) // OR intra-axe
  })

  it('AND inter-axes : doit passer LES DEUX', () => {
    const vuProt = classed({
      lr: { code: 'VU', label: 'x', type: 'LR', color: '#000' },
      protection: { code: 'Art2', label: 'x', type: 'PN' },
    })
    expect(statutFilterPasses(vuProt, ['VU'], ['protege'])).toBe(true)
    expect(statutFilterPasses(vuProt, ['EN'], ['protege'])).toBe(false) // LR échoue
    expect(statutFilterPasses(lrVU, ['VU'], ['protege'])).toBe(false) // regl échoue
  })
})

/**
 * Story `backlog-statuts-s2` — le prédicat SERVEUR matche par CLÉ D'IDENTITÉ, avec le même
 * matcher que le client. Deux implémentations de « ce statut passe-t-il ? » divergeraient comme
 * les trois exemplaires de la sélection LR mesurés en C2 — avec, ici, le luxe de ne diverger que
 * sur le chemin dégradé (re-fetch serveur), donc de ne se voir presque jamais.
 */
describe('statutFilterPasses — portée (backlog-statuts-s2)', () => {
  const lr = (code: string, cd_type_statut: string, cd_sig: string | null): EspeceStatutsClassed =>
    classed({ lr: { code, label: 'x', type: 'LR', color: '#000', cd_type_statut, cd_sig } })

  const vuNationale = lr('VU', 'LRN', 'TERFXFR')
  const vuRegionale = lr('VU', 'LRR', 'INSEER32')

  it('un filtre « toutes portées » retient les deux (comportement d’avant la story)', () => {
    expect(statutFilterPasses(vuNationale, ['VU'], [])).toBe(true)
    expect(statutFilterPasses(vuRegionale, ['VU'], [])).toBe(true)
  })

  it('un filtre qui NOMME sa portée ne retient qu’elle', () => {
    expect(statutFilterPasses(vuNationale, ['LRN|TERFXFR|VU'], [])).toBe(true)
    expect(statutFilterPasses(vuRegionale, ['LRN|TERFXFR|VU'], [])).toBe(false)
  })

  it('une ligne classée SANS portée (feed antérieur) n’est retenue que « toutes portées »', () => {
    const sansPortee = classed({ lr: { code: 'VU', label: 'x', type: 'LR', color: '#000' } })
    expect(statutFilterPasses(sansPortee, ['VU'], [])).toBe(true)
    expect(statutFilterPasses(sansPortee, ['LRN|TERFXFR|VU'], [])).toBe(false)
  })

  it('la sentinelle « sans statut LR » retient exactement les espèces non évaluées', () => {
    expect(statutFilterPasses(classed({}), ['aucun'], [])).toBe(true)
    expect(statutFilterPasses(vuNationale, ['aucun'], [])).toBe(false)
  })

  it('AND inter-axes préservé avec une clé portée', () => {
    const vuProt = classed({
      lr: { code: 'VU', label: 'x', type: 'LR', color: '#000', cd_type_statut: 'LRN', cd_sig: 'TERFXFR' },
      protection: { code: 'Art2', label: 'x', type: 'PN' },
    })
    expect(statutFilterPasses(vuProt, ['LRN|TERFXFR|VU'], ['protege'])).toBe(true)
    expect(statutFilterPasses(vuProt, ['LRR|INSEER32|VU'], ['protege'])).toBe(false)
  })
})

describe('resolveStatutFilterCdRefs — résolution serveur (D-B)', () => {
  it('périmètre → statuts → set passant (LR=VU)', async () => {
    mockQuery
      // 1) périmètre cd_ref distincts
      .mockResolvedValueOnce({ rows: [{ cd_ref: 100 }, { cd_ref: 200 }, { cd_ref: 300 }] } as never)
      // 2) statuts BDC : 100=VU (passe), 200=EN (rejet), 300 sans statut LR (rejet)
      .mockResolvedValueOnce({
        rows: [
          { cd_ref: 100, cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
          { cd_ref: 200, cd_type_statut: 'LRN', code_statut: 'EN', label_statut: 'x', cd_sig: null, lb_type_statut: 'LR', regroupement_type: 'Liste rouge' },
        ],
      } as never)

    const result = await resolveStatutFilterCdRefs({
      vm: 'web.observatoire_commune',
      whereCol: 'famille',
      whereParam: 'Paridae',
      listeRouge: ['VU'],
      statutRegl: [],
      regionRef: [],
    })
    expect(result).toEqual([100])
    // périmètre query reçoit whereParam en $1
    expect(mockQuery.mock.calls[0][1]).toEqual(['Paridae'])
    // statuts query reçoit le set candidat
    expect(mockQuery.mock.calls[1][1]).toEqual([[100, 200, 300]])
  })

  it('périmètre vide → [] sans 2ᵉ requête', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    const result = await resolveStatutFilterCdRefs({
      vm: 'web.observatoire_commune',
      whereCol: 'cd_ref',
      whereParam: 60630,
      listeRouge: ['VU'],
      statutRegl: [],
      regionRef: [],
    })
    expect(result).toEqual([])
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('filterOpts temporel propagé à la requête périmètre', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [] } as never)
    await resolveStatutFilterCdRefs({
      vm: 'web.observatoire_commune',
      whereCol: 'famille',
      whereParam: 'Paridae',
      listeRouge: ['VU'],
      statutRegl: [],
      regionRef: [],
      filterOpts: { filters: { mois: [5], anneeMin: null, anneeMax: null, annees: [], lieu: null, listeRouge: [], statutRegl: [], taxo: null, taxoCol: null, groupe: [], sousEspeces: false }, lieu: null },
    })
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('mois_obs = ANY($2::int[])')
    expect(params).toEqual(['Paridae', [5]])
  })
})
