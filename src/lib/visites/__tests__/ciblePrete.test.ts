// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-13-retours-2026-10-29` (retours du 2026-10-30) : la bulle n'arrive qu'une
 * fois la cible chargée. Une cible est prête quand ni elle ni ses cadres ne portent de chargement
 * (`aria-busy="true"`) et que leur contenu est resté calme `calmeMs` ; au plafond, prête quand même.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { attendreCiblePrete } from '../ciblePrete'

beforeEach(() => {
  vi.useFakeTimers()
  document.body.replaceChildren()
})
afterEach(() => vi.useRealTimers())

function element(): HTMLElement {
  const el = document.createElement('div')
  document.body.appendChild(el)
  return el
}

/** Laisse passer le temps ET les rappels du MutationObserver (microtâches). */
async function avancer(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
}

describe('visites · attendreCiblePrete', () => {
  it('une cible calme et sans chargement : prête après la période de calme, pas avant', async () => {
    const fait = vi.fn()
    void attendreCiblePrete([element()], { calmeMs: 250, maxMs: 4000 }).promesse.then(fait)
    await avancer(200)
    expect(fait).not.toHaveBeenCalled()
    await avancer(60)
    expect(fait).toHaveBeenCalledWith('prete')
  })

  it('un graphique en chargement (`aria-busy`) dans la cible : attendue tant qu’il charge', async () => {
    const cible = element()
    const chargement = document.createElement('div')
    chargement.setAttribute('aria-busy', 'true')
    cible.appendChild(chargement)
    const fait = vi.fn()
    void attendreCiblePrete([cible], { calmeMs: 250, maxMs: 4000 }).promesse.then(fait)
    await avancer(1000)
    expect(fait).not.toHaveBeenCalled()
    // Le code du graphique est arrivé : le dessin remplace l'attente.
    chargement.remove()
    cible.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
    await avancer(100)
    expect(fait).not.toHaveBeenCalled()
    await avancer(200)
    expect(fait).toHaveBeenCalledWith('prete')
  })

  it('un cadre encore en chargement retient la cible', async () => {
    const cible = element()
    const cadre = element()
    cadre.setAttribute('aria-busy', 'true')
    const fait = vi.fn()
    void attendreCiblePrete([cible, cadre], { calmeMs: 250, maxMs: 4000 }).promesse.then(fait)
    await avancer(1000)
    expect(fait).not.toHaveBeenCalled()
    cadre.removeAttribute('aria-busy')
    await avancer(300)
    expect(fait).toHaveBeenCalledWith('prete')
  })

  it('un contenu qui s’anime repousse la fin du calme', async () => {
    const cible = element()
    const fait = vi.fn()
    void attendreCiblePrete([cible], { calmeMs: 250, maxMs: 4000 }).promesse.then(fait)
    for (let i = 0; i < 5; i++) {
      await avancer(150)
      cible.setAttribute('data-image', String(i))
    }
    expect(fait).not.toHaveBeenCalled()
    await avancer(300)
    expect(fait).toHaveBeenCalledWith('prete')
  })

  it('au plafond, prête quand même (un chargement qui ne finit pas ne bloque jamais la visite)', async () => {
    const cible = element()
    cible.setAttribute('aria-busy', 'true')
    const fait = vi.fn()
    void attendreCiblePrete([cible], { calmeMs: 250, maxMs: 4000 }).promesse.then(fait)
    await avancer(4000)
    expect(fait).toHaveBeenCalledWith('plafond')
  })

  it('annulée : ne résout plus, et n’écoute plus rien', async () => {
    const cible = element()
    const fait = vi.fn()
    const attente = attendreCiblePrete([cible], { calmeMs: 250, maxMs: 4000 })
    void attente.promesse.then(fait)
    attente.annuler()
    await avancer(5000)
    expect(fait).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
