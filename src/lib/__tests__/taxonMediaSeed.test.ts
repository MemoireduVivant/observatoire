// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests lib pure — seed de rotation hebdomadaire du pick photo (story 18-48).
 *
 * Vérifie `seedBase(rang, weekISO)` (= `RANG_CONTEXT_WEIGHT[rang] + weekISO`, poids
 * DISTINCTS par rang pour diverger entre niveaux de fiche, AC7) et `isoWeek(Date)`
 * (n° de semaine ISO 1..53, déterministe — aucun `new Date()` argless / `now()`,
 * AC8). Aucune dépendance `pg`/`process.env`/réseau.
 */
import { describe, it, expect } from 'vitest'
import { seedBase, isoWeek, RANG_CONTEXT_WEIGHT } from '../taxonMediaSeed'
import { TAXON_RANGS_SUPRA } from '../taxonRang'

describe('RANG_CONTEXT_WEIGHT (AC7)', () => {
  it('couvre les 5 rangs supra', () => {
    for (const rang of TAXON_RANGS_SUPRA) {
      expect(typeof RANG_CONTEXT_WEIGHT[rang]).toBe('number')
    }
  })

  it('poids DISTINCTS entre rangs (divergence inter-niveau garantie)', () => {
    const poids = TAXON_RANGS_SUPRA.map((r) => RANG_CONTEXT_WEIGHT[r])
    expect(new Set(poids).size).toBe(poids.length)
  })
})

describe('seedBase (AC7)', () => {
  it('poids neutre haut : seedBase(regne, 0) = poids(regne)', () => {
    expect(seedBase('regne', 0)).toBe(RANG_CONTEXT_WEIGHT.regne)
  })

  it('= RANG_CONTEXT_WEIGHT[rang] + weekISO', () => {
    expect(seedBase('classe', 12)).toBe(RANG_CONTEXT_WEIGHT.classe + 12)
  })

  it('décalage par rang : phylum vs classe à la même semaine ⇒ seedBase distincts', () => {
    expect(seedBase('phylum', 12)).not.toBe(seedBase('classe', 12))
  })

  it('divergence inter-niveau pour la MÊME espèce et n_photos ≥ 2 (Animalia vs Chordata)', () => {
    // idx = (seedBase + cd_ref) % n_photos ; pour regne vs phylum, l'écart de poids
    // (≠ 0 mod n) garantit un idx différent dès n ≥ 2.
    const cdRef = 60585
    const week = 7
    const nPhotos = 3
    const idxRegne = (seedBase('regne', week) + cdRef) % nPhotos
    const idxPhylum = (seedBase('phylum', week) + cdRef) % nPhotos
    expect(idxRegne).not.toBe(idxPhylum)
  })
})

describe('isoWeek (AC8)', () => {
  it('déterministe : même Date ⇒ même n° (pas de now())', () => {
    const a = isoWeek(new Date('2026-01-05T00:00:00Z'))
    const b = isoWeek(new Date('2026-01-05T00:00:00Z'))
    expect(a).toBe(b)
  })

  it('2026-01-05 (lundi) est en semaine ISO 2 (Jeudi 1er janv. ⇒ semaine 1 finit le 4)', () => {
    expect(isoWeek(new Date('2026-01-05T12:00:00Z'))).toBe(2)
  })

  it('bornes ISO cohérentes : tout n° entre 1 et 53', () => {
    for (const iso of ['2026-01-01', '2026-06-24', '2025-12-31', '2024-12-31', '2020-12-31']) {
      const w = isoWeek(new Date(`${iso}T12:00:00Z`))
      expect(w).toBeGreaterThanOrEqual(1)
      expect(w).toBeLessThanOrEqual(53)
    }
  })

  it('Métrique B : deux semaines consécutives ⇒ seedBase différents (rotation effective)', () => {
    const wa = isoWeek(new Date('2026-06-15T12:00:00Z'))
    const wb = isoWeek(new Date('2026-06-22T12:00:00Z'))
    expect(wa).not.toBe(wb)
    expect(seedBase('phylum', wa)).not.toBe(seedBase('phylum', wb))
  })
})
