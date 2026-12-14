// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Story backlog-admin-03 (AC2, AC3) — l'année de début de la fiche espèce est lue dans la
// configuration EFFECTIVE, celle que la page tient déjà de la porte unique
// (`getAdminConfigForRequest`). Un `?preview=` qui règle `features.default_year_start` pré-remplit
// donc le filtre de la fiche, comme il le fait déjà sur les pages territoire.
// ⚠️ C'est la PORTE qu'on mocke : sous preview, elle rend la configuration fusionnée ; le test
// vérifie que la page ne va pas chercher l'année ailleurs.

vi.mock('next/navigation', () => ({ notFound: vi.fn(() => 'NOT_FOUND'), redirect: vi.fn() }))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Map<string, string>()) }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

const getEspeceIdentite = vi.fn()
vi.mock('@/lib/especeServerData', () => ({
  getEspeceIdentite: (...a: unknown[]) => getEspeceIdentite(...a),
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
vi.mock('@/lib/fiches/annoncerRonde1', () => ({ annoncerRonde1Espece: vi.fn(async () => {}) }))
vi.mock('@/lib/betaFeatures', () => ({ resolveBetaFeatures: vi.fn(async () => ({})) }))
vi.mock('@/lib/statInfo', () => ({ getStatInfoOverrides: vi.fn(async () => ({ fiche: {} })) }))
vi.mock('../EspecePageClientLoader', () => ({ default: function EspecePageClientLoader() { return null } }))

import EspecePage from '../page'

function configAvecFeatures(features: Record<string, unknown>) {
  return {
    seo: { title: 'Mon Observatoire' },
    region_ref: { cd_sig: [] },
    visu_config: {},
    share_config: {},
    features: { show_incomplete_year: false, ...features },
  }
}

async function defaultYearStartRendu(): Promise<unknown> {
  const el = await EspecePage({
    params: Promise.resolve({ cd_ref: '10001' }),
    searchParams: Promise.resolve({}),
  })
  return (el as { props: { defaultYearStart: unknown } }).props.defaultYearStart
}

beforeEach(() => {
  getEspeceIdentite.mockReset()
  getAdminConfigForRequest.mockReset()
  getEspeceIdentite.mockResolvedValue({ nomVern: 'Cigogne blanche', nomValide: 'Ciconia ciconia', cdRef: 10001 })
})

describe('fiche espèce : année de début lue dans la configuration effective', () => {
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
    getAdminConfigForRequest.mockResolvedValue(configAvecFeatures({ default_year_start: '2015' }))
    expect(await defaultYearStartRendu()).toBeNull()
  })
})
