// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC3 (backlog-cleanup-filter-slice-coherence) — validation runtime
 * `default_year_start` dans `featuresSchema`.
 *
 * Cible : `ADMIN_SCHEMAS.features` dans `src/lib/adminSchemas.ts`.
 * Borne métier [1900, 2100] (entiers) : `0` n'a aucun sens pour des
 * observations naturalistes. La validation rejette tout payload hors plage
 * via `saveAdminSection`, qui répond 400 au caller admin.
 */

import { describe, it, expect } from 'vitest'
import { ADMIN_SCHEMAS } from '../adminSchemas'

const featuresSchema = ADMIN_SCHEMAS.features

const baseFeatures = {
  share: true,
  download: true,
  comparison: true,
}

describe('featuresSchema.default_year_start (AC3 — borne [1900, 2100])', () => {
  it('rejette 0 (zéro n\'est pas une année naturaliste valide)', () => {
    const result = featuresSchema.safeParse({ ...baseFeatures, default_year_start: 0 })
    expect(result.success).toBe(false)
  })

  it('rejette 1899 (sous la borne min)', () => {
    const result = featuresSchema.safeParse({ ...baseFeatures, default_year_start: 1899 })
    expect(result.success).toBe(false)
  })

  it('rejette 2101 (au-dessus de la borne max)', () => {
    const result = featuresSchema.safeParse({ ...baseFeatures, default_year_start: 2101 })
    expect(result.success).toBe(false)
  })

  it('rejette une valeur non-entière (2026.5)', () => {
    const result = featuresSchema.safeParse({ ...baseFeatures, default_year_start: 2026.5 })
    expect(result.success).toBe(false)
  })

  it('accepte 1900 (borne min incluse)', () => {
    const result = featuresSchema.safeParse({ ...baseFeatures, default_year_start: 1900 })
    expect(result.success).toBe(true)
  })

  it('accepte 2026 (année courante typique)', () => {
    const result = featuresSchema.safeParse({ ...baseFeatures, default_year_start: 2026 })
    expect(result.success).toBe(true)
  })

  it('accepte 2100 (borne max incluse)', () => {
    const result = featuresSchema.safeParse({ ...baseFeatures, default_year_start: 2100 })
    expect(result.success).toBe(true)
  })

  it('accepte null (pas de valeur par défaut configurée)', () => {
    const result = featuresSchema.safeParse({ ...baseFeatures, default_year_start: null })
    expect(result.success).toBe(true)
  })

  it('accepte le champ absent (optional)', () => {
    const result = featuresSchema.safeParse({ ...baseFeatures })
    expect(result.success).toBe(true)
  })
})
