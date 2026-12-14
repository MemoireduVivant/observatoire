// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-10-bascule-lecteurs-fiches` (AC1, AC9) : la page de la fiche espèce passe à
 * son client le monde `espece` RÉSOLU depuis la configuration de la requête
 * (`getAdminConfigForRequest`), preview du bac à sable compris. Miroir de `page.layoutTerritoire.test.ts`.
 *
 * ⚠️ C'est la PORTE qu'on simule : sous preview, elle rend la configuration fusionnée.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('next/navigation', () => ({ notFound: vi.fn(() => 'NOT_FOUND'), redirect: vi.fn() }))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Map<string, string>()) }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/lib/especeServerData', () => ({
  getEspeceIdentite: vi.fn(async () => ({ nomVern: 'Cigogne blanche', nomValide: 'Ciconia ciconia', cdRef: 10001 })),
}))
const getAdminConfigForRequest = vi.fn()
vi.mock('@/lib/adminConfigEffective', () => ({
  getAdminConfigForRequest: () => getAdminConfigForRequest(),
  getMondesPrevisualises: async () => ({ appMode: null, defaultWorld: null }),
}))
vi.mock('@/lib/appMode', () => ({ assertMondeActif: vi.fn() }))
vi.mock('@/lib/fiches/annoncerRonde1', () => ({ annoncerRonde1Espece: vi.fn(async () => {}) }))
vi.mock('@/lib/betaFeatures', async (orig) => ({
  ...(await orig<typeof import('@/lib/betaFeatures')>()),
  resolveBetaFeatures: vi.fn(async () => ({})),
}))
vi.mock('@/lib/statInfo', () => ({ getStatInfoOverrides: vi.fn(async () => ({ fiche: {} })) }))
vi.mock('../EspecePageClientLoader', () => ({ default: function EspecePageClientLoader() { return null } }))

import EspecePage from '../page'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import { aplatirMonde, type LayoutMondePublic } from '@/lib/layoutConfig'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'
import { VISU_CONFIG_BAS_BIODIVHDF_2026_10_18 } from '@/test/visuConfigBasBiodivhdf'

const LAYOUT_APERCU = {
  version: 1,
  mondes: {
    espece: {
      blocs: [
        { type: 'section', id: 'sec-apercu01', titre: 'Statuts', blocs: [{ type: 'stat', cle: 'fiche.statutsDetail' }] },
        { type: 'stat', cle: 'calendarObs' },
      ],
    },
  },
} as const

const config = (surcharge: Record<string, unknown> = {}) => ({ ...DEFAULT_ADMIN_CONFIG, ...surcharge })

async function propLayout(): Promise<LayoutMondePublic<'espece'>> {
  const el = await EspecePage({ params: Promise.resolve({ cd_ref: '10001' }), searchParams: Promise.resolve({}) })
  return (el as { props: { layoutEspece: LayoutMondePublic<'espece'> } }).props.layoutEspece
}

beforeEach(() => getAdminConfigForRequest.mockReset())

describe('fiche espèce : `layoutEspece` résolu sur la configuration de la requête', () => {
  it('sans ligne : la dérivation historique de `visu_config.order.fiche`', async () => {
    getAdminConfigForRequest.mockResolvedValue(config({ visu_config: VISU_CONFIG_BAS_BIODIVHDF_2026_10_18 }))
    const derive = await propLayout()
    expect(derive.origine).toBe('derivee')
    expect(aplatirMonde(derive)).toEqual(ordreHistoriqueFiche(VISU_CONFIG_BAS_BIODIVHDF_2026_10_18))
  })

  it('une configuration prévisualisée portant `layout_config` change la prop', async () => {
    getAdminConfigForRequest.mockResolvedValue(config({ layout_config: LAYOUT_APERCU }))
    const apercu = await propLayout()
    expect(apercu.origine).toBe('reglee')
    expect(aplatirMonde(apercu).slice(0, 2)).toEqual(['fiche.statutsDetail', 'calendarObs'])
  })

  it('seule la projection publique descend (ni `ajoutees`, ni `inconnus`)', async () => {
    getAdminConfigForRequest.mockResolvedValue(config({ layout_config: LAYOUT_APERCU }))
    expect(Object.keys(await propLayout()).sort()).toEqual(['blocs', 'origine', 'presentation'])
  })
})
