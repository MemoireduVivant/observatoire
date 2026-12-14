// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC4 — helper anti open-redirect pour la gate `/acces`.
 *
 * Story `backlog-security-acces-open-redirect` (P0 v0.1.0, finding HIGH
 * de l'audit de sécurité du 2026-05-02). Le filtre historique `from.startsWith('/')`
 * laissait passer les URLs protocol-relative (`//evil.com`) → exfiltration du
 * mot de passe partagé de l'instance. Ce fichier verrouille le contrat
 * du helper : seuls les chemins internes simples sont retournés tels quels,
 * tout le reste fallback sur `'/'`.
 */

import { describe, it, expect } from 'vitest'
import { sanitizeFrom } from '../sanitizeFrom'

describe('sanitizeFrom — anti open-redirect /acces', () => {
  describe('valeurs absentes / vides', () => {
    it('fallback `/` pour undefined', () => {
      expect(sanitizeFrom(undefined)).toBe('/')
    })

    it('fallback `/` pour chaîne vide', () => {
      expect(sanitizeFrom('')).toBe('/')
    })
  })

  describe('chemins internes légitimes', () => {
    it('préserve un path territoire', () => {
      expect(sanitizeFrom('/territoire/com/80001')).toBe('/territoire/com/80001')
    })

    it('préserve `/admin`', () => {
      expect(sanitizeFrom('/admin')).toBe('/admin')
    })

    it('préserve `/` racine', () => {
      expect(sanitizeFrom('/')).toBe('/')
    })

    it('ne sur-sanitize pas un query param interne (?next=//evil.com reste opaque)', () => {
      expect(sanitizeFrom('/?next=//evil.com')).toBe('/?next=//evil.com')
    })
  })

  describe('payloads d’attaque — exploit principal', () => {
    it('rejette protocol-relative `//evil.com`', () => {
      expect(sanitizeFrom('//evil.com')).toBe('/')
    })

    it('rejette protocol-relative avec path `//evil.com/path`', () => {
      expect(sanitizeFrom('//evil.com/path')).toBe('/')
    })

    it('rejette le bypass backslash `/\\evil.com` (Firefox/WebKit normalisent en slash)', () => {
      expect(sanitizeFrom('/\\evil.com')).toBe('/')
    })
  })

  describe('payloads d’attaque — schémas absolus / exotiques', () => {
    it('rejette http://evil.com', () => {
      expect(sanitizeFrom('http://evil.com')).toBe('/')
    })

    it('rejette https://evil.com', () => {
      expect(sanitizeFrom('https://evil.com')).toBe('/')
    })

    it('rejette javascript:alert(1)', () => {
      expect(sanitizeFrom('javascript:alert(1)')).toBe('/')
    })
  })

  describe('hardening post-code-review — control chars & types non-string', () => {
    it('rejette `/\\t//evil.com` (le browser strippe \\t avant navigation → //evil.com)', () => {
      expect(sanitizeFrom('/\t//evil.com')).toBe('/')
    })

    it('rejette `/\\n//evil.com` (le browser strippe \\n avant navigation)', () => {
      expect(sanitizeFrom('/\n//evil.com')).toBe('/')
    })

    it('rejette `/\\r//evil.com` (le browser strippe \\r avant navigation)', () => {
      expect(sanitizeFrom('/\r//evil.com')).toBe('/')
    })

    it('rejette un array (Next.js peut passer string[] sur ?from=a&from=b)', () => {
      expect(sanitizeFrom(['//evil.com'] as unknown as string)).toBe('/')
    })

    it('rejette null', () => {
      expect(sanitizeFrom(null as unknown as string)).toBe('/')
    })

    it('rejette les valeurs entièrement composées de control chars', () => {
      expect(sanitizeFrom('\t\n\r')).toBe('/')
    })
  })
})
