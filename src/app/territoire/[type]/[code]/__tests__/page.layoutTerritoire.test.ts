// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-9-bascule-lecteurs-territoire` (AC1, AC5 bis) : les trois pages du monde
 * territoire passent à leur client le monde RÉSOLU depuis la configuration de la requête
 * (`getAdminConfigForRequest`), preview du bac à sable compris.
 *
 * ⚠️ C'est la PORTE qu'on simule : sous preview, elle rend la configuration fusionnée (patron
 * `page.anneeDebut.test.ts`). Que la charge d'aperçu puisse porter `layout_config` est prouvé à part,
 * par le schéma `.strict()` du preview, qui la rejetterait en bloc sans la story 5.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('next/navigation', () => ({ notFound: vi.fn(), redirect: vi.fn() }))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Map<string, string>()) }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

const getAdminConfigForRequest = vi.fn()
vi.mock('@/lib/adminConfigEffective', () => ({
  getAdminConfigForRequest: () => getAdminConfigForRequest(),
  getMondesPrevisualises: async () => ({ appMode: null, defaultWorld: null }),
}))
vi.mock('@/lib/appMode', () => ({ assertMondeActif: vi.fn() }))
vi.mock('@/lib/territoireConfigServeur', () => ({
  getTypesTerritoire: async () => [],
  resolveTerritoireConfig: async () => ({ vm: 'observatoire_commune', codeCol: 'insee' }),
}))
vi.mock('@/lib/statInfo', () => ({ getStatInfoOverrides: vi.fn(async () => ({ territoire: {}, fiche: {} })) }))
vi.mock('@/lib/betaFeatures', async (orig) => ({
  ...(await orig<typeof import('@/lib/betaFeatures')>()),
  resolveBetaFeatures: vi.fn(async () => ({})),
}))
vi.mock('@/lib/nomsListesLr', () => ({ resoudreColonnesLr: vi.fn(async () => []) }))
vi.mock('@/lib/zoneSansObservation', () => ({ lireZoneSansObservation: vi.fn(async () => null) }))
vi.mock('@/lib/siteAccessEtat', () => ({ lireEtatSiteAccess: vi.fn(async () => ({ kind: 'desactivee' })) }))
vi.mock('../TerritoirePageClientLoader', () => ({ default: () => null }))
vi.mock('../comparaison/TerritoireComparisonClientLoader', () => ({ default: () => null }))
vi.mock('@/app/embed/[type]/[code]/[statKey]/EmbedChartClientLoader', () => ({ default: () => null }))

import TerritoirePage from '../page'
import TerritoireComparisonPage from '../comparaison/page'
import EmbedPage from '@/app/embed/[type]/[code]/[statKey]/page'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import { previewAdminConfigSchema } from '@/lib/adminSchemas'
import { aplatirMonde, type LayoutMondePublic } from '@/lib/layoutConfig'

const LAYOUT_APERCU = {
  version: 1,
  mondes: {
    territoire: {
      blocs: [
        { type: 'section', id: 'sec-apercu01', titre: 'Statuts', blocs: [{ type: 'stat', cle: 'listesRouges' }] },
        { type: 'stat', cle: 'groupes' },
      ],
    },
  },
} as const

// `chart_embed` ouvert : sans lui, la page d'intégration s'arrête avant de rendre son client.
const config = (surcharge: Record<string, unknown> = {}) => ({
  ...DEFAULT_ADMIN_CONFIG,
  features: { ...DEFAULT_ADMIN_CONFIG.features, chart_embed: true },
  ...surcharge,
})

const PAGES: [string, () => Promise<unknown>][] = [
  ['territoire', () => TerritoirePage({ params: Promise.resolve({ type: 'com', code: '80021' }), searchParams: Promise.resolve({}) })],
  ['comparaison', () => TerritoireComparisonPage({ params: Promise.resolve({ type: 'com', code: '80021' }) })],
  ['embed', () => EmbedPage({ params: Promise.resolve({ type: 'com', code: '80021', statKey: 'groupes' }) })],
]

const propLayout = async (rendre: () => Promise<unknown>) =>
  ((await rendre()) as { props: { layoutTerritoire: LayoutMondePublic<'territoire'> } }).props.layoutTerritoire

beforeEach(() => getAdminConfigForRequest.mockReset())

describe('AC5 bis, une configuration prévisualisée portant `layout_config` change la prop', () => {
  it('la charge d’aperçu peut porter `layout_config` (schéma `.strict()` du preview)', () => {
    expect(previewAdminConfigSchema.safeParse({ layout_config: LAYOUT_APERCU }).success).toBe(true)
  })

  it.each(PAGES)('%s : sans ligne, la dérivation ; avec la ligne prévisualisée, son ordre', async (_nom, rendre) => {
    getAdminConfigForRequest.mockResolvedValue(config())
    const derive = await propLayout(rendre)
    expect(derive.origine).toBe('derivee')

    getAdminConfigForRequest.mockResolvedValue(config({ layout_config: LAYOUT_APERCU }))
    const apercu = await propLayout(rendre)
    expect(apercu.origine).toBe('reglee')
    expect(aplatirMonde(apercu).slice(0, 2)).toEqual(['listesRouges', 'groupes'])
  })

  it.each(PAGES)('%s : seule la projection publique descend (ni `ajoutees`, ni `inconnus`)', async (_nom, rendre) => {
    getAdminConfigForRequest.mockResolvedValue(config({ layout_config: LAYOUT_APERCU }))
    expect(Object.keys(await propLayout(rendre)).sort()).toEqual(['blocs', 'origine', 'presentation'])
  })
})

// ─── Story backlog-bandeau-1, AC10 : `lateral` descend par l'aperçu, sans lecteur ───

describe('backlog-bandeau-1, AC10 : une charge d’aperçu portant `lateral` descend jusqu’à la prop', () => {
  const LATERAL = {
    version: 1,
    mondes: {
      territoire: {
        ...LAYOUT_APERCU.mondes.territoire,
        presentation: { disposition: 'lateral', section_initiale: 'sec-apercu01', sections_ouvertes: 'une' },
      },
    },
  }

  it('la charge passe le schéma d’aperçu', () => {
    expect(previewAdminConfigSchema.safeParse({ layout_config: LATERAL }).error?.issues ?? []).toEqual([])
  })

  it.each(PAGES)('%s : `presentation` résolue porte lateral, la section initiale et la règle', async (_nom, rendre) => {
    getAdminConfigForRequest.mockResolvedValue(config({ layout_config: LATERAL }))
    const prop = await propLayout(rendre)
    expect(prop.origine).toBe('reglee')
    expect(prop.presentation).toMatchObject({ disposition: 'lateral', section_initiale: 'sec-apercu01', sections_ouvertes: 'une' })
  })
})
