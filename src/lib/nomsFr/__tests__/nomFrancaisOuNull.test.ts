// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Série `backlog-noms-fr`, story 4, revue : une seule règle pour « l'espèce a-t-elle un nom
 * français », partagée par les exports (CSV, XLSX, GPKG, PDF, vue tableau).
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/nomsFr/nomsFr.genere', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/nomsFr/nomsFr.genere')>()
  return { ...reel, SURCHARGES_ESPECES_FR: { 10502: 'Lucane cerf-volant' } }
})

import { nomFrancaisOuNull } from '../nomAffichableTaxon'

describe('nomFrancaisOuNull', () => {
  it('le premier segment TaxRef', () => {
    expect(nomFrancaisOuNull({ latin: 'Pica pica', nomVern: 'Pie bavarde, Agasse' })).toBe('Pie bavarde')
  })

  it('la surcharge éditoriale, par un cd_ref nombre ou chaîne', () => {
    expect(nomFrancaisOuNull({ latin: 'Lucanus cervus', nomVern: 'Biche', cdRef: 10502 })).toBe('Lucane cerf-volant')
    expect(nomFrancaisOuNull({ latin: 'Lucanus cervus', nomVern: 'Biche', cdRef: '10502' })).toBe('Lucane cerf-volant')
  })

  it('un cd_ref illisible est ignoré, le nom TaxRef reste', () => {
    for (const cdRef of [null, undefined, '', 'abc', '10502x', 10502.5]) {
      expect(nomFrancaisOuNull({ latin: 'Lucanus cervus', nomVern: 'Biche', cdRef })).toBe('Biche')
    }
  })

  it('sans nom français : null, jamais le latin recopié', () => {
    expect(nomFrancaisOuNull({ latin: 'Abax ater', nomVern: null })).toBeNull()
    expect(nomFrancaisOuNull({ latin: 'Abax ater', nomVern: '' })).toBeNull()
    expect(nomFrancaisOuNull({ latin: 'Abax ater', nomVern: 'Abax ater' })).toBeNull()
    expect(nomFrancaisOuNull({ latin: 'Abax ater', nomVern: 'abax ater' })).toBeNull()
  })
})
