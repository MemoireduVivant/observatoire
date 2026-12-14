// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Story 12-4 (T3) — generateMetadata fiche taxon supra : résolution seo.espece
// avec fallback champ par champ sur seo (titre jamais vide, INV-E rétrocompat).

vi.mock('next/navigation', () => ({ notFound: vi.fn() }))

const getTaxonIdentite = vi.fn()
vi.mock('@/lib/especeServerData', () => ({
  getTaxonIdentite: (...a: unknown[]) => getTaxonIdentite(...a),
}))

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Map<string, string>()),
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

// Story BAS-1 — la page lit désormais la configuration par la PORTE UNIQUE
// (`getAdminConfigForRequest`, @/lib/adminConfigEffective). C'est ELLE qu'il faut mocker :
// mocker `@/lib/adminConfig` laisserait passer la vraie porte, donc la vraie fermeture
// `pool`, dans un test de métadonnées.
const getAdminConfigCached = vi.fn()
vi.mock('@/lib/adminConfigEffective', () => ({
  getAdminConfigForRequest: () => getAdminConfigCached(),
}))

vi.mock('@/lib/appMode', () => ({ assertMondeActif: vi.fn() }))
vi.mock('@/lib/parseFromHref', () => ({ parseFromHref: vi.fn(() => null) }))

import { generateMetadata } from '../page'

const IDENTITE = { lbNom: 'Charadriiformes', cdRef: 2001 }

const SEO_TERRITOIRE = {
  title: 'Mon Observatoire',
  subtitle: 'Naturaliste',
  description: '',
  og_title: '',
  og_description: '',
  og_url: '',
  lang: 'fr',
  robots: 'noindex',
}

function makeConfig(seoOverride = {}) {
  return {
    seo: { ...SEO_TERRITOIRE, ...seoOverride },
    og_image: { data: '' },
    favicon: { data: '' },
    territories_config: [],
    region_ref: { cd_sig: [] },
    visu_config: {},
    features: { default_year_start: null },
  }
}

beforeEach(() => {
  getTaxonIdentite.mockReset()
  getAdminConfigCached.mockReset()
})

describe('generateMetadata /taxon/[rang]/[id] — fallback seo.espece (story 12-4, AC2)', () => {
  it('utilise seo.title comme suffixe quand seo.espece absent (INV-E — rétrocompat)', async () => {
    getTaxonIdentite.mockResolvedValue(IDENTITE)
    getAdminConfigCached.mockResolvedValue(makeConfig())

    const meta = await generateMetadata({ params: Promise.resolve({ rang: 'ordre', id: '2001' }), searchParams: Promise.resolve({}) })

    expect((meta as { title: string }).title).toBe('Charadriiformes — Ordre — Mon Observatoire')
  })

  it('utilise seo.espece.title quand présent', async () => {
    getTaxonIdentite.mockResolvedValue(IDENTITE)
    getAdminConfigCached.mockResolvedValue(
      makeConfig({ espece: { title: 'Catalogue espèces', subtitle: '' } })
    )

    const meta = await generateMetadata({ params: Promise.resolve({ rang: 'ordre', id: '2001' }), searchParams: Promise.resolve({}) })

    expect((meta as { title: string }).title).toBe('Charadriiformes — Ordre — Catalogue espèces')
  })

  it('retombe sur seo.title quand seo.espece.title vide', async () => {
    getTaxonIdentite.mockResolvedValue(IDENTITE)
    getAdminConfigCached.mockResolvedValue(
      makeConfig({ espece: { title: '', subtitle: '' } })
    )

    const meta = await generateMetadata({ params: Promise.resolve({ rang: 'ordre', id: '2001' }), searchParams: Promise.resolve({}) })

    expect((meta as { title: string }).title).toBe('Charadriiformes — Ordre — Mon Observatoire')
  })

  it('retourne titre erreur pour un rang non supra', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ rang: 'genre', id: '2001' }), searchParams: Promise.resolve({}) })
    expect((meta as { title: string }).title).toBe('Taxon introuvable — Observatoire')
  })

  it('retourne titre erreur quand identite introuvable', async () => {
    getTaxonIdentite.mockResolvedValue(null)
    getAdminConfigCached.mockResolvedValue(makeConfig())

    const meta = await generateMetadata({ params: Promise.resolve({ rang: 'ordre', id: '2001' }), searchParams: Promise.resolve({}) })
    expect((meta as { title: string }).title).toBe('Taxon introuvable — Observatoire')
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1) : le `<title>` dit le nom français du H1 ; la description
 * porte le français puis le latin, le latin seul sans nom français.
 */
describe('generateMetadata /taxon/[rang]/[id] — nom français (backlog-noms-fr)', () => {
  it('Aves : « Oiseaux — Classe — … », description « Fiche classe : Oiseaux, Aves (…) »', async () => {
    getTaxonIdentite.mockResolvedValue({ lbNom: 'Aves', cdRef: 185961 })
    getAdminConfigCached.mockResolvedValue(makeConfig())
    const meta = (await generateMetadata({ params: Promise.resolve({ rang: 'classe', id: '185961' }), searchParams: Promise.resolve({}) })) as { title: string; description: string }
    expect(meta.title).toBe('Oiseaux — Classe — Mon Observatoire')
    expect(meta.description).toBe('Fiche classe : Oiseaux, Aves (cd_ref 185961)')
  })

  it('famille absente du fichier : le latin seul, une fois', async () => {
    getTaxonIdentite.mockResolvedValue({ lbNom: 'Succineidae', cdRef: 999 })
    getAdminConfigCached.mockResolvedValue(makeConfig())
    const meta = (await generateMetadata({ params: Promise.resolve({ rang: 'famille', id: '999' }), searchParams: Promise.resolve({}) })) as { title: string; description: string }
    expect(meta.title).toBe('Succineidae — Famille — Mon Observatoire')
    expect(meta.description).toBe('Fiche famille : Succineidae (cd_ref 999)')
  })
})
