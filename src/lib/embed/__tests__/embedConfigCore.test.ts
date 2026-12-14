// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-embed-sites-autorises, T1 : le noyau pur de `embed_config` (AC1-AC3, AC14).
 *
 * Une seule forme acceptée (origine `https://` stricte), normalisée à la lecture, jamais
 * réparée à l'écriture. L'aide à la saisie de l'écran réutilise le même noyau.
 */
import { describe, it, expect } from 'vitest'
import {
  EMBED_CONFIG_DEFAUT,
  EMBED_MAX_ENTREES,
  EMBED_MAX_LONGUEUR,
  ORIGINE_AUTORISEE,
  estOrigineAutorisee,
  normaliserOrigine,
  resolveEmbedConfig,
  simplifierSaisieOrigine,
} from '../embedConfigCore'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'

const ACCEPTEES = [
  'https://www.gon.fr',
  'https://gon.fr',
  'https://gon.fr/',
  'https://WWW.GON.FR',
  'https://sous.domaine.exemple.org',
  'https://mon-association.fr',
  'https://gon.fr:8443',
  'https://gon.fr:1',
  'https://gon.fr:65535',
  'https://xn--t-9ga.fr',
]

const REFUSEES: Array<[string, string]> = [
  ['http://gon.fr', 'http'],
  ['gon.fr', 'hôte nu'],
  ['*', 'joker nu'],
  ['https://*.gon.fr', 'joker de sous-domaine'],
  ['https://gon.fr/page', 'chemin'],
  ['https://gon.fr/page/', 'chemin avec slash'],
  ['https://gon.fr?a=1', 'query'],
  ['https://gon.fr/?a=1', 'query après slash'],
  ['https://gon.fr#x', 'fragment'],
  ['https://user@gon.fr', 'user@'],
  ["'none'", "'none'"],
  ["'self'", "'self'"],
  ["'unsafe-inline'", 'mot-clé entre quotes'],
  ['data:', 'data:'],
  ['blob:', 'blob:'],
  ['data:text/html,x', 'data: avec charge'],
  ['https://été.fr', 'IDN non ASCII'],
  ['https://gon .fr', 'espace'],
  ['https://gon.fr;', 'point-virgule'],
  ['https://gon.fr; script-src *', 'injection de directive'],
  ['https://gon.fr,https://a.fr', 'virgule'],
  ["https://gon.fr'", 'quote'],
  ['https://gon.fr\r\nSet-Cookie: x', 'CRLF'],
  ['https://gon.fr\n', 'LF final'],
  ['https://localhost', 'hôte sans point'],
  ['https://gon.fr:0', 'port 0'],
  ['https://gon.fr:65536', 'port hors bornes'],
  ['https://gon..fr', 'label vide'],
  ['https://.gon.fr', 'label vide en tête'],
  ['', 'vide'],
  [' https://gon.fr', 'espace en tête'],
]

describe('ORIGINE_AUTORISEE et estOrigineAutorisee (AC2)', () => {
  it.each(ACCEPTEES)('accepte %s', (v) => {
    expect(estOrigineAutorisee(v)).toBe(true)
    expect(ORIGINE_AUTORISEE.test(v)).toBe(true)
  })

  it.each(REFUSEES)('refuse %j (%s)', (v) => {
    expect(estOrigineAutorisee(v)).toBe(false)
  })

  it('refuse au-delà de 253 caractères, même si la forme est bonne', () => {
    const hote = `${'a'.repeat(60)}.`.repeat(4) + 'f' // 245 caractères d'hôte, 253 au total
    const ok = `https://${hote}`
    expect(ok.length).toBeLessThanOrEqual(EMBED_MAX_LONGUEUR)
    expect(estOrigineAutorisee(ok)).toBe(true)
    const tropLong = `https://${'b'.repeat(10)}.${hote}`
    expect(tropLong.length).toBeGreaterThan(EMBED_MAX_LONGUEUR)
    expect(estOrigineAutorisee(tropLong)).toBe(false)
  })

  it('la regex est sans drapeau g (aucun état entre deux appels)', () => {
    expect(ORIGINE_AUTORISEE.flags).not.toContain('g')
    expect(ORIGINE_AUTORISEE.flags).toContain('i')
  })
})

describe('schéma Zod de embed_config (AC2, écriture stricte)', () => {
  const schema = ADMIN_SCHEMAS.embed_config

  it('existe dans ADMIN_SCHEMAS', () => {
    expect(schema).toBeDefined()
  })

  it.each(ACCEPTEES)('accepte %s tel quel', (v) => {
    const r = schema.safeParse({ frame_ancestors: [v] })
    expect(r.success).toBe(true)
    // Stocké TEL QUEL : l'écriture ne répare pas (AC3).
    if (r.success) expect((r.data as { frame_ancestors: string[] }).frame_ancestors).toEqual([v])
  })

  it.each(REFUSEES)('refuse %j (%s)', (v) => {
    expect(schema.safeParse({ frame_ancestors: [v] }).success).toBe(false)
  })

  it('accepte la liste vide (aucun site autorisé)', () => {
    expect(schema.safeParse({ frame_ancestors: [] }).success).toBe(true)
  })

  it(`refuse plus de ${EMBED_MAX_ENTREES} entrées`, () => {
    const vingt = Array.from({ length: 20 }, (_, i) => `https://s${i}.fr`)
    expect(schema.safeParse({ frame_ancestors: vingt }).success).toBe(true)
    expect(schema.safeParse({ frame_ancestors: [...vingt, 'https://s20.fr'] }).success).toBe(false)
  })

  it('est .strict() : une clé inconnue est refusée', () => {
    expect(schema.safeParse({ frame_ancestors: [], autre: 1 }).success).toBe(false)
  })

  it('refuse une forme sans frame_ancestors', () => {
    expect(schema.safeParse({}).success).toBe(false)
    expect(schema.safeParse({ frame_ancestors: 'https://gon.fr' }).success).toBe(false)
  })
})

