// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `IntersectionObserver` de test — helper **partagé** (story 28-3.2, T1).
 *
 * jsdom n'en fournit aucun, et `src/test/setup.ts` n'en pose aucun (fait F8 de la story).
 * Ce module est la source unique du stub, consommé par `useCurrentSection` (28-3.2) et
 * destiné au chipset groupé (28-3.4).
 *
 * ⛔ **Il n'est PAS posé globalement dans `setup.ts`.** Le setup ne porte que ce qui casse
 * PARTOUT. Un `IntersectionObserver` global rendrait au contraire inexerçable la seule garde
 * de production qui existe aujourd'hui (`typeof IntersectionObserver !== 'undefined'`,
 * `ChoroplethTaxoSearch.tsx:267`) — et cette branche protège le navigateur, pas les tests.
 *
 * ⛔ **Fonctions SIMPLES, jamais `vi.fn`** : doctrine du stub `<canvas>` et du stub
 * `ResizeObserver` de `setup.ts`. Un `vi.resetAllMocks()` posé par un AUTRE fichier
 * désarmerait un stub à base de mocks au milieu de la suite, et l'échec dépendrait de l'ordre
 * des fichiers.
 *
 * ⛔ **`emettre()` refuse une cible non observée.** C'est l'anti-tautologie du helper : un
 * mock permissif laisserait un test « prouver » que le hook réagit à un nœud qu'il n'a jamais
 * observé, c'est-à-dire prouver l'inverse de ce qu'il croit prouver. Un vrai observateur ne
 * rapporte que ce qu'on lui a confié.
 *
 * ⚠️ **Appeler `restaurer()` dans un `afterEach`.** Sans lui, `globalThis.IntersectionObserver`
 * reste posé pour tous les fichiers exécutés après, et la garde de `ChoroplethTaxoSearch`
 * cesse d'être exerçable — silencieusement.
 */

/** Une instance capturée. Lecture seule côté test : on observe, on ne pilote pas. */
export interface FauxIntersectionObserver {
  readonly rappel: IntersectionObserverCallback
  readonly options: IntersectionObserverInit | undefined
  /** Les cibles actuellement observées, dans l'ordre d'`observe()`. */
  readonly observes: Element[]
  /** `disconnect()` a-t-il été appelé ? C'est ce que D11 exige de vérifier au démontage. */
  readonly deconnecte: boolean
}

export interface EntreeSimulee {
  readonly cible: Element
  readonly visible: boolean
}

export interface ControleurIntersectionObserver {
  /** Toutes les instances construites depuis l'installation, dans l'ordre. */
  readonly instances: readonly FauxIntersectionObserver[]
  /**
   * L'unique instance construite. Lève si 0 ou ≥ 2.
   *
   * ⚠️ Ce n'est pas une commodité : « deux observateurs montés en parallèle » est le mode
   * d'échec **silencieux** que D11 nomme (rien ne casse, ils peuvent diverger d'une section).
   * L'exiger ici est ce qui le rend visible.
   */
  seul(): FauxIntersectionObserver
  /** Livre des entrées au rappel d'une instance (la seule, par défaut). */
  emettre(entrees: readonly EntreeSimulee[], instance?: FauxIntersectionObserver): void
  /** Rend `globalThis.IntersectionObserver` à son état d'avant l'installation. */
  restaurer(): void
}

/** ⚠️ `IntersectionObserver` est NON optionnel sur `globalThis` d'après les lib DOM : sans
 *  cet élargissement, `delete g.IntersectionObserver` — le geste exact de `restaurer()` quand
 *  la clé n'existait pas — ne compile pas (TS2790). */
type GlobalAvecIO = typeof globalThis & { IntersectionObserver?: typeof IntersectionObserver }

export function mockIntersectionObserver(): ControleurIntersectionObserver {
  const g = globalThis as GlobalAvecIO
  const avaitLaCle = 'IntersectionObserver' in g
  const ancien = g.IntersectionObserver

  const instances: FauxIntersectionObserver[] = []

  class FauxIO implements IntersectionObserver {
    readonly root: Element | Document | null = null
    readonly rootMargin: string
    // Exigée par les types du DOM de TypeScript 6.0 (`IntersectionObserver.scrollMargin`), qui typent
    // aussi l'option (`IntersectionObserverInit.scrollMargin`) : elle suit ses options, comme `rootMargin`.
    readonly scrollMargin: string
    readonly thresholds: ReadonlyArray<number>
    readonly rappel: IntersectionObserverCallback
    readonly options: IntersectionObserverInit | undefined
    observes: Element[] = []
    deconnecte = false

    constructor(rappel: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.rappel = rappel
      this.options = options
      this.rootMargin = options?.rootMargin ?? '0px'
      this.scrollMargin = options?.scrollMargin ?? '0px'
      const t = options?.threshold
      this.thresholds = Array.isArray(t) ? t : [t ?? 0]
      instances.push(this as unknown as FauxIntersectionObserver)
    }

    observe(cible: Element): void {
      if (!this.observes.includes(cible)) this.observes.push(cible)
    }

    unobserve(cible: Element): void {
      this.observes = this.observes.filter((e) => e !== cible)
    }

    disconnect(): void {
      this.observes = []
      this.deconnecte = true
    }

    takeRecords(): IntersectionObserverEntry[] {
      return []
    }
  }

  g.IntersectionObserver = FauxIO as unknown as typeof IntersectionObserver

  const seul = (): FauxIntersectionObserver => {
    if (instances.length !== 1) {
      throw new Error(
        instances.length === 0
          ? 'mockIntersectionObserver.seul() : aucun observateur construit. Le hook n’en a ' +
            'monté aucun (garde `typeof` prise ? effet non exécuté ?).'
          : `mockIntersectionObserver.seul() : ${instances.length} observateurs coexistent. ` +
            'D11 en exige UN par page : deux ne cassent rien de visible et peuvent diverger ' +
            'd’une section pendant un défilement rapide.',
      )
    }
    return instances[0]
  }

  return {
    instances,
    seul,
    emettre(entrees, instance) {
      const cible = instance ?? seul()
      for (const e of entrees) {
        if (!cible.observes.includes(e.cible)) {
          throw new Error(
            'mockIntersectionObserver.emettre() : cible non observée. Un vrai ' +
              'IntersectionObserver ne rapporte que ce qu’on lui a confié — émettre sur un ' +
              'nœud jamais passé à `observe()` ferait « passer » un test qui prouve l’inverse ' +
              'de ce qu’il croit prouver.',
          )
        }
      }
      const payload = entrees.map(
        (e) =>
          ({
            target: e.cible,
            isIntersecting: e.visible,
            intersectionRatio: e.visible ? 1 : 0,
            time: 0,
            boundingClientRect: e.cible.getBoundingClientRect(),
            intersectionRect: e.cible.getBoundingClientRect(),
            rootBounds: null,
          }) as IntersectionObserverEntry,
      )
      cible.rappel(payload, cible as unknown as IntersectionObserver)
    },
    restaurer() {
      if (avaitLaCle) g.IntersectionObserver = ancien
      // ⚠️ Le cast est nécessaire : `IntersectionObserver` est NON optionnel sur `globalThis`
      // d'après les lib DOM, et `delete` refuse une propriété requise (TS2790). Le retirer
      // vraiment est ce qui rend `restaurer()` honnête sous jsdom, où la clé n'existait pas.
      else delete (g as { IntersectionObserver?: unknown }).IntersectionObserver
    },
  }
}
