// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story BAS-0 — garde bon marché du transport, celle qui tourne en EDGE.
 *
 * Elle ne dit PAS que la charge est valide (c'est `parsePreviewParam`). Elle dit que la
 * chaîne peut être posée dans un header sans le corrompre. L'enjeu concret : sans elle,
 * `Headers.set()` lève une `TypeError` sur un caractère interdit et rend une **500 sur
 * toute page** de l'instance dès qu'un `?preview=` abîmé traîne dans une URL partagée.
 */
import { describe, it, expect } from 'vitest'
import {
  sanitizePreviewParam,
  PREVIEW_MAX_LENGTH,
  PREVIEW_HEADER,
  PREVIEW_QUERY_PARAM,
} from '../previewTransport'

describe('sanitizePreviewParam', () => {
  it('laisse passer une chaîne base64 plausible, telle quelle', () => {
    const b64 = Buffer.from(JSON.stringify({ theme: { primary_ramp: ['#123456'] } })).toString('base64')
    expect(sanitizePreviewParam(b64)).toBe(b64)
  })

  it.each([
    ['absent', undefined],
    ['null', null],
    ['vide', ''],
  ])('%s ⇒ null', (_cas, v) => expect(sanitizePreviewParam(v)).toBeNull())

  it.each([
    ['base64url (-, _) — hors alphabet standard', 'abc-def_ghi'],
    ['percent-encoding', 'abc%20def'],
    ['point', 'abc.def'],
    ['retour chariot — le vecteur d’injection de header', 'abc\r\ndef'],
    ['saut de ligne seul', 'abc\ndef'],
  ])('%s ⇒ null', (_cas, v) => expect(sanitizePreviewParam(v)).toBeNull())

  it('⛔ un `+` mangé par la query string est RESTAURÉ, pas rejeté', () => {
    // La panne muette du transport, mesurée en revue adverse le 2026-09-03. Une query
    // string se décode en `application/x-www-form-urlencoded`, où `+` vaut ESPACE : le
    // middleware comme les deux pages historiques reçoivent la charge avec ses `+`
    // transformés. Refusée, elle rendait une page parfaitement normale servie avec la
    // configuration de la base. `+` sortant d'un alphabet de 64 caractères, une charge
    // réelle de quelques kilo-octets en contient presque à coup sûr : le transport ne
    // marchait donc QUE sur les charges jouets, celles des tests.
    expect(sanitizePreviewParam('abc def')).toBe('abc+def')
    expect(sanitizePreviewParam('ab cd/e=')).toBe('ab+cd/e=')
  })

  it('⚠️ le cas réel de bout en bout : une charge dont le base64 contient un `+`', () => {
    const charge = { editorial: { titre: 'Ferme de Bœuf ~~~ observatoire' } }
    const emis = Buffer.from(JSON.stringify(charge)).toString('base64')
    expect(emis, 'fixture inutile si elle ne contient pas de `+`').toContain('+')
    // Ce que le serveur lit réellement de l'URL :
    const relu = new URL('http://x/t?preview=' + emis).searchParams.get('preview')
    expect(relu).not.toBe(emis) // le `+` est devenu une espace en chemin
    expect(sanitizePreviewParam(relu)).toBe(emis) // …et la garde le restaure
  })

  it('la borne anti-DoS est exclusive, comme le pipeline complet', () => {
    expect(sanitizePreviewParam('A'.repeat(PREVIEW_MAX_LENGTH))).toBeNull()
    expect(sanitizePreviewParam('A'.repeat(PREVIEW_MAX_LENGTH - 1))).not.toBeNull()
  })

  it('toute valeur acceptée est posable dans un header sans lever', () => {
    // C'est la promesse réelle de la fonction, exprimée sur l'API qui la consomme.
    for (const v of ['AbCd012+/=', 'A'.repeat(1000)]) {
      const h = new Headers()
      expect(() => h.set(PREVIEW_HEADER, sanitizePreviewParam(v) as string)).not.toThrow()
    }
  })
})

describe('noms de transport', () => {
  it('le header et le paramètre d’URL sont figés', () => {
    // Renommer l'un des deux sans l'autre coupe le transport en silence : la page
    // reste normale, servie avec la configuration de la base.
    expect(PREVIEW_HEADER).toBe('x-preview-config')
    expect(PREVIEW_QUERY_PARAM).toBe('preview')
  })
})
