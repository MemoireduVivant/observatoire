// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fiche-espece-perimetre-sous-especes` (D9, AC3, AC4) : l'identité d'une fiche espèce
 * dit si le choix « avec ses sous-espèces » existe : une espèce à sous-espèces observées, une espèce
 * sans, une sous-espèce, un catalogue absent.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
// Story `backlog-sensibilite-5a` (B9) : la route décide l'existence par la règle de la page,
// `getEspeceIdentite` (TaxRef, périmètre de règnes, observation diffusée). Doublée ici : la règle
// a ses tests (`especeServerData.test.ts`) et sa preuve sur base (`harnais_routes.ts`, AC4) ; ce
// fichier vérifie la route au-delà de cette porte.
const existence = vi.hoisted(() => ({ getEspeceIdentite: vi.fn() }))
vi.mock('@/lib/especeServerData', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/especeServerData')>()),
  getEspeceIdentite: existence.getEspeceIdentite,
}))
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
}))

import pool from '@/lib/db'
import { GET as getIdentite } from '../[cd_ref]/identite/route'

const mockQuery = vi.mocked(pool.query)
beforeEach(() => {
  mockQuery.mockReset()
  existence.getEspeceIdentite.mockReset()
  existence.getEspeceIdentite.mockResolvedValue({ cdRef: 1, nomValide: 'x', nomVern: null, group2Inpn: null, cdRefAncetres: { regne: null, phylum: null, classe: null, ordre: null, famille: null } })
})

const base = {
  lb_nom: 'Motacilla flava', nom_complet: 'Motacilla flava Linnaeus, 1758', nom_vern: 'Bergeronnette printanière',
  lb_auteur: null, group1_inpn: null, group2_inpn: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata',
  classe: 'Aves', ordre: 'Passeriformes', famille: 'Motacillidae', genre: 'Motacilla',
}

function repond(identite: Record<string, unknown> | 'absent') {
  mockQuery.mockImplementation(async (sql: unknown) => {
    const q = String(sql)
    if (q.includes('v_bdc_status')) return { rows: [] } as never
    if (identite === 'absent' && q.includes('observatoire_especes_catalogue')) {
      throw Object.assign(new Error('relation absente'), { code: '42P01' })
    }
    return { rows: [identite === 'absent' ? { cd_ref: '3741', ...base } : identite] } as never
  })
}

const appel = (cdRef: string) =>
  getIdentite(new Request(`http://localhost/api/especes/${cdRef}/identite`), { params: Promise.resolve({ cd_ref: cdRef }) })

describe('identité : périmètre de la fiche espèce', () => {
  it('une seule requête d’identité, qui porte les deux sous-requêtes du catalogue', async () => {
    repond({ cd_ref: '3741', ...base, pe_cd_ref_sp: 3741, pe_nb_sous_especes: 5 })
    await appel('3741')
    const identite = mockQuery.mock.calls.filter(([sql]) => !String(sql).includes('v_bdc_status'))
    expect(identite).toHaveLength(1)
    expect(String(identite[0][0])).toContain('observatoire_especes_catalogue')
    expect(String(identite[0][0])).toContain('AS pe_nb_sous_especes')
  })

  it('espèce à sous-espèces : choix disponible, colonnes techniques absentes de `identite`', async () => {
    repond({ cd_ref: '3741', ...base, pe_cd_ref_sp: 3741, pe_nb_sous_especes: 5 })
    const body = await (await appel('3741')).json()
    expect(body.perimetre_espece).toEqual({ est_sous_espece: false, cd_ref_sp: 3741, nb_sous_especes: 5 })
    expect(body.identite.pe_cd_ref_sp).toBeUndefined()
    expect(body.identite.pe_nb_sous_especes).toBeUndefined()
  })

  it('espèce sans sous-espèce : 0 (aucun bloc)', async () => {
    repond({ cd_ref: '60630', ...base, pe_cd_ref_sp: 60630, pe_nb_sous_especes: 0 })
    const body = await (await appel('60630')).json()
    expect(body.perimetre_espece.nb_sous_especes).toBe(0)
  })

  it('sous-espèce (D9) : `est_sous_espece`, espèce parente nommée, jamais de sous-espèces', async () => {
    repond({ cd_ref: '3745', ...base, pe_cd_ref_sp: 3741, pe_nb_sous_especes: 0 })
    const body = await (await appel('3745')).json()
    expect(body.perimetre_espece).toEqual({ est_sous_espece: true, cd_ref_sp: 3741, nb_sous_especes: 0 })
  })

  it('taxon hors catalogue : ni sous-espèce ni rattachement inventé (jamais `cd_ref_sp ?? cd_ref`)', async () => {
    repond({ cd_ref: '99999', ...base, pe_cd_ref_sp: null, pe_nb_sous_especes: 0 })
    const body = await (await appel('99999')).json()
    expect(body.perimetre_espece).toEqual({ est_sous_espece: false, cd_ref_sp: null, nb_sous_especes: 0 })
  })

  it('catalogue absent (42P01) : repli sur l’identité historique, `perimetre_espece: null`, jamais un 500', async () => {
    repond('absent')
    const res = await appel('3741')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.perimetre_espece).toBeNull()
    expect(body.identite.lb_nom).toBe('Motacilla flava')
    const derniere = mockQuery.mock.calls.filter(([sql]) => !String(sql).includes('v_bdc_status')).pop()!
    expect(String(derniere[0])).not.toContain('observatoire_especes_catalogue')
  })
})
