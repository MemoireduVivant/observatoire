// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import fs from 'fs'
import { loadFont, __resetFontCacheForTests } from '../fontCache'

describe('fontCache', () => {
  beforeEach(() => {
    __resetFontCacheForTests()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lit la police via fs.readFileSync au premier appel', () => {
    const fakeBuf = Buffer.from('font-bytes')
    const spy = vi.spyOn(fs, 'readFileSync').mockReturnValue(fakeBuf)

    const result = loadFont('Inter-Regular.ttf')

    expect(spy).toHaveBeenCalledTimes(1)
    expect(result).toBe(fakeBuf)
  })

  it('retourne depuis le cache sans relire le disque aux appels suivants (même fichier)', () => {
    const fakeBuf = Buffer.from('font-bytes')
    const spy = vi.spyOn(fs, 'readFileSync').mockReturnValue(fakeBuf)

    const r1 = loadFont('Inter-Regular.ttf')
    const r2 = loadFont('Inter-Regular.ttf')
    const r3 = loadFont('Inter-Regular.ttf')

    expect(spy).toHaveBeenCalledTimes(1)
    expect(r1).toBe(fakeBuf)
    expect(r2).toBe(fakeBuf)
    expect(r3).toBe(fakeBuf)
  })

  it('cache séparé par nom de fichier (deux polices distinctes)', () => {
    const bufA = Buffer.from('a')
    const bufB = Buffer.from('b')
    const spy = vi.spyOn(fs, 'readFileSync')
      .mockImplementationOnce(() => bufA)
      .mockImplementationOnce(() => bufB)

    const a1 = loadFont('Inter-Regular.ttf')
    const b1 = loadFont('Inter-Bold.ttf')
    const a2 = loadFont('Inter-Regular.ttf')
    const b2 = loadFont('Inter-Bold.ttf')

    expect(spy).toHaveBeenCalledTimes(2)
    expect(a1).toBe(bufA)
    expect(a2).toBe(bufA)
    expect(b1).toBe(bufB)
    expect(b2).toBe(bufB)
  })

  it('propage l\'erreur si le fichier est introuvable (pas de cache d\'erreur)', () => {
    const spy = vi.spyOn(fs, 'readFileSync').mockImplementation(() => {
      throw new Error('ENOENT')
    })

    expect(() => loadFont('Missing.ttf')).toThrow('ENOENT')
    expect(spy).toHaveBeenCalledTimes(1)

    // Un second appel retente — pas de cache négatif
    expect(() => loadFont('Missing.ttf')).toThrow('ENOENT')
    expect(spy).toHaveBeenCalledTimes(2)
  })
})
