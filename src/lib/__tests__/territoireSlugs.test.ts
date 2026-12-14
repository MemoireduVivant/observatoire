// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { normalizeToSlug, TERRITOIRE_SLUGS } from '@/lib/territoireSlugs'

describe('normalizeToSlug', () => {
  it('convertit "Baie de Somme" → "baie-de-somme"', () => {
    expect(normalizeToSlug('Baie de Somme')).toBe('baie-de-somme')
  })

  it('convertit "Forêt de Crécy" → "foret-de-crecy"', () => {
    expect(normalizeToSlug('Forêt de Crécy')).toBe('foret-de-crecy')
  })

  it('convertit "Vallée de l\'Avre" → "vallee-de-l-avre"', () => {
    expect(normalizeToSlug("Vallée de l'Avre")).toBe('vallee-de-l-avre')
  })

  it('trim les espaces et retourne "saint-riquier"', () => {
    expect(normalizeToSlug('  Saint-Riquier  ')).toBe('saint-riquier')
  })

  it('convertit "ZNIEFF Marais d\'Épagne" → "znieff-marais-d-epagne"', () => {
    expect(normalizeToSlug("ZNIEFF Marais d'Épagne")).toBe('znieff-marais-d-epagne')
  })

  it('retourne une chaîne vide pour une entrée vide', () => {
    expect(normalizeToSlug('')).toBe('')
  })

  it('gère les tirets multiples internes', () => {
    expect(normalizeToSlug('Saint--Riquier')).toBe('saint-riquier')
  })

  it('convertit l\'apostrophe typographique', () => {
    expect(normalizeToSlug("Vallée de l\u2019Oise")).toBe('vallee-de-l-oise')
  })
})

describe('TERRITOIRE_SLUGS', () => {
  it('est un objet (peut être vide si non généré)', () => {
    expect(typeof TERRITOIRE_SLUGS).toBe('object')
    expect(TERRITOIRE_SLUGS).not.toBeNull()
  })
})
