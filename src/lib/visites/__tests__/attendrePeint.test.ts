// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-10-etape-resultat` (D10-1, AC1) : attendre qu'un changement soit peint.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { attendrePeint, type SourceSignal } from '../attendrePeint'
import { DELAI_PRET_SECOURS_MS } from '../constantes'

/** Un signal qu'on lève à la main. */
function signalManuel(initial = false) {
  let vrai = initial
  const rappels = new Set<() => void>()
  const source: SourceSignal = {
    lire: () => vrai,
    abonner: (r) => {
      rappels.add(r)
      return () => {
        rappels.delete(r)
      }
    },
  }
  return {
    source,
    lever() {
      vrai = true
      for (const r of [...rappels]) r()
    },
    abonnes: () => rappels.size,
  }
}

/** Des images qu'on fait défiler à la main, une par appel de `image()`. */
function imagesManuelles() {
  let suivant = 1
  const enAttente = new Map<number, () => void>()
  return {
    raf: (cb: () => void) => {
      const id = suivant++
      enAttente.set(id, cb)
      return id
    },
    caf: (id: number) => {
      enAttente.delete(id)
    },
    image() {
      const lot = [...enAttente.entries()]
      enAttente.clear()
      for (const [, cb] of lot) cb()
    },
    restantes: () => enAttente.size,
  }
}

async function etat(p: Promise<unknown>): Promise<'resolue' | 'en attente'> {
  let r: 'resolue' | 'en attente' = 'en attente'
  void p.then(() => {
    r = 'resolue'
  })
  // Deux tours de microtâches : une promesse résolue a eu le temps d'appeler son `then`.
  await Promise.resolve()
  await Promise.resolve()
  return r
}

afterEach(() => {
  vi.useRealTimers()
})

describe('visites · attendrePeint (D10-1, AC1)', () => {
  it('ne résout pas tant que le signal est faux, puis après le signal et deux images', async () => {
    vi.useFakeTimers()
    const s = signalManuel()
    const im = imagesManuelles()
    const p = attendrePeint(s.source, { raf: im.raf, caf: im.caf })
    expect(await etat(p)).toBe('en attente')
    im.image()
    expect(await etat(p)).toBe('en attente')

    s.lever()
    expect(await etat(p)).toBe('en attente')
    im.image()
    expect(await etat(p)).toBe('en attente')
    im.image()
    expect(await p).toBe('peint')
    expect(s.abonnes()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('signal déjà vrai à l’entrée : aucune attente du signal, seulement les deux images', async () => {
    vi.useFakeTimers()
    const s = signalManuel(true)
    const im = imagesManuelles()
    const p = attendrePeint(s.source, { raf: im.raf, caf: im.caf })
    expect(s.abonnes()).toBe(0)
    im.image()
    im.image()
    expect(await p).toBe('peint')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('résout au délai de secours si le signal n’arrive jamais', async () => {
    vi.useFakeTimers()
    const s = signalManuel()
    const im = imagesManuelles()
    const p = attendrePeint(s.source, { raf: im.raf, caf: im.caf })
    vi.advanceTimersByTime(DELAI_PRET_SECOURS_MS - 1)
    expect(await etat(p)).toBe('en attente')
    vi.advanceTimersByTime(1)
    expect(await p).toBe('secours')
    expect(s.abonnes()).toBe(0)
  })

  it('le secours tombe aussi pendant les deux images, et les annule', async () => {
    vi.useFakeTimers()
    const s = signalManuel()
    const im = imagesManuelles()
    const p = attendrePeint(s.source, { raf: im.raf, caf: im.caf, delaiSecoursMs: 100 })
    s.lever()
    vi.advanceTimersByTime(100)
    expect(await p).toBe('secours')
    expect(im.restantes()).toBe(0)
  })

  it('annulée : ne résout plus rien, ne laisse ni minuteur, ni abonnement, ni image', async () => {
    vi.useFakeTimers()
    const s = signalManuel()
    const im = imagesManuelles()
    const ctrl = new AbortController()
    const p = attendrePeint(s.source, { raf: im.raf, caf: im.caf, signal: ctrl.signal })
    s.lever()
    ctrl.abort()
    expect(vi.getTimerCount()).toBe(0)
    expect(s.abonnes()).toBe(0)
    expect(im.restantes()).toBe(0)
    im.image()
    im.image()
    vi.advanceTimersByTime(DELAI_PRET_SECOURS_MS * 2)
    expect(await etat(p)).toBe('en attente')
  })

  it('annulée pendant l’attente du signal : un signal tardif ne fait rien', async () => {
    vi.useFakeTimers()
    const s = signalManuel()
    const im = imagesManuelles()
    const ctrl = new AbortController()
    const p = attendrePeint(s.source, { raf: im.raf, caf: im.caf, signal: ctrl.signal })
    ctrl.abort()
    s.lever()
    expect(im.restantes()).toBe(0)
    expect(await etat(p)).toBe('en attente')
  })

  it('déjà annulée à l’entrée : rien n’est branché', async () => {
    vi.useFakeTimers()
    const s = signalManuel(true)
    const im = imagesManuelles()
    const ctrl = new AbortController()
    ctrl.abort()
    const p = attendrePeint(s.source, { raf: im.raf, caf: im.caf, signal: ctrl.signal })
    expect(im.restantes()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(await etat(p)).toBe('en attente')
  })
})
