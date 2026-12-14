// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story prep-postepic16-9 AC5/AC8 — gouvernance + dimensionnement de la visu fiche-native
 * `fiche.accumulationObs` (accumulation d'observations, Option B). Capability espèce+taxon,
 * largeur full, ordre de lecture 35 (zone temporelle), hauteur > 0, présence dans le chipset
 * des 2 contextes, ABSENCE du seed par défaut (opt-in, defaultVisible:false).
 */
import { describe, it, expect } from 'vitest'
import { ficheStatWidth, ficheReadingOrder, ficheVisuLabel, FICHE_DEFAULT_VISIBLE } from '../registry'
import { availableContextsForKey } from '@/lib/visu/toggleableVisu'
import { fichePromotedHeight } from '@/lib/chartHeights'
import { ficheAnalyticalKeys, seedFicheVisibilityAdmin, ficheGetColSpan } from '@/lib/visu/ficheVisibility'

const KEY = 'fiche.accumulationObs'

describe('prep-postepic16-9 — visu fiche-native fiche.accumulationObs', () => {
  it('AC5 — capability espèce + taxon', () => {
    expect(availableContextsForKey(KEY).sort()).toEqual(['espece', 'taxon'])
  })

  it('AC5 — label propre « Accumulation d\'observations »', () => {
    expect(ficheVisuLabel(KEY)).toBe("Accumulation d'observations")
  })

  it('AC8 — largeur full (registre natif)', () => {
    expect(ficheStatWidth(KEY)).toBe('full')
  })

  it('AC5 — ordre de lecture 35 (entre observationsAnnuelles=30 et calendarObs=40)', () => {
    expect(ficheReadingOrder(KEY)).toBe(35)
    expect(ficheReadingOrder(KEY)).toBeGreaterThan(ficheReadingOrder('observationsAnnuelles'))
    expect(ficheReadingOrder(KEY)).toBeLessThan(ficheReadingOrder('calendarObs'))
  })

  it('AC8 — hauteur responsive > 0 (filet {360,360}, jamais carte effondrée)', () => {
    const h = fichePromotedHeight(KEY)
    expect(h.base).toBeGreaterThan(0)
    expect(h.sm).toBeGreaterThan(0)
  })

  it('AC5 — présente dans le chipset analytique des 2 contextes', () => {
    expect(ficheAnalyticalKeys('espece', {}, [])).toContain(KEY)
    expect(ficheAnalyticalKeys('taxon', {}, [])).toContain(KEY)
  })

  it('T6 — layout full : col-span-1 lg:col-span-2, pas de demi-case orpheline', () => {
    expect(ficheGetColSpan(['fiche.accumulationObs', 'observationsAnnuelles'], 'fiche.accumulationObs'))
      .toBe('col-span-1 lg:col-span-2')
  })

  it('AC5 — opt-in : ABSENTE du seed par défaut (defaultVisible:false, hors FICHE_DEFAULT_VISIBLE)', () => {
    expect(FICHE_DEFAULT_VISIBLE.espece.has(KEY)).toBe(false)
    expect(FICHE_DEFAULT_VISIBLE.taxon.has(KEY)).toBe(false)
    expect(seedFicheVisibilityAdmin('espece', {}, []).statsOrder).not.toContain(KEY)
    expect(seedFicheVisibilityAdmin('taxon', {}, []).statsOrder).not.toContain(KEY)
  })
})
