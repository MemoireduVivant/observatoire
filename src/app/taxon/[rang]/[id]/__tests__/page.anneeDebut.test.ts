// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Story backlog-admin-03 (AC2, AC3) — miroir de la fiche espèce : l'année de début de la fiche
// taxon supra est lue dans la configuration EFFECTIVE (porte unique `getAdminConfigForRequest`),
// donc un `?preview=` qui règle `features.default_year_start` pré-remplit le filtre.

vi.mock('next/navigation', () => ({ notFound: vi.fn(() => 'NOT_FOUND'), redirect: vi.fn() }))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Map<string, string>()) }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

const getTaxonIdentite = vi.fn()
vi.mock('@/lib/especeServerData', () => ({
  getTaxonIdentite: (...a: unknown[]) => getTaxonIdentite(...a),
}))

// Module d'origine étendu : depuis la story `backlog-sommaire-10`, la page résout `layout_config`, dont le
// noyau lit `TAXON_RANGS_SUPRA`.
vi.mock('@/lib/taxonRang', async (orig) => ({
  ...(await orig<typeof import('@/lib/taxonRang')>()),
  isTaxonRangSupra: (r: string) => ['phylum', 'classe', 'ordre', 'famille', 'regne'].includes(r),
  RANG_LIBELLE: { ordre: 'Ordre', famille: 'Famille', classe: 'Classe', phylum: 'Phylum', regne: 'Règne' },
}))

vi.mock('@/lib/validateCdRef', () => ({
  parseCdRef: (s: string) => {
    const n = parseInt(s, 10)
    return isNaN(n) || n <= 0 ? null : n
  },
}))

const getAdminConfigForRequest = vi.fn()
vi.mock('@/lib/adminConfigEffective', () => ({
  getAdminConfigForRequest: () => getAdminConfigForRequest(),
  getMondesPrevisualises: async () => ({ appMode: null, defaultWorld: null }),
}))

vi.mock('@/lib/appMode', () => ({ assertMondeActif: vi.fn() }))
vi.mock('@/lib/parseFromHref', () => ({ parseFromHref: vi.fn(() => null) }))
vi.mock('@/lib/fiches/annoncerRonde1', () => ({ annoncerRonde1Taxon: vi.fn(async () => {}) }))
vi.mock('@/lib/betaFeatures', () => ({ resolveBetaFeatures: vi.fn(async () => ({})) }))
vi.mock('@/lib/statInfo', () => ({ getStatInfoOverrides: vi.fn(async () => ({ fiche: {} })) }))
vi.mock('../TaxonPageClientLoader', () => ({ default: function TaxonPageClientLoader() { return null } }))

import TaxonPage from '../page'

function configAvecFeatures(features: Record<string, unknown>) {
  return {
    seo: { title: 'Mon Observatoire' },
    visu_config: {},
    share_config: {},
    features: { show_incomplete_year: false, ...features },
  }
}

async function defaultYearStartRendu(): Promise<unknown> {
  const el = await TaxonPage({
    params: Promise.resolve({ rang: 'ordre', id: '2001' }),
    searchParams: Promise.resolve({}),
  })
  return (el as { props: { defaultYearStart: unknown } }).props.defaultYearStart
}

beforeEach(() => {
  getTaxonIdentite.mockReset()
  getAdminConfigForRequest.mockReset()
  getTaxonIdentite.mockResolvedValue({ lbNom: 'Charadriiformes', cdRef: 2001 })
})

describe('fiche taxon : année de début lue dans la configuration effective', () => {
  it('AC3 — un preview portant default_year_start = 2015 arrive à la fiche', async () => {
    getAdminConfigForRequest.mockResolvedValue(configAvecFeatures({ default_year_start: 2015 }))
    expect(await defaultYearStartRendu()).toBe(2015)
  })

  it('AC2 — sans preview, la valeur du tenant passe inchangée', async () => {
    getAdminConfigForRequest.mockResolvedValue(configAvecFeatures({ default_year_start: 2010 }))
    expect(await defaultYearStartRendu()).toBe(2010)
  })

  it('AC2 — clé absente → null', async () => {
    getAdminConfigForRequest.mockResolvedValue(configAvecFeatures({}))
    expect(await defaultYearStartRendu()).toBeNull()
  })

  it('AC2 — valeur illisible → null', async () => {
    getAdminConfigForRequest.mockResolvedValue(configAvecFeatures({ default_year_start: 1850 }))
    expect(await defaultYearStartRendu()).toBeNull()
  })
})
