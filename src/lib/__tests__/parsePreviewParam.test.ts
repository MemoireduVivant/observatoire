// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC4 — pipeline complet `?preview=` (regex + size + base64 + Zod).
 *
 * Code review patch (P2) : `previewAdminConfig.test.ts` ne couvrait QUE le schéma
 * Zod. Les couches `PREVIEW_BASE64_RE` et `PREVIEW_MAX_LENGTH` n'avaient AUCUN
 * test — si quelqu'un retire la regex, les tests passent. Ce fichier verrouille
 * le pipeline end-to-end via `parsePreviewParam`.
 */

import { describe, it, expect } from 'vitest'
import { deflateRawSync } from 'node:zlib'
import { parsePreviewParam, PREVIEW_BASE64_RE, PREVIEW_MAX_LENGTH, PREVIEW_MAX_DECOMPRESSE } from '../parsePreviewParam'

const encodePayload = (obj: object) =>
  Buffer.from(encodeURIComponent(JSON.stringify(obj))).toString('base64')

describe('parsePreviewParam — pipeline AC4 complet', () => {
  describe('couche 1 — size guard', () => {
    it('skip un payload >= 50_000 chars (anti-DoS)', () => {
      const oversize = 'A'.repeat(PREVIEW_MAX_LENGTH)
      expect(parsePreviewParam(oversize)).toBeNull()
    })

    it('skip undefined / chaîne vide', () => {
      expect(parsePreviewParam(undefined)).toBeNull()
      expect(parsePreviewParam('')).toBeNull()
    })
  })

  describe('couche 2 — regex base64', () => {
    it('skip un payload contenant des caractères hors-alphabet base64', () => {
      // Caractères url-safe `_-` rejetés (Buffer.from ne les décode pas)
      expect(parsePreviewParam('abc_def-ghi')).toBeNull()
      // Percent-encoding `%` rejeté (Next.js searchParams déjà URL-décodé)
      expect(parsePreviewParam('abc%20def')).toBeNull()
      // Espaces, ponctuation, etc.
      expect(parsePreviewParam('abc def')).toBeNull()
      expect(parsePreviewParam('abc.def')).toBeNull()
    })

    it('regex accepte alphabet base64 standard `[A-Za-z0-9+/=]`', () => {
      expect(PREVIEW_BASE64_RE.test('AbCd012+/=')).toBe(true)
      expect(PREVIEW_BASE64_RE.test('AbCd_012')).toBe(false)
      expect(PREVIEW_BASE64_RE.test('AbCd-012')).toBe(false)
    })
  })

  describe('couche 3 — décodage base64 + JSON', () => {
    it('skip un payload base64 valide mais non-JSON', () => {
      const garbage = Buffer.from('not json at all').toString('base64')
      expect(parsePreviewParam(garbage)).toBeNull()
    })

    it('skip un payload tronqué (base64 invalide)', () => {
      // Buffer.from tolère le base64 incomplet mais le résultat est garbage → JSON fail
      expect(parsePreviewParam('====')).toBeNull()
    })
  })

  describe('couche 4 — Zod validation', () => {
    it('accepte un payload partiel valide', () => {
      const payload = encodePayload({ theme: { primary_ramp: ['#2d5016', '#cd853f'] } })
      const result = parsePreviewParam(payload)
      expect(result).not.toBeNull()
      expect(result?.theme?.primary_ramp).toEqual(['#2d5016', '#cd853f'])
    })

    it('skip une clé inconnue (injection arbitraire)', () => {
      const payload = encodePayload({ malicious_key: { evil: 'payload' } })
      expect(parsePreviewParam(payload)).toBeNull()
    })

    it('un ancien lien portant une clé retirée (`sections_config`) garde le reste de sa charge', () => {
      const payload = encodePayload({
        sections_config: { gabarits: ['petit', 'moyen'] },
        theme: { primary_ramp: ['#2d5016', '#cd853f'] },
      })
      const result = parsePreviewParam(payload)
      expect(result?.theme?.primary_ramp).toEqual(['#2d5016', '#cd853f'])
      expect(result).not.toHaveProperty('sections_config')
    })

    it('une clé retirée ne couvre pas une autre clé inconnue', () => {
      const payload = encodePayload({ sections_config: {}, malicious_key: {} })
      expect(parsePreviewParam(payload)).toBeNull()
    })

    it('skip __proto__ comme clé top-level (prototype pollution)', () => {
      // Construit le JSON manuellement car JSON.stringify élide __proto__ dans certains contextes
      const json = '{"__proto__": {"polluted": true}}'
      const payload = Buffer.from(encodeURIComponent(json)).toString('base64')
      expect(parsePreviewParam(payload)).toBeNull()
    })

    it('skip admin_auth dans le payload', () => {
      const payload = encodePayload({ admin_auth: { hash: 'fake' } })
      expect(parsePreviewParam(payload)).toBeNull()
    })

    it('skip une section avec champs invalides (theme.primary_ramp non-hex)', () => {
      const payload = encodePayload({ theme: { primary_ramp: ['not-a-hex'] } })
      expect(parsePreviewParam(payload)).toBeNull()
    })
  })

  describe('intégration end-to-end', () => {
    it('round-trip : encode → parsePreviewParam → mêmes valeurs', () => {
      const config = {
        theme: { primary_ramp: ['#aabbcc'] },
        seo: {
          title: 'T',
          subtitle: 'S',
          description: 'D',
          og_title: 'OT',
          og_description: 'OD',
          og_url: 'https://example.fr',
          lang: 'fr',
          robots: 'index,follow',
        },
      }
      const payload = encodePayload(config)
      const result = parsePreviewParam(payload)
      expect(result).toEqual(config)
    })
  })
})

describe('charge compressée : la taille décompressée est bornée', () => {
  /** Charge compressée valide : `n` types de territoire, tous acceptés par le schéma. */
  const chargeDe = (n: number) => {
    // Entrées identiques : c'est ce qui se compresse le mieux, et le schéma les accepte.
    const territories_config = Array.from({ length: n }, () => ({ key: 'com', label: 'Zone', enabled: true, order: 1 }))
    const json = Buffer.from(JSON.stringify({ territories_config }), 'utf-8')
    const param = Buffer.concat([Buffer.from([0x01]), deflateRawSync(json)]).toString('base64')
    return { param, octets: json.length }
  }

  it('une charge ordinaire passe', () => {
    const { param, octets } = chargeDe(20)
    expect(octets).toBeLessThan(PREVIEW_MAX_DECOMPRESSE)
    expect(parsePreviewParam(param)?.territories_config).toHaveLength(20)
  })

  it('quelques kilo-octets qui se déploient au-delà de la borne sont refusés, sans être analysés', () => {
    const { param, octets } = chargeDe(20_000)
    // La garde de longueur ne voit que la forme compressée : elle laisse passer celle-ci.
    expect(param.length).toBeLessThan(PREVIEW_MAX_LENGTH)
    expect(octets).toBeGreaterThan(PREVIEW_MAX_DECOMPRESSE)
    expect(parsePreviewParam(param)).toBeNull()
  })
})
