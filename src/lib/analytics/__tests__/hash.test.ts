// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC3/AC6 — hash cookieless (story analytics-1). Helper PUR, aucune DB.
 *
 * Vérifie : déterminisme même (ip,ua,jour,sel) ; hash DIFFÉRENT au changement de jour OU de
 * sel ; sortie 64 hex ; la sortie **ne contient ni l'IP ni le UA en clair** (garantie
 * cookieless) ; `deviceFromUserAgent` mappe bot/mobile/desktop.
 */
import { describe, it, expect } from 'vitest'
import { visitorHash, deviceFromUserAgent, selVisiteur } from '../hash'

const IP = '203.0.113.7'
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'
const DAY = '2026-07-24'
const SALT = 'sel-secret'

describe('visitorHash', () => {
  it('est déterministe pour un même (ip, ua, jour, sel)', () => {
    expect(visitorHash(IP, UA, DAY, SALT)).toBe(visitorHash(IP, UA, DAY, SALT))
  })

  it('sort exactement 64 caractères hexadécimaux (SHA-256)', () => {
    expect(visitorHash(IP, UA, DAY, SALT)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('diffère au changement de JOUR (rotation ⇒ pas de ré-identification cross-jour)', () => {
    expect(visitorHash(IP, UA, DAY, SALT)).not.toBe(visitorHash(IP, UA, '2026-07-25', SALT))
  })

  it('diffère au changement de SEL', () => {
    expect(visitorHash(IP, UA, DAY, SALT)).not.toBe(visitorHash(IP, UA, DAY, 'autre-sel'))
  })

  it('diffère au changement d\'IP ou de UA (déduplication par visiteur)', () => {
    expect(visitorHash(IP, UA, DAY, SALT)).not.toBe(visitorHash('198.51.100.1', UA, DAY, SALT))
    expect(visitorHash(IP, UA, DAY, SALT)).not.toBe(visitorHash(IP, 'curl/8.0', DAY, SALT))
  })

  it('ne laisse fuiter NI l\'IP NI le UA en clair (cookieless)', () => {
    const h = visitorHash(IP, UA, DAY, SALT)
    expect(h).not.toContain(IP)
    expect(h).not.toContain('iPhone')
    expect(h).not.toContain(SALT)
  })

  it('ne throw pas quand l\'IP est absente (chaîne vide)', () => {
    expect(() => visitorHash('', UA, DAY, SALT)).not.toThrow()
    expect(visitorHash('', UA, DAY, SALT)).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('deviceFromUserAgent', () => {
  it('détecte les bots (avant tout — un crawler mobile reste un bot)', () => {
    expect(deviceFromUserAgent('Googlebot/2.1 (+http://www.google.com/bot.html)')).toBe('bot')
    expect(deviceFromUserAgent('Mozilla/5.0 (compatible; bingbot/2.0; crawler)')).toBe('bot')
    expect(deviceFromUserAgent('mobile spider bot')).toBe('bot')
  })

  it('détecte le mobile', () => {
    expect(deviceFromUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari')).toBe('mobile')
    expect(deviceFromUserAgent('Mozilla/5.0 (Linux; Android 14) Mobile')).toBe('mobile')
  })

  it('retombe sur desktop par défaut', () => {
    expect(deviceFromUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Safari')).toBe('desktop')
    expect(deviceFromUserAgent('')).toBe('desktop')
  })
})

describe('selVisiteur : jamais une constante du code', () => {
  const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv

  it('ANALYTICS_HASH_SALT posée : c’est elle', () => {
    expect(selVisiteur(env({ ANALYTICS_HASH_SALT: 'sel-de-l-instance', AUTH_SECRET: 's' }))).toBe('sel-de-l-instance')
  })

  it('absente ou vide : un sel dérivé d’AUTH_SECRET, stable, propre à l’instance, qui ne le révèle pas', () => {
    const a = selVisiteur(env({ AUTH_SECRET: 'secret-instance-a' }))
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(selVisiteur(env({ AUTH_SECRET: 'secret-instance-a' }))).toBe(a)
    expect(selVisiteur(env({ ANALYTICS_HASH_SALT: '', AUTH_SECRET: 'secret-instance-a' }))).toBe(a)
    expect(selVisiteur(env({ AUTH_SECRET: 'secret-instance-b' }))).not.toBe(a)
    expect(a).not.toContain('secret-instance-a')
  })

  it('aucun des deux : un sel tiré au hasard pour ce processus, jamais le même que la constante d’avant', () => {
    const sel = selVisiteur(env({}))
    expect(sel).toMatch(/^[0-9a-f]{64}$/)
    expect(selVisiteur(env({}))).toBe(sel)
    expect(sel).not.toBe('obs-analytics-fallback-salt')
  })
})
