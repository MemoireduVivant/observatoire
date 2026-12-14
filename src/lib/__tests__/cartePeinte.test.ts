// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-10-etape-resultat` (D10-4, AC4) : le signal « carte peinte » n'est émis
 * que pour la source et le type de zone attendus, et jamais sur un `idle` de l'ancienne carte.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  abonnerCartePeinte,
  armerCartePeinte,
  lireCartePeinte,
  reinitialiserCartePeinte,
  signalerCartePeinte,
  type CarteObservable,
} from '../cartePeinte'

type Rappel = (e: { sourceId?: string }) => void

/** Une carte factice : on y émet `sourcedata` et `idle` à la main. */
function carteFactice() {
  const ecouteurs = new Map<string, Set<Rappel>>()
  const chargees = new Set<string>()
  const carte: CarteObservable = {
    on(ev, r) {
      if (!ecouteurs.has(ev)) ecouteurs.set(ev, new Set())
      ecouteurs.get(ev)!.add(r)
    },
    off(ev, r) {
      ecouteurs.get(ev)?.delete(r)
    },
    isSourceLoaded: (id) => chargees.has(id),
  }
  return {
    carte,
    emettre(ev: string, e: { sourceId?: string } = {}) {
      for (const r of [...(ecouteurs.get(ev) ?? [])]) r(e)
    },
    charger(id: string) {
      chargees.add(id)
    },
    nbEcouteurs: () => [...ecouteurs.values()].reduce((n, s) => n + s.size, 0),
  }
}

beforeEach(() => {
  reinitialiserCartePeinte()
})

describe('cartePeinte · armerCartePeinte (AC4)', () => {
  it('source chargée puis idle : émet le type de zone armé, une seule fois', () => {
    const f = carteFactice()
    const surPeinte = vi.fn()
    armerCartePeinte(f.carte, { source: 'communes', typeZone: 'pnr', surPeinte })
    f.charger('communes')
    f.emettre('sourcedata', { sourceId: 'communes' })
    expect(surPeinte).not.toHaveBeenCalled()
    f.emettre('idle')
    f.emettre('idle')
    expect(surPeinte).toHaveBeenCalledTimes(1)
    expect(surPeinte).toHaveBeenCalledWith('pnr')
    expect(f.nbEcouteurs()).toBe(0)
  })

  it('un idle avant que la source soit chargée ne compte pas : c’est l’ancienne carte', () => {
    const f = carteFactice()
    const surPeinte = vi.fn()
    armerCartePeinte(f.carte, { source: 'communes', typeZone: 'pnr', surPeinte })
    f.emettre('idle')
    // La source annonce une donnée, mais pas encore chargée (le worker travaille).
    f.emettre('sourcedata', { sourceId: 'communes' })
    f.emettre('idle')
    expect(surPeinte).not.toHaveBeenCalled()
    f.charger('communes')
    f.emettre('sourcedata', { sourceId: 'communes' })
    f.emettre('idle')
    expect(surPeinte).toHaveBeenCalledTimes(1)
  })

  it('une autre source (fond, relief) ne déclenche rien', () => {
    const f = carteFactice()
    const surPeinte = vi.fn()
    armerCartePeinte(f.carte, { source: 'communes', typeZone: 'pnr', surPeinte })
    f.charger('relief')
    f.charger('communes')
    f.emettre('sourcedata', { sourceId: 'relief' })
    f.emettre('sourcedata', {})
    f.emettre('idle')
    expect(surPeinte).not.toHaveBeenCalled()
  })

  it('coupé avant la fin (type changé, démontage) : plus rien n’est émis, plus rien n’écoute', () => {
    const f = carteFactice()
    const surPeinte = vi.fn()
    const couper = armerCartePeinte(f.carte, { source: 'communes', typeZone: 'pnr', surPeinte })
    f.charger('communes')
    f.emettre('sourcedata', { sourceId: 'communes' })
    couper()
    f.emettre('idle')
    expect(surPeinte).not.toHaveBeenCalled()
    expect(f.nbEcouteurs()).toBe(0)
  })

  it('isSourceLoaded qui jette (source retirée) : on attend la suivante, sans exception', () => {
    const f = carteFactice()
    f.carte.isSourceLoaded = () => {
      throw new Error('There is no source with this ID')
    }
    const surPeinte = vi.fn()
    armerCartePeinte(f.carte, { source: 'communes', typeZone: 'pnr', surPeinte })
    expect(() => f.emettre('sourcedata', { sourceId: 'communes' })).not.toThrow()
    f.emettre('idle')
    expect(surPeinte).not.toHaveBeenCalled()
  })
})

describe('cartePeinte · le fait publié', () => {
  it('garde le dernier type peint et prévient les abonnés', () => {
    expect(lireCartePeinte()).toBeNull()
    const rappel = vi.fn()
    const desabonner = abonnerCartePeinte(rappel)
    signalerCartePeinte('com')
    signalerCartePeinte('pnr')
    expect(lireCartePeinte()).toBe('pnr')
    expect(rappel).toHaveBeenCalledTimes(2)
    desabonner()
    signalerCartePeinte('epci')
    expect(rappel).toHaveBeenCalledTimes(2)
  })
})
