// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-32 (AC9, D7) : le lien du logo des accueils.
 *
 * `''` et `/` ne font pas de lien : `/` est l'ancien défaut, jamais choisi par l'admin. Ce que
 * `logoSchema` refuse ne fait pas de lien non plus (défense en profondeur au rendu).
 */
import { describe, it, expect } from 'vitest'
import { lienLogo } from '../lienLogo'

describe('lienLogo', () => {
  it('vide, absent ou `/` : pas de lien', () => {
    expect(lienLogo('')).toBeNull()
    expect(lienLogo('/')).toBeNull()
    expect(lienLogo('   ')).toBeNull()
    expect(lienLogo(undefined)).toBeNull()
    expect(lienLogo(null)).toBeNull()
  })

  it('une adresse externe ou un chemin interne passent tels quels', () => {
    expect(lienLogo('https://exemple.fr')).toBe('https://exemple.fr')
    expect(lienLogo('http://exemple.fr/page?x=1')).toBe('http://exemple.fr/page?x=1')
    expect(lienLogo('/mentions-legales')).toBe('/mentions-legales')
  })

  it('ce que le schéma refuse ne fait pas de lien', () => {
    expect(lienLogo('//evil.com')).toBeNull()
    expect(lienLogo('/\\evil.com')).toBeNull()
    expect(lienLogo('javascript:alert(1)')).toBeNull()
    expect(lienLogo('JavaScript:alert(1)')).toBeNull()
    expect(lienLogo('data:text/html,x')).toBeNull()
    expect(lienLogo('mentions-legales')).toBeNull()
    expect(lienLogo('/chemin avec espace')).toBeNull()
  })
})
