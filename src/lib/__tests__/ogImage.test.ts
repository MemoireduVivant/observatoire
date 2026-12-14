// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-33 (AC1, D1, D2) : l'image de partage envoyée par l'admin est publiée.
 *
 * L'envoi rend une `data:` URI, que les réseaux sociaux ne lisent pas. Avant cette story, la
 * lecture l'écartait : une image envoyée depuis l'écran n'était jamais publiée.
 */
import { describe, it, expect } from 'vitest'
import { decoderImagePartage, empreinteImage, urlImagePartage } from '@/lib/ogImage'

const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64')}`
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')}`
const BASE = 'https://obs.example'

describe('urlImagePartage', () => {
  it('une data URI devient l’URL de la route, avec son empreinte', () => {
    expect(urlImagePartage({ valeur: JPEG, baseUrl: BASE, autorisee: true })).toBe(
      `${BASE}/api/og-image/?v=${empreinteImage(JPEG)}`,
    )
  })

  it('une URL http(s) passe telle quelle', () => {
    const url = 'https://cdn.example/partage.jpg'
    expect(urlImagePartage({ valeur: url, baseUrl: BASE, autorisee: true })).toBe(url)
  })

  it('un chemin relatif est préfixé par l’URL de base', () => {
    expect(urlImagePartage({ valeur: '/assets/og.jpg', baseUrl: BASE, autorisee: true })).toBe(`${BASE}/assets/og.jpg`)
    expect(urlImagePartage({ valeur: 'assets/og.jpg', baseUrl: BASE, autorisee: true })).toBe(`${BASE}/assets/og.jpg`)
  })

  it('sans URL de base, ni data URI ni chemin relatif ne donnent d’image (jamais une URL relative)', () => {
    expect(urlImagePartage({ valeur: JPEG, baseUrl: undefined, autorisee: true })).toBeUndefined()
    expect(urlImagePartage({ valeur: '/assets/og.jpg', baseUrl: undefined, autorisee: true })).toBeUndefined()
  })

  it('barrière activée (autorisee = false) : aucune image, quelle que soit la valeur (D11)', () => {
    for (const valeur of [JPEG, 'https://cdn.example/a.jpg', '/assets/og.jpg']) {
      expect(urlImagePartage({ valeur, baseUrl: BASE, autorisee: false })).toBeUndefined()
    }
  })

  it('valeur vide ou absente : aucune image', () => {
    expect(urlImagePartage({ valeur: '', baseUrl: BASE, autorisee: true })).toBeUndefined()
    expect(urlImagePartage({ valeur: undefined, baseUrl: BASE, autorisee: true })).toBeUndefined()
  })

  it('une data URI que la route ne sert pas (SVG) ne publie pas d’URL morte', () => {
    const svg = `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`
    expect(urlImagePartage({ valeur: svg, baseUrl: BASE, autorisee: true })).toBeUndefined()
  })

  it('une barre oblique finale de l’URL de base ne double pas', () => {
    expect(urlImagePartage({ valeur: JPEG, baseUrl: `${BASE}/`, autorisee: true })).toBe(
      `${BASE}/api/og-image/?v=${empreinteImage(JPEG)}`,
    )
  })
})

describe('empreinteImage (D2)', () => {
  it('12 caractères hexadécimaux, stables pour une même valeur', () => {
    expect(empreinteImage(JPEG)).toMatch(/^[0-9a-f]{12}$/)
    expect(empreinteImage(JPEG)).toBe(empreinteImage(JPEG))
  })

  it('change quand l’image change : les réseaux sociaux ne servent pas l’ancienne', () => {
    expect(empreinteImage(JPEG)).not.toBe(empreinteImage(PNG))
  })
})

describe('decoderImagePartage', () => {
  it('JPEG et PNG en base64 : type et octets', () => {
    const jpeg = decoderImagePartage(JPEG)
    expect(jpeg?.type).toBe('image/jpeg')
    expect([...(jpeg?.octets ?? [])]).toEqual([0xff, 0xd8, 0xff, 0xe0])
    expect(decoderImagePartage(PNG)?.type).toBe('image/png')
  })

  it('vide, URL, SVG, base64 illisible : null', () => {
    expect(decoderImagePartage('')).toBeNull()
    expect(decoderImagePartage(undefined)).toBeNull()
    expect(decoderImagePartage('https://cdn.example/a.jpg')).toBeNull()
    expect(decoderImagePartage(`data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`)).toBeNull()
    expect(decoderImagePartage('data:image/jpeg;base64,***pas du base64***')).toBeNull()
    expect(decoderImagePartage('data:image/jpeg;base64,')).toBeNull()
  })
})
