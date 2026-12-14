// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-2 (AC3) : le formateur unique des crédits de fond de plan.
 */
import { describe, expect, it } from 'vitest'
import {
  MAX_CREDITS_FOND,
  creditValide,
  creditsDuFond,
  formaterAttributionGeoHtml,
  formaterCreditsHtml,
  formaterCreditsTexte,
  hrefCreditValide,
} from '../creditsCarte'

// OpenTopoMap : deux ayants droit, l'exemple de crédit multiple de la session (§2).
const OPENTOPOMAP = [
  { label: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
  { label: '© OpenTopoMap (CC-BY-SA)', href: 'https://opentopomap.org/' },
]

describe('hrefCreditValide : https seulement, sans identifiants, 2 048 caractères au plus', () => {
  it('accepte une URL https', () => {
    expect(hrefCreditValide('https://www.openstreetmap.org/copyright')).toBe(true)
  })

  it.each([
    ['http:', 'http://www.openstreetmap.org/copyright'],
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,<b>x</b>'],
    ['identifiants', 'https://moi:secret@exemple.org/'],
    ['non URL', 'pas une url'],
    ['vide', ''],
    ['trop longue', `https://exemple.org/${'a'.repeat(2048)}`],
  ])('refuse %s', (_cas, href) => {
    expect(hrefCreditValide(href)).toBe(false)
  })

  it('refuse ce qui n’est pas une chaîne', () => {
    expect(hrefCreditValide(undefined)).toBe(false)
    expect(hrefCreditValide(42)).toBe(false)
  })
})

describe('creditValide', () => {
  it('libellé de 1 à 120 caractères après trim, lien facultatif', () => {
    expect(creditValide({ label: 'OSM' })).toBe(true)
    expect(creditValide({ label: '  OSM  ', href: 'https://osm.org/copyright' })).toBe(true)
    expect(creditValide({ label: 'a'.repeat(120) })).toBe(true)
  })

  it('refuse un libellé vide, blanc ou trop long, un lien non https, une forme étrangère', () => {
    expect(creditValide({ label: '' })).toBe(false)
    expect(creditValide({ label: '   ' })).toBe(false)
    expect(creditValide({ label: 'a'.repeat(121) })).toBe(false)
    expect(creditValide({ label: 'OSM', href: 'http://osm.org' })).toBe(false)
    expect(creditValide({ label: 'OSM', href: 42 })).toBe(false)
    expect(creditValide(null)).toBe(false)
    expect(creditValide('OSM')).toBe(false)
  })
})

describe('formaterCreditsHtml : le seul constructeur d’attribution HTML', () => {
  it('échappe & < > " \'', () => {
    expect(formaterCreditsHtml([{ label: `A & B <i>"c"</i> l'eau` }])).toBe(
      'A &amp; B &lt;i&gt;&quot;c&quot;&lt;/i&gt; l&#39;eau',
    )
  })

  it('un `<img src=...>` saisi reste du texte', () => {
    const html = formaterCreditsHtml([{ label: '<img src="https://pistage.example/p.gif">' }])
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img')
  })

  it('pose l’ancre sur un lien https, avec target et rel', () => {
    expect(formaterCreditsHtml([{ label: 'OSM', href: 'https://www.openstreetmap.org/copyright' }])).toBe(
      '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OSM</a>',
    )
  })

  it('échappe aussi l’attribut href', () => {
    const html = formaterCreditsHtml([{ label: 'X', href: 'https://exemple.org/?a=1&b="2"' }])
    expect(html).toContain('href="https://exemple.org/?a=1&amp;b=%222%22"')
  })

  it.each(['javascript:alert(1)', 'http://www.openstreetmap.org', 'data:text/html,x'])(
    'aucune ancre sur `%s` : le libellé seul, échappé',
    (href) => {
      expect(formaterCreditsHtml([{ label: 'OSM <b>', href }])).toBe('OSM &lt;b&gt;')
    },
  )

  it('écarte un libellé vide ou blanc', () => {
    expect(formaterCreditsHtml([{ label: '  ' }, { label: 'OSM' }, { label: '', href: 'https://x.org' }])).toBe('OSM')
  })

  it('joint trois crédits par « | »', () => {
    const html = formaterCreditsHtml([...OPENTOPOMAP, { label: 'SRTM' }])
    expect(html.split(' | ')).toHaveLength(3)
    expect(html).toMatch(/^<a href="https:\/\/www\.openstreetmap\.org\/copyright"/)
    expect(html.endsWith(' | SRTM')).toBe(true)
  })

  it('aucun crédit : chaîne vide', () => {
    expect(formaterCreditsHtml([])).toBe('')
  })
})

describe('formaterCreditsTexte : sans lien, pour les exports (story 3)', () => {
  it('rend les libellés bruts, sans balise ni échappement, joints par « | »', () => {
    expect(formaterCreditsTexte([...OPENTOPOMAP, { label: ' A & B ' }])).toBe(
      '© OpenStreetMap contributors | © OpenTopoMap (CC-BY-SA) | A & B',
    )
  })
})

describe('formaterAttributionGeoHtml : les contours passent par le même échappement (AC5)', () => {
  it('échappe la mention du tenant', () => {
    expect(formaterAttributionGeoHtml('Contours : IGN <img src=x>')).toBe('Contours : IGN &lt;img src=x&gt;')
  })

  it('absente, vide ou blanche : undefined, jamais une puce suivie de rien', () => {
    expect(formaterAttributionGeoHtml(undefined)).toBeUndefined()
    expect(formaterAttributionGeoHtml(null)).toBeUndefined()
    expect(formaterAttributionGeoHtml('   ')).toBeUndefined()
  })
})

describe('creditsDuFond : la liste structurée d’un fond', () => {
  it('fond du catalogue : sa constante, avec texte et lien', () => {
    // `osm-standard` a quitté le catalogue (backlog-fonds-libres-4) : Positron le remplace ici.
    const positron = creditsDuFond('positron', {})
    expect(positron.map((c) => c.label)).toEqual(['OpenFreeMap', '© OpenMapTiles', '© OpenStreetMap contributors'])
    expect(positron.every((c) => c.href && hrefCreditValide(c.href))).toBe(true)
    const maptiler = creditsDuFond('basic-v2', {})
    expect(maptiler.map((c) => c.label)).toEqual(['© MapTiler', '© OpenStreetMap contributors'])
    expect(maptiler.every((c) => c.href && hrefCreditValide(c.href))).toBe(true)
  })

  it('chaque fond du catalogue crédite quelqu’un', async () => {
    const { PREDEFINED_BASEMAPS } = await import('../../basemapConfig')
    for (const b of PREDEFINED_BASEMAPS) {
      expect(creditsDuFond(b.key, {}).length, b.key).toBeGreaterThan(0)
    }
  })

  it('fond custom : ses crédits relus et revalidés, trois au plus', () => {
    const config = {
      custom: [
        {
          key: 'custom-1',
          credits: [
            { label: '  OSM  ', href: 'https://www.openstreetmap.org/copyright' },
            { label: 'Piège', href: 'javascript:alert(1)' },
            { label: '' },
            { label: 'B' },
            { label: 'C' },
            { label: 'D' },
          ],
        },
      ],
    }
    expect(creditsDuFond('custom-1', config)).toEqual([
      { label: 'OSM', href: 'https://www.openstreetmap.org/copyright' },
      { label: 'B' },
      { label: 'C' },
    ])
    expect(MAX_CREDITS_FOND).toBe(3)
  })

  it('fond custom sans crédit, ou à crédits illisibles : aucun crédit, jamais le nom', () => {
    expect(creditsDuFond('custom-1', { custom: [{ key: 'custom-1', name: 'Mon serveur' }] })).toEqual([])
    expect(creditsDuFond('custom-1', { custom: [{ key: 'custom-1', credits: 'OSM' }] })).toEqual([])
  })

  it('clé inconnue ou config illisible : []', () => {
    expect(creditsDuFond('inexistant', {})).toEqual([])
    expect(creditsDuFond('custom-1', { custom: 'n’importe quoi' as never })).toEqual([])
  })
})
