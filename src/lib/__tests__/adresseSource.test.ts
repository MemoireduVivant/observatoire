// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { adresseSource, cleDeSource, formeCanonique } from '../adresseSource'

const h = (entetes: Record<string, string>) => new Headers(entetes)
const COOLIFY = { COOLIFY_RESOURCE_UUID: 'abc' } as NodeJS.ProcessEnv
const AILLEURS = {} as NodeJS.ProcessEnv

describe('adresseSource : l’en-tête du proxy de confiance, jamais celui du client', () => {
  it('Coolify : X-Real-Ip, que Traefik réécrit depuis la connexion', () => {
    expect(adresseSource(h({ 'x-real-ip': '203.0.113.7' }), COOLIFY)).toBe('203.0.113.7')
  })

  it('Coolify : X-Nf-Client-Connection-Ip et X-Forwarded-For fournis par le client sont ignorés', () => {
    const e = h({ 'x-nf-client-connection-ip': '192.0.2.1', 'x-forwarded-for': '192.0.2.2', 'x-real-ip': '203.0.113.7' })
    expect(adresseSource(e, COOLIFY)).toBe('203.0.113.7')
    expect(adresseSource(h({ 'x-nf-client-connection-ip': '192.0.2.1', 'x-forwarded-for': '192.0.2.2' }), COOLIFY)).toBeNull()
  })

  it('hors Coolify : X-Nf-Client-Connection-Ip (Netlify), jamais X-Forwarded-For ni X-Real-Ip', () => {
    expect(adresseSource(h({ 'x-nf-client-connection-ip': '198.51.100.5', 'x-forwarded-for': '192.0.2.9' }), AILLEURS)).toBe('198.51.100.5')
    expect(adresseSource(h({ 'x-forwarded-for': '192.0.2.9', 'x-real-ip': '192.0.2.8' }), AILLEURS)).toBeNull()
  })
})

describe('adresseSource derrière un relais : l’en-tête nommé par SOURCE_ADDRESS_HEADER', () => {
  const DERRIERE_RELAIS = { COOLIFY_RESOURCE_UUID: 'abc', SOURCE_ADDRESS_HEADER: 'CF-Connecting-IP' } as NodeJS.ProcessEnv
  // Deux visiteurs dont les requêtes sortent du relais par la même adresse.
  const visiteurA = h({ 'x-real-ip': '198.51.100.1', 'cf-connecting-ip': '203.0.113.7' })
  const visiteurB = h({ 'x-real-ip': '198.51.100.1', 'cf-connecting-ip': '203.0.113.99' })

  it('sans le réglage, ils partagent une clé : trois essais de l’un ferment la connexion de l’autre', () => {
    expect(cleDeSource(adresseSource(visiteurA, COOLIFY), 's')).toBe(cleDeSource(adresseSource(visiteurB, COOLIFY), 's'))
  })

  it('avec le réglage, chacun a sa clé, et l’adresse du relais n’est plus lue', () => {
    expect(adresseSource(visiteurA, DERRIERE_RELAIS)).toBe('203.0.113.7')
    expect(adresseSource(visiteurB, DERRIERE_RELAIS)).toBe('203.0.113.99')
  })

  it('requête arrivée sans le relais : l’en-tête de l’hébergement, jamais aucune source', () => {
    expect(adresseSource(h({ 'x-real-ip': '198.51.100.1' }), DERRIERE_RELAIS)).toBe('198.51.100.1')
    expect(adresseSource(h({ 'cf-connecting-ip': '  ', 'x-real-ip': '198.51.100.1' }), DERRIERE_RELAIS)).toBe('198.51.100.1')
  })

  it.each(['x-forwarded-for', 'X-Forwarded-For', 'forwarded'])(
    'réglage %o refusé : le client en écrit le début, l’en-tête de l’hébergement est lu',
    (valeur) => {
      const env = { COOLIFY_RESOURCE_UUID: 'abc', SOURCE_ADDRESS_HEADER: valeur } as NodeJS.ProcessEnv
      const entetes = h({ 'x-forwarded-for': '10.9.8.7, 203.0.113.7', forwarded: 'for=10.9.8.7', 'x-real-ip': '198.51.100.1' })
      expect(adresseSource(entetes, env)).toBe('198.51.100.1')
    },
  )

  it('le réglage vaut sur tout hébergement, sans égard à la casse', () => {
    const env = { SOURCE_ADDRESS_HEADER: ' x-client-ip ' } as NodeJS.ProcessEnv
    expect(adresseSource(h({ 'X-Client-Ip': '203.0.113.7', 'x-nf-client-connection-ip': '192.0.2.1' }), env)).toBe('203.0.113.7')
  })

  it.each(['', '   ', 'x real ip', 'cf-connecting-ip, x-real-ip', 'x-réel', 'a'.repeat(65)])(
    'réglage %o illisible : l’en-tête de l’hébergement, comme sans réglage',
    (valeur) => {
      const env = { COOLIFY_RESOURCE_UUID: 'abc', SOURCE_ADDRESS_HEADER: valeur } as NodeJS.ProcessEnv
      expect(adresseSource(visiteurA, env)).toBe('198.51.100.1')
    },
  )
})

describe('formeCanonique', () => {
  it('IPv4 telle quelle, IPv4 encapsulée ramenée à IPv4', () => {
    expect(formeCanonique('203.0.113.7')).toBe('203.0.113.7')
    expect(formeCanonique('::ffff:203.0.113.7')).toBe('203.0.113.7')
  })

  it('IPv6 : deux adresses du même /64 donnent la même forme, deux /64 différents non', () => {
    const a = formeCanonique('2001:db8:1:2::1')
    expect(a).toBe('2001:0db8:0001:0002::/64')
    expect(formeCanonique('2001:DB8:1:2:ffff:eeee:dddd:cccc')).toBe(a)
    expect(formeCanonique('[2001:db8:1:2::9]')).toBe(a)
    expect(formeCanonique('2001:db8:1:3::1')).not.toBe(a)
  })
})

describe('cleDeSource', () => {
  it('un condensé stable, jamais l’adresse en clair', () => {
    const cle = cleDeSource('203.0.113.7', 'secret')
    expect(cle).toMatch(/^[0-9a-f]{24}$/)
    expect(cle).toBe(cleDeSource('203.0.113.7', 'secret'))
    expect(cle).not.toContain('203')
    expect(cleDeSource('203.0.113.8', 'secret')).not.toBe(cle)
  })

  it('source inconnue : une seule clé partagée', () => {
    expect(cleDeSource(null, 'secret')).toBe('inconnue')
  })
})