describe('resolveEmbedConfig (AC1, AC3) : normaliser à la lecture, ne jamais lever', () => {
  it('défaut sans ligne : liste vide', () => {
    expect(EMBED_CONFIG_DEFAUT).toEqual({ frame_ancestors: [] })
    expect(resolveEmbedConfig(null)).toEqual(EMBED_CONFIG_DEFAUT)
    expect(resolveEmbedConfig(undefined)).toEqual(EMBED_CONFIG_DEFAUT)
  })

  it.each([
    ['chaîne', 'https://gon.fr'],
    ['tableau nu', ['https://gon.fr']],
    ['tableau de nombres', [1]],
    ['objet sans frame_ancestors', { autre: 1 }],
    ['frame_ancestors non tableau', { frame_ancestors: 'https://gon.fr' }],
    ['nombre', 42],
  ])('valeur malformée (%s) : défaut', (_l, raw) => {
    expect(resolveEmbedConfig(raw)).toEqual(EMBED_CONFIG_DEFAUT)
  })

  it('met en minuscules, retire le slash final, dédoublonne', () => {
    expect(
      resolveEmbedConfig({
        frame_ancestors: ['https://WWW.Gon.fr/', 'https://www.gon.fr', 'https://a.fr'],
      })
    ).toEqual({ frame_ancestors: ['https://www.gon.fr', 'https://a.fr'] })
  })

  it('écarte les entrées invalides (écrites en SQL à la main) sans lever', () => {
    expect(
      resolveEmbedConfig({
        frame_ancestors: [
          'https://a.fr',
          'http://b.fr',
          "'none'",
          42,
          null,
          'https://c.fr; script-src *',
          'https://d.fr',
        ],
      })
    ).toEqual({ frame_ancestors: ['https://a.fr', 'https://d.fr'] })
  })

  it(`coupe à ${EMBED_MAX_ENTREES} entrées`, () => {
    const trente = Array.from({ length: 30 }, (_, i) => `https://s${i}.fr`)
    const r = resolveEmbedConfig({ frame_ancestors: trente })
    expect(r.frame_ancestors).toHaveLength(20)
    expect(r.frame_ancestors[19]).toBe('https://s19.fr')
  })

  it('normaliserOrigine : minuscules et sans slash final', () => {
    expect(normaliserOrigine('https://GON.fr/')).toBe('https://gon.fr')
    expect(normaliserOrigine('https://gon.fr:8443')).toBe('https://gon.fr:8443')
  })
})

describe("simplifierSaisieOrigine (AC14) : l'aide à la saisie de l'écran", () => {
  it('une origine propre passe sans simplification', () => {
    expect(simplifierSaisieOrigine('https://www.gon.fr')).toEqual({
      ok: true,
      origine: 'https://www.gon.fr',
      simplifiee: false,
    })
    expect(simplifierSaisieOrigine('  https://WWW.GON.FR/  ')).toEqual({
      ok: true,
      origine: 'https://www.gon.fr',
      simplifiee: false,
    })
  })

  it.each([
    ['https://www.gon.fr/page-contact/', 'https://www.gon.fr'],
    ['https://www.gon.fr/?a=1#b', 'https://www.gon.fr'],
    ['https://www.gon.fr#b', 'https://www.gon.fr'],
    ['gon.fr', 'https://gon.fr'],
    ['www.gon.fr/page', 'https://www.gon.fr'],
    ['gon.fr:8443', 'https://gon.fr:8443'],
  ])('%s est réduit à %s, avec simplification', (saisie, origine) => {
    expect(simplifierSaisieOrigine(saisie)).toEqual({ ok: true, origine, simplifiee: true })
  })

  it('http est refusé', () => {
    expect(simplifierSaisieOrigine('http://gon.fr')).toEqual({ ok: false, raison: 'http' })
    expect(simplifierSaisieOrigine('HTTP://gon.fr/page')).toEqual({ ok: false, raison: 'http' })
  })

  it('un joker est refusé', () => {
    expect(simplifierSaisieOrigine('https://*.gon.fr')).toEqual({ ok: false, raison: 'joker' })
    expect(simplifierSaisieOrigine('*')).toEqual({ ok: false, raison: 'joker' })
  })

  it.each([
    '',
    '   ',
    'data:text/html,x',
    'javascript:alert(1)',
    "'self'",
    'localhost',
    'https://été.fr',
    'https://gon .fr',
    'ftp://gon.fr',
    'https://gon.fr:99999',
  ])('%j est invalide', (saisie) => {
    expect(simplifierSaisieOrigine(saisie)).toEqual({ ok: false, raison: 'invalide' })
  })

  it("toute origine rendue passe la regex du noyau (jamais une seconde règle)", () => {
    for (const s of ['gon.fr', 'https://www.gon.fr/x', 'sous.gon.fr:444/y?z']) {
      const r = simplifierSaisieOrigine(s)
      expect(r.ok).toBe(true)
      if (r.ok) expect(estOrigineAutorisee(r.origine)).toBe(true)
    }
  })
})
