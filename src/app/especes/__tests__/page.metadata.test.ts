// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// AC4 (Story 10-3) — generateMetadata `/especes` : lecture `seo.espece` avec
// fallback champ par champ sur `seo` (titre JAMAIS vide).
//
// On mocke getAdminConfigCached (pas de DB) + next/headers (pas de requête réelle).
// `mockHeadersMap` est mutable (vi.hoisted) pour piloter la présence du header `host`
// selon le cas testé (AC-T2 — derivedBaseUrl robuste quand le host est strippé).
const { mockHeadersMap } = vi.hoisted(() => ({
  mockHeadersMap: { current: new Map<string, string>([['host', 'obs.example']]) },
}))
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => mockHeadersMap.current as never),
}))

const getAdminConfigCached = vi.fn()
vi.mock('@/lib/adminConfig', () => ({
  getAdminConfigCached: () => getAdminConfigCached(),
}))

import { generateMetadata } from '../page'

type SeoBlock = {
  title: string
  subtitle: string
  description: string
  og_title: string
  og_description: string
  og_url: string
  lang: string
  robots: string
  espece?: {
    title: string
    subtitle: string
    description?: string
    og_title?: string
    og_description?: string
  }
}

function makeConfig(seo: SeoBlock) {
  return {
    seo,
    og_image: { data: '' },
    favicon: { data: '' },
  }
}

const SEO_TERRITOIRE: SeoBlock = {
  title: 'Observatoire Territoire',
  subtitle: 'Sous-titre territoire',
  description: 'Description territoire',
  og_title: 'OG Territoire',
  og_description: 'OG desc territoire',
  og_url: 'https://obs.example',
  lang: 'fr',
  robots: 'index',
}

describe('generateMetadata /especes (AC4 — fallback seo.espece → seo)', () => {
  beforeEach(() => {
    getAdminConfigCached.mockReset()
    // Restaurer le header `host` par défaut entre chaque test (AC-T2 le retire).
    mockHeadersMap.current = new Map<string, string>([['host', 'obs.example']])
  })

  it('utilise le bloc seo.espece quand présent', async () => {
    getAdminConfigCached.mockResolvedValue(
      makeConfig({
        ...SEO_TERRITOIRE,
        espece: {
          title: 'Catalogue des espèces',
          subtitle: 'Sous-titre espèce',
          description: 'Description espèce',
          og_title: 'OG Espèce',
          og_description: 'OG desc espèce',
        },
      })
    )

    const meta = await generateMetadata()

    expect(meta.title).toBe('Catalogue des espèces : Sous-titre espèce')
    expect(meta.description).toBe('Description espèce')
    // Story backlog-admin-33 (AC2, D3) : og:title et og:description valent le titre et la
    // description de la page ; `og_title` et `og_description` hérités ne sont plus lus.
    expect((meta.openGraph as { title?: string }).title).toBe('Catalogue des espèces')
    expect((meta.openGraph as { description?: string }).description).toBe('Description espèce')
  })

  it('retombe sur le bloc territoire quand seo.espece est absent — titre jamais vide', async () => {
    getAdminConfigCached.mockResolvedValue(makeConfig({ ...SEO_TERRITOIRE }))

    const meta = await generateMetadata()

    expect(meta.title).toBe('Observatoire Territoire : Sous-titre territoire')
    expect(meta.title).toBeTruthy()
    expect(meta.description).toBe('Description territoire')
    expect((meta.openGraph as { title?: string }).title).toBe('Observatoire Territoire')
  })

  it('fallback champ par champ : og:title = titre Espèces, og:description = description territoire', async () => {
    getAdminConfigCached.mockResolvedValue(
      makeConfig({
        ...SEO_TERRITOIRE,
        espece: { title: 'Espèces', subtitle: 'cat.' },
      })
    )

    const meta = await generateMetadata()

    expect(meta.title).toBe('Espèces : cat.')
    expect((meta.openGraph as { title?: string }).title).toBe('Espèces')
    // description espèce absente → fallback seo.description territoire
    expect(meta.description).toBe('Description territoire')
    expect((meta.openGraph as { description?: string }).description).toBe('Description territoire')
  })

  it('robots hérité du bloc territoire (pas de surcharge espèce)', async () => {
    getAdminConfigCached.mockResolvedValue(
      makeConfig({ ...SEO_TERRITOIRE, robots: 'noindex', espece: { title: 'E', subtitle: 'S' } })
    )

    const meta = await generateMetadata()

    expect(meta.robots).toEqual({ index: false, follow: false })
  })
})

describe('generateMetadata /especes (backlog-admin-33, AC3 : plus d’og:url)', () => {
  beforeEach(() => {
    getAdminConfigCached.mockReset()
  })
  afterEach(() => {
    mockHeadersMap.current = new Map<string, string>([['host', 'obs.example']])
  })

  it('aucune og:url, même quand la ligne en porte une (chaque réseau prend l’adresse partagée)', async () => {
    getAdminConfigCached.mockResolvedValue(makeConfig({ ...SEO_TERRITOIRE }))
    const meta = await generateMetadata()
    expect((meta.openGraph as { url?: string }).url).toBeUndefined()
  })
})

describe('generateMetadata /especes (backlog-admin-33, AC1 : image de partage)', () => {
  let savedBaseUrl: string | undefined

  beforeEach(() => {
    getAdminConfigCached.mockReset()
    savedBaseUrl = process.env.NEXT_PUBLIC_BASE_URL
    delete process.env.NEXT_PUBLIC_BASE_URL
  })

  afterEach(() => {
    if (savedBaseUrl === undefined) delete process.env.NEXT_PUBLIC_BASE_URL
    else process.env.NEXT_PUBLIC_BASE_URL = savedBaseUrl
    mockHeadersMap.current = new Map<string, string>([['host', 'obs.example']])
  })

  const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8]).toString('base64')}`

  it('une image envoyée par l’admin (data URI) est publiée par la route', async () => {
    getAdminConfigCached.mockResolvedValue({ ...makeConfig({ ...SEO_TERRITOIRE }), og_image: { data: JPEG } })
    const images = (await generateMetadata()).openGraph?.images as { url: string }[]
    expect(images).toHaveLength(1)
    expect(images[0].url).toMatch(/^https:\/\/obs\.example\/api\/og-image\/\?v=[0-9a-f]{12}$/)
  })

  it('host absent + NEXT_PUBLIC_BASE_URL absent : aucune image (jamais une URL "https://")', async () => {
    mockHeadersMap.current = new Map<string, string>()
    getAdminConfigCached.mockResolvedValue({ ...makeConfig({ ...SEO_TERRITOIRE }), og_image: { data: JPEG } })
    expect((await generateMetadata()).openGraph?.images).toEqual([])
  })
})
