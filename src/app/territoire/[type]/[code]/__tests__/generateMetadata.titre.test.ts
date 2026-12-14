// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-instances-gbif-5a-bloc-provenance`, AC11 (D-5a-7) — le titre d'onglet d'une page
 * territoire porte le nom de l'observatoire DU TENANT, jamais « Observatoire Geonature GON ».
 *
 * La garde de dépôt (aucun « GON » dans un `generateMetadata` de `src/app/**`) vit dans
 * `src/lib/__tests__/provenanceCablage.test.ts` ; ce fichier prouve le COMPORTEMENT.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const getAdminConfigForRequest = vi.fn()
vi.mock('@/lib/adminConfigEffective', () => ({
  getAdminConfigForRequest: () => getAdminConfigForRequest(),
}))
vi.mock('../TerritoirePageClientLoader', () => ({ default: () => null }))
// Story backlog-territoires-5 (D5-8) : la liste des types, sans base ; `m5` est un type générique.
vi.mock('@/lib/territoireConfigServeur', async () => {
  const { resolveTypesTerritoire } = await import('@/lib/typesTerritoire')
  const m5 = { id_type: 'm5', code_source: 'M5', libelle: 'Mailles 5×5 km', libelle_singulier: 'Maille 5×5 km', famille: 'grille' as const, construit: true, a_des_observations: true, zones_servies: 40 }
  return { getTypesTerritoire: async () => resolveTypesTerritoire({ registre: [m5], accueilHistoriques: null, stocke: [] }) }
})

import { generateMetadata } from '../page'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'

const params = (type: string, code: string) =>
  ({ params: Promise.resolve({ type, code }), searchParams: Promise.resolve({}) }) as never

beforeEach(() => getAdminConfigForRequest.mockReset())

describe('generateMetadata /territoire/[type]/[code] — AC11', () => {
  it('rend le nom de l’observatoire du tenant', async () => {
    getAdminConfigForRequest.mockResolvedValue({ seo: { title: 'Atlas du PNR Livradois-Forez' } })
    const m = await generateMetadata(params('com', '63001'))
    expect(String(m.title)).toMatch(/ 63001 - Atlas du PNR Livradois-Forez$/)
  })

  it('⛔ ne nomme JAMAIS le GON ni « Geonature »', async () => {
    getAdminConfigForRequest.mockResolvedValue({ seo: { title: 'Atlas herpéto' } })
    const m = await generateMetadata(params('com', '63001'))
    expect(String(m.title)).not.toMatch(/GON|Geonature/)
  })

  it('repli NEUTRE quand le tenant n’a pas de titre (absent ou blanc)', async () => {
    getAdminConfigForRequest.mockResolvedValue({ seo: { title: '  ' } })
    expect(String((await generateMetadata(params('com', '63001'))).title)).toMatch(
      new RegExp(` - ${GENERIC_PRODUCT_NAME}$`),
    )
    getAdminConfigForRequest.mockResolvedValue({})
    expect(String((await generateMetadata(params('com', '63001'))).title)).toMatch(
      new RegExp(` - ${GENERIC_PRODUCT_NAME}$`),
    )
  })

  it('type générique : le libellé singulier du registre, jamais l’identifiant (story backlog-territoires-5)', async () => {
    getAdminConfigForRequest.mockResolvedValue({ seo: { title: 'Atlas' }, territories_config: [] })
    const m = await generateMetadata(params('m5', 'E065N650'))
    expect(String(m.title)).toBe('Maille 5×5 km E065N650 - Atlas')
  })
})
