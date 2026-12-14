// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-embed-sites-autorises (AC4), sur le socle de la story 19-0 :
 *  - `serialiserFrameAncestors` rend TOUJOURS `frame-ancestors 'self'`, suivi des seules
 *    origines valides : aucune valeur écrite en SQL à la main ne peut injecter une directive
 *    ni un saut de ligne ;
 *  - `resolveEmbedFrameAncestors` délègue au noyau ;
 *  - non-régression Q1 : le bloc `/embed/:path*` de `next.config.js` ne réintroduit pas
 *    `X-Frame-Options`, et le bloc non-embed conserve `X-Frame-Options: DENY`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  resolveEmbedFrameAncestors,
  DEFAULT_EMBED_FRAME_ANCESTORS,
} from '../frameAncestors'
import { serialiserFrameAncestors } from '../embedConfigCore'

const require = createRequire(import.meta.url)

/** Forme exigée par AC4 pour toute valeur émise. */
const FORME_CSP = /^frame-ancestors 'self'( https:\/\/[^\s;,']+)*$/

describe('serialiserFrameAncestors (AC4) : sérialisation sans injection possible', () => {
  it("liste vide : exactement frame-ancestors 'self'", () => {
    expect(serialiserFrameAncestors([])).toBe("frame-ancestors 'self'")
    expect(DEFAULT_EMBED_FRAME_ANCESTORS).toBe("frame-ancestors 'self'")
  })

  it("'self' d'office, puis les origines normalisées, séparées par une espace (D4)", () => {
    expect(serialiserFrameAncestors(['https://www.gon.fr', 'https://A.fr/'])).toBe(
      "frame-ancestors 'self' https://www.gon.fr https://a.fr"
    )
  })

  it.each([
    'https://a.fr; script-src *',
    'https://a.fr\r\nSet-Cookie: x',
    "'unsafe-inline'",
    "'none'",
    "'self'",
    '*',
    'https://*.a.fr',
    'http://a.fr',
    'data:',
    'https://a.fr https://b.fr',
  ])('écarte %j', (entree) => {
    const sortie = serialiserFrameAncestors([entree])
    expect(sortie).toBe("frame-ancestors 'self'")
    expect(sortie).toMatch(FORME_CSP)
  })

  it('garde les valides au milieu des injections, et la forme tient toujours', () => {
    const sortie = serialiserFrameAncestors([
      'https://a.fr\r\nSet-Cookie: x',
      'https://ok.fr',
      'https://a.fr; script-src *',
      42 as unknown as string,
      'https://ok.fr/',
    ])
    expect(sortie).toBe("frame-ancestors 'self' https://ok.fr")
    expect(sortie).toMatch(FORME_CSP)
    expect(sortie).not.toMatch(/[\r\n;,]/)
  })

  it('ne dépasse jamais 20 origines', () => {
    const trente = Array.from({ length: 30 }, (_, i) => `https://s${i}.fr`)
    const sortie = serialiserFrameAncestors(trente)
    expect(sortie.split(' ').length).toBe(2 + 20)
    expect(sortie).toMatch(FORME_CSP)
  })
})

describe('resolveEmbedFrameAncestors : délègue au noyau', () => {
  it("sans liste : le défaut fermé frame-ancestors 'self'", () => {
    expect(resolveEmbedFrameAncestors()).toBe(DEFAULT_EMBED_FRAME_ANCESTORS)
    expect(resolveEmbedFrameAncestors([])).toBe(DEFAULT_EMBED_FRAME_ANCESTORS)
  })

  it('avec une liste : même sortie que serialiserFrameAncestors', () => {
    const liste = ['https://www.gon.fr', 'http://non.fr']
    expect(resolveEmbedFrameAncestors(liste)).toBe(serialiserFrameAncestors(liste))
    expect(resolveEmbedFrameAncestors(liste)).toBe("frame-ancestors 'self' https://www.gon.fr")
  })
})

type HeaderEntry = { key: string; value: string }
type HeaderRule = { source: string; headers: HeaderEntry[] }

async function getHeaderRules(): Promise<HeaderRule[]> {
  // next.config.js est CommonJS à la racine du repo (cwd vitest = racine).
  const nextConfig = require(path.join(process.cwd(), 'next.config.js'))
  return nextConfig.headers()
}

describe('aucun frame-ancestors statique (AC8) : le middleware est seul à le poser', () => {
  it("le bloc /embed/:path* n'a PLUS de Content-Security-Policy (deux CSP : la plus stricte gagne)", async () => {
    const rules = await getHeaderRules()
    const embedRule = rules.find((r) => r.source === '/embed/:path*')
    expect(embedRule, 'bloc /embed/:path* présent').toBeDefined()
    expect(embedRule!.headers.find((h) => h.key === 'Content-Security-Policy')).toBeUndefined()
  })

  it('le bloc /embed/:path* garde ses trois autres en-têtes', async () => {
    const rules = await getHeaderRules()
    const embedRule = rules.find((r) => r.source === '/embed/:path*')!
    expect(embedRule.headers.map((h) => h.key).sort()).toEqual(
      ['Permissions-Policy', 'Referrer-Policy', 'X-Content-Type-Options'].sort()
    )
  })

  it('le bloc /embed/:path* ne réintroduit PAS X-Frame-Options (sinon framing cassé)', async () => {
    const rules = await getHeaderRules()
    const embedRule = rules.find((r) => r.source === '/embed/:path*')
    const xfo = embedRule!.headers.find((h) => h.key === 'X-Frame-Options')
    // X-Frame-Options (binaire DENY/SAMEORIGIN, pas de liste) doit rester ABSENT du bloc embed.
    expect(xfo).toBeUndefined()
  })

  it('le bloc non-embed conserve X-Frame-Options: DENY (inchangé)', async () => {
    const rules = await getHeaderRules()
    const siteRule = rules.find((r) => r.source !== '/embed/:path*')
    const xfo = siteRule!.headers.find((h) => h.key === 'X-Frame-Options')
    expect(xfo?.value).toBe('DENY')
  })

  it("aucune règle de next.config.js ne pose frame-ancestors", async () => {
    const rules = await getHeaderRules()
    for (const r of rules) {
      for (const h of r.headers) expect(h.value).not.toMatch(/frame-ancestors/i)
    }
  })

  it("netlify.toml ne contient plus frame-ancestors (D9 : `*` neutralisait DENY sur tout le site)", () => {
    // Les commentaires TOML (`# …`) ne posent aucun en-tête : seules les directives comptent.
    const toml = fs
      .readFileSync(path.join(process.cwd(), 'netlify.toml'), 'utf8')
      .split('\n')
      .filter((l) => !/^\s*#/.test(l))
      .join('\n')
    expect(toml).not.toMatch(/frame-ancestors/i)
    // Les trois autres en-têtes de sécurité restent.
    expect(toml).toMatch(/X-Content-Type-Options = "nosniff"/)
    expect(toml).toMatch(/Referrer-Policy = "strict-origin-when-cross-origin"/)
    expect(toml).toMatch(/Permissions-Policy = /)
  })
})
