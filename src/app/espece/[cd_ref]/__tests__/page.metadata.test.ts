// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Story 12-4 (T3) — generateMetadata fiche espèce : résolution seo.espece avec
// fallback champ par champ sur seo (titre jamais vide, INV-E rétrocompat).

vi.mock('next/navigation', () => ({ notFound: vi.fn() }))

const getEspeceIdentite = vi.fn()
vi.mock('@/lib/especeServerData', () => ({
  getEspeceIdentite: (...a: unknown[]) => getEspeceIdentite(...a),
}))

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Map<string, string>()),
}))

vi.mock('@/lib/validateCdRef', () => ({
  parseCdRef: (s: string) => {
    const n = parseInt(s, 10)
    return isNaN(n) || n <= 0 ? null : n
  },
}))

const getAdminConfigCached = vi.fn()
vi.mock('@/lib/adminConfig', () => ({
  getAdminConfigCached: () => getAdminConfigCached(),
}))

vi.mock('@/lib/appMode', () => ({ assertMondeActif: vi.fn() }))

import { generateMetadata } from '../page'

const IDENTITE = { nomVern: 'Cigogne blanche', nomValide: 'Ciconia ciconia', cdRef: 10001 }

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
  getEspeceIdentite.mockReset()
  getAdminConfigCached.mockReset()
})

describe('generateMetadata /espece/[cd_ref] — fallback seo.espece (story 12-4, AC2)', () => {
  it('utilise seo.title comme suffixe quand seo.espece absent (INV-E — rétrocompat)', async () => {
    getEspeceIdentite.mockResolvedValue(IDENTITE)
    getAdminConfigCached.mockResolvedValue(makeConfig())

    const meta = await generateMetadata({ params: Promise.resolve({ cd_ref: '10001' }), searchParams: Promise.resolve({}) })

    expect((meta as { title: string }).title).toBe('Cigogne blanche — Mon Observatoire')
  })

  it('utilise seo.espece.title comme suffixe quand présent et non vide', async () => {
    getEspeceIdentite.mockResolvedValue(IDENTITE)
    getAdminConfigCached.mockResolvedValue(
      makeConfig({ espece: { title: 'Catalogue espèces', subtitle: '' } })
    )

    const meta = await generateMetadata({ params: Promise.resolve({ cd_ref: '10001' }), searchParams: Promise.resolve({}) })

    expect((meta as { title: string }).title).toBe('Cigogne blanche — Catalogue espèces')
  })

  it('retombe sur seo.title quand seo.espece.title est vide', async () => {
    getEspeceIdentite.mockResolvedValue(IDENTITE)
    getAdminConfigCached.mockResolvedValue(
      makeConfig({ espece: { title: '', subtitle: '' } })
    )

    const meta = await generateMetadata({ params: Promise.resolve({ cd_ref: '10001' }), searchParams: Promise.resolve({}) })

    expect((meta as { title: string }).title).toBe('Cigogne blanche — Mon Observatoire')
  })

  it('utilise nomValide quand nomVern absent', async () => {
    getEspeceIdentite.mockResolvedValue({ ...IDENTITE, nomVern: '' })
    getAdminConfigCached.mockResolvedValue(makeConfig())

    const meta = await generateMetadata({ params: Promise.resolve({ cd_ref: '10001' }), searchParams: Promise.resolve({}) })

    expect((meta as { title: string }).title).toBe('Ciconia ciconia — Mon Observatoire')
  })

  it('nettoie le nom_vern comme le H1 — le <title> ne rend JAMAIS la liste TaxRef', async () => {
    // Revue `backlog-titre-fiche-nom-vernaculaire` : le H1 affichait « Citron » pendant
    // que l'onglet, `navigator.share` et le référencement portaient encore
    // « Citron (Le), Limon (Le), Piéride du Nerprun (La) ». Deux noms, une page.
    getEspeceIdentite.mockResolvedValue({
      ...IDENTITE,
      nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)',
      nomValide: 'Gonepteryx rhamni',
    })
    getAdminConfigCached.mockResolvedValue(makeConfig())

    const meta = await generateMetadata({ params: Promise.resolve({ cd_ref: '10001' }), searchParams: Promise.resolve({}) })

    expect((meta as { title: string }).title).toBe('Citron — Mon Observatoire')
  })

  it('retombe sur nomValide quand le nom_vern ne contient QU’un article', async () => {
    getEspeceIdentite.mockResolvedValue({ ...IDENTITE, nomVern: '(Le)' })
    getAdminConfigCached.mockResolvedValue(makeConfig())

    const meta = await generateMetadata({ params: Promise.resolve({ cd_ref: '10001' }), searchParams: Promise.resolve({}) })

    expect((meta as { title: string }).title).toBe('Ciconia ciconia — Mon Observatoire')
  })

  it('retourne titre erreur quand cd_ref invalide', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ cd_ref: 'abc' }), searchParams: Promise.resolve({}) })
    expect((meta as { title: string }).title).toBe('Espèce introuvable — Observatoire')
  })

  it('retourne titre erreur quand identite introuvable', async () => {
    getEspeceIdentite.mockResolvedValue(null)
    getAdminConfigCached.mockResolvedValue(makeConfig())

    const meta = await generateMetadata({ params: Promise.resolve({ cd_ref: '10001' }), searchParams: Promise.resolve({}) })
    expect((meta as { title: string }).title).toBe('Espèce introuvable — Observatoire')
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1) : la description SEO porte le nom français puis le
 * latin ; sans nom français, le latin seul, une fois.
 */
describe('generateMetadata /espece/[cd_ref] — description SEO (backlog-noms-fr)', () => {
  it('« Citron » puis *Gonepteryx rhamni*', async () => {
    getEspeceIdentite.mockResolvedValue({
      ...IDENTITE,
      nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)',
      nomValide: 'Gonepteryx rhamni',
    })
    getAdminConfigCached.mockResolvedValue(makeConfig())
    const meta = await generateMetadata({ params: Promise.resolve({ cd_ref: '10001' }), searchParams: Promise.resolve({}) })
    expect((meta as { description: string }).description).toBe(`Fiche espèce : Citron, Gonepteryx rhamni (cd_ref ${IDENTITE.cdRef})`)
  })

  it('sans nom français : le latin seul, une fois', async () => {
    getEspeceIdentite.mockResolvedValue({ ...IDENTITE, nomVern: null, nomValide: 'Xus yus' })
    getAdminConfigCached.mockResolvedValue(makeConfig())
    const meta = await generateMetadata({ params: Promise.resolve({ cd_ref: '10001' }), searchParams: Promise.resolve({}) })
    expect((meta as { description: string }).description).toBe(`Fiche espèce : Xus yus (cd_ref ${IDENTITE.cdRef})`)
  })
})
