// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Auto-test du helper `mockIntersectionObserver` (story 28-3.2, T1 / AC7).
 *
 * ⚠️ **Pourquoi un helper PARTAGÉ, et pas un stub local par fichier.** `useCurrentSection`
 * (28-3.2) et le chipset groupé (28-3.4) observent la même chose de la même façon. Deux stubs
 * maison divergeraient sur le seul détail qui compte — *qu'est-ce qu'une entrée ?* — et les
 * deux suites resteraient vertes en décrivant deux comportements différents. C'est la même
 * raison qui a fait de `stripComments` un module partagé après sept copies maison.
 *
 * ⛔ **Il n'est PAS posé dans `src/test/setup.ts`.** Le setup ne porte que ce qui casse
 * PARTOUT (le stub `<canvas>`, le `ResizeObserver` de `MobileScrollContainer`). Un
 * `IntersectionObserver` global et inerte rendrait au contraire muette la seule garde de
 * production qui existe aujourd'hui (`typeof IntersectionObserver !== 'undefined'`,
 * `ChoroplethTaxoSearch.tsx:267`) : la branche « pas d'observateur » cesserait d'être
 * exerçable, et personne ne le verrait.
 *
 * ⛔ **`emettre()` refuse une cible NON OBSERVÉE, et c'est l'anti-tautologie du helper.** Un
 * mock permissif laisserait un test « prouver » que le hook réagit à un nœud qu'il n'a jamais
 * observé — c'est-à-dire prouver l'inverse de ce qu'il croit prouver. Un vrai
 * `IntersectionObserver` ne rapporte que ce qu'on lui a donné ; celui-ci non plus.
 *
 * ⛔ **Fonctions SIMPLES, jamais `vi.fn`** (doctrine du stub `<canvas>` et du stub
 * `ResizeObserver`, `setup.ts`) : un `vi.resetAllMocks()` posé dans un `afterEach` d'un autre
 * fichier désarmerait le helper au milieu de la suite, et l'échec dépendrait de l'ordre des
 * fichiers.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mockIntersectionObserver } from '../mockIntersectionObserver'

let controleur: ReturnType<typeof mockIntersectionObserver> | null = null

afterEach(() => {
  controleur?.restaurer()
  controleur = null
})

describe('28-3.2 / T1 — le helper installe et restaure', () => {
  it('pose un `IntersectionObserver` là où jsdom n’en fournit aucun, et le RETIRE ensuite', () => {
    const avant = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver
    const c = mockIntersectionObserver()
    expect(typeof globalThis.IntersectionObserver, 'le helper n’a rien posé').toBe('function')
    c.restaurer()
    expect(
      (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver,
      'restaurer() doit rendre l’environnement à son état d’avant — sinon la garde ' +
        '`typeof IntersectionObserver !== "undefined"` de `ChoroplethTaxoSearch` devient ' +
        'inexerçable dans tous les fichiers exécutés APRÈS celui-ci.',
    ).toBe(avant)
  })

  it('capture le rappel, les options et les cibles observées', () => {
    controleur = mockIntersectionObserver()
    const el = document.createElement('div')
    const io = new IntersectionObserver(() => {}, { rootMargin: '-40% 0px -55% 0px', threshold: 0 })
    io.observe(el)
    const inst = controleur.seul()
    expect(inst.options?.rootMargin).toBe('-40% 0px -55% 0px')
    expect(inst.options?.threshold).toBe(0)
    expect(inst.observes).toEqual([el])
  })
})

describe('28-3.2 / T1 — `emettre()` est fidèle à un vrai observateur', () => {
  it('livre les entrées au rappel, avec `target` et `isIntersecting`', () => {
    controleur = mockIntersectionObserver()
    const a = document.createElement('div')
    const recu: Array<{ t: Element; v: boolean }> = []
    const io = new IntersectionObserver((entrees) => {
      for (const e of entrees) recu.push({ t: e.target, v: e.isIntersecting })
    })
    io.observe(a)
    controleur.emettre([{ cible: a, visible: true }])
    expect(recu).toEqual([{ t: a, v: true }])
  })

  it('passe l’OBSERVATEUR en second argument (signature réelle du rappel)', () => {
    controleur = mockIntersectionObserver()
    const a = document.createElement('div')
    let second: unknown = 'jamais appelé'
    const io = new IntersectionObserver((_e, obs) => {
      second = obs
    })
    io.observe(a)
    controleur.emettre([{ cible: a, visible: true }])
    expect(second).toBe(io)
  })

  it('⛔ REFUSE une cible non observée — sinon un test prouverait l’inverse de ce qu’il croit', () => {
    controleur = mockIntersectionObserver()
    const observe = document.createElement('div')
    const jamais = document.createElement('div')
    const io = new IntersectionObserver(() => {})
    io.observe(observe)
    expect(() => controleur!.emettre([{ cible: jamais, visible: true }])).toThrow(/non observée/i)
  })

  it('`unobserve` et `disconnect` retirent réellement les cibles', () => {
    controleur = mockIntersectionObserver()
    const a = document.createElement('div')
    const b = document.createElement('div')
    const io = new IntersectionObserver(() => {})
    io.observe(a)
    io.observe(b)
    io.unobserve(a)
    expect(controleur.seul().observes).toEqual([b])
    io.disconnect()
    expect(controleur.seul().observes).toEqual([])
    expect(controleur.seul().deconnecte, 'disconnect() doit être OBSERVABLE : c’est ce que D11 ' +
      'exige de vérifier au démontage du hook.').toBe(true)
  })
})

describe('28-3.2 / T1 — `seul()` fait respecter « un seul observateur » (D11)', () => {
  it('échoue quand AUCUN observateur n’a été construit', () => {
    controleur = mockIntersectionObserver()
    expect(() => controleur!.seul()).toThrow(/aucun/i)
  })

  it('échoue quand DEUX observateurs coexistent — le mode d’échec silencieux de D11', () => {
    controleur = mockIntersectionObserver()
    new IntersectionObserver(() => {})
    new IntersectionObserver(() => {})
    expect(() => controleur!.seul()).toThrow(/2/)
  })
})

describe('28-3.2 / T1 — il n’est pas désarmable', () => {
  it('ses méthodes ne sont pas des mocks Vitest', () => {
    controleur = mockIntersectionObserver()
    const io = new IntersectionObserver(() => {})
    for (const nom of ['observe', 'unobserve', 'disconnect'] as const) {
      expect(
        vi.isMockFunction(io[nom]),
        `\`${nom}\` est un \`vi.fn\` : un \`vi.resetAllMocks()\` d’un AUTRE fichier le ` +
          'réinitialiserait au milieu de la suite.',
      ).toBe(false)
    }
    vi.resetAllMocks()
    expect(() => new IntersectionObserver(() => {}).observe(document.body)).not.toThrow()
  })
})
