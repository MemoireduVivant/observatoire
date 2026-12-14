// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-lr-region-ref-liste-complete` (T1, AC3, AC8, AC9) : les Listes rouges régionales
 * que TaxRef porte et que la base n'a pas activées, montrées grisées par la carte « Listes rouges ».
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const query = vi.fn()
vi.mock('@/lib/db', () => ({ default: { query: (...a: unknown[]) => query(...a) } }))

import { getRegionsLrNonActivees, getRegionsLrPresentes } from '@/lib/regionRefInventaire'

beforeEach(() => query.mockReset())

describe('getRegionsLrNonActivees', () => {
  it('lit toutes les LRR de TaxRef, moins celles que porte v_bdc_status, comptées en cd_ref', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    await getRegionsLrNonActivees()
    const sql = query.mock.calls[0][0] as string
    expect(sql).toMatch(/FROM taxonomie\.bdc_statut_text t/)
    // Quel que soit `enable` : aucun filtre sur la colonne.
    expect(sql).not.toMatch(/enable/)
    expect(sql).toMatch(/NOT EXISTS \(SELECT 1 FROM taxonomie\.v_bdc_status v/)
    expect(sql).toMatch(/count\(DISTINCT st\.cd_ref\)/)
    expect(sql).toMatch(/bdc_statut_taxons/)
  })

  it('normalise les lignes comme l’inventaire des activées', async () => {
    query.mockResolvedValueOnce({
      rows: [
        { cd_sig: 'INSEER53', nom: ' Bretagne ', niveau: 'Région', nb_taxons: '1800' },
        { cd_sig: 'INSEER99', nom: null, niveau: '  ', nb_taxons: 0 },
      ],
    })
    expect(await getRegionsLrNonActivees()).toEqual([
      { cd_sig: 'INSEER53', nom: 'Bretagne', niveau: 'Région', nbTaxons: 1800 },
      { cd_sig: 'INSEER99', nom: null, niveau: null, nbTaxons: 0 },
    ])
  })

  it('base illisible : null, journalisé', async () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    query.mockRejectedValueOnce(Object.assign(new Error('absente'), { code: '42P01' }))
    expect(await getRegionsLrNonActivees()).toBeNull()
    expect(erreur).toHaveBeenCalled()
    erreur.mockRestore()
  })
})

describe('getRegionsLrPresentes (AC9 : inchangée)', () => {
  it('lit toujours v_bdc_status et le nom d’un texte activé', async () => {
    query.mockResolvedValueOnce({ rows: [{ cd_sig: 'INSEER32', nom: 'Hauts-de-France', niveau: 'Région', nb_taxons: 2664 }] })
    expect(await getRegionsLrPresentes()).toEqual([
      { cd_sig: 'INSEER32', nom: 'Hauts-de-France', niveau: 'Région', nbTaxons: 2664 },
    ])
    const sql = query.mock.calls[0][0] as string
    expect(sql).toMatch(/FROM taxonomie\.v_bdc_status v/)
    expect(sql).toMatch(/t\.enable = true/)
  })
})
