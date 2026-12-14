// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-2.2 (AC4, D3) — le stub `ResizeObserver` global du setup Vitest.
 *
 * ⚠️ **Pourquoi il existe.** jsdom ne fournit AUCUN `ResizeObserver`, et le dépôt n'en
 * stubait aucun globalement avant cette story (fait F3). Or `MobileScrollContainer`
 * construit un `new ResizeObserver(...)` dès que `minWidth` est défini, et 28-2.2 le monte
 * au site de rendu unique des fiches : à partir de là, **toute** carte de fiche à palier
 * lève un `ReferenceError` dans les tests unitaires qui la montent — et le message
 * (`ResizeObserver is not defined`, levé depuis un `useEffect`) ne désigne ni la carte, ni
 * la story, ni la ligne ajoutée.
 *
 * ⛔ **Le remède n'est PAS une garde dans le composant.** Un
 * `if (typeof ResizeObserver === 'undefined') return` dans `MobileScrollContainer` serait
 * du code de PRODUCTION affaibli pour faire taire l'OUTILLAGE de test — et cette branche
 * serait alors le seul chemin jamais exercé en jsdom, donc le composant deviendrait non
 * testable en unitaire pour toujours.
 *
 * ⛔ **Le stub ne doit RIEN déclencher** — `observe`/`unobserve`/`disconnect` sont trois
 * `noop`, point final. Ce que l'inertie achète est le DÉTERMINISME : un rappel spontané
 * poserait un `setState` hors de tout `act()`, donc un avertissement React sur un fichier
 * qui n'a rien demandé, et une mesure dépendante de l'ordonnancement.
 * ⛔ **Ce qu'elle n'achète PAS, contrairement à la décision D3 de la story** : elle
 * n'empêche pas `defile` de valoir `true` sous les tests. L'effet de `MobileScrollContainer`
 * appelle `mesurer()` **directement**, avant de construire son observateur, et `clientWidth`
 * vaut 0 en jsdom ⇒ `0 < minWidth` est toujours vrai. Une clé à PALIER se rend donc en mode
 * défilant en unitaire, stub inerte ou non — mesuré le 2026-09-05. L'assertion-témoin d'AC3
 * n'en dépend pas : elle porte sur une clé `'fluide'`, où le composant sort avant tout effet.
 *
 * ⛔ **Fonctions SIMPLES, jamais `vi.fn`** (patron du stub `<canvas>`, `setup.ts:22-35`) : un
 * `vi.resetAllMocks()` posé dans un `afterEach` d'un AUTRE fichier réinitialiserait un mock
 * partagé, et le stub cesserait de tenir sa promesse au milieu de la suite — échec muet,
 * dépendant de l'ordre des fichiers.
 */
import { describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '../stripComments'

const SETUP = path.join(__dirname, '..', 'setup.ts')

describe('28-2.2 / AC4 — le stub `ResizeObserver` est présent au runtime', () => {
  it('`globalThis.ResizeObserver` existe dans l’environnement de test', () => {
    expect(
      typeof globalThis.ResizeObserver,
      'jsdom n’en fournit aucun : sans le stub de `src/test/setup.ts`, toute carte de fiche ' +
        'à palier lève `ResizeObserver is not defined` depuis un `useEffect`.',
    ).toBe('function')
  })

  it('il est INERTE : `observe()` ne déclenche jamais le rappel', async () => {
    let appels = 0
    const ro = new globalThis.ResizeObserver(() => {
      appels++
    })
    ro.observe(document.createElement('div'))
    // Une microtâche ET un tour de boucle : un rappel différé compte comme un rappel.
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, 0))
    ro.unobserve(document.createElement('div'))
    ro.disconnect()
    expect(
      appels,
      'un rappel spontané poserait un `setState` hors de tout `act()` — avertissement React ' +
        'sur un fichier qui n’a rien demandé, et mesure dépendante de l’ordonnancement.',
    ).toBe(0)
  })

  it('il n’est PAS DÉSARMABLE : ses méthodes ne sont pas des mocks Vitest', () => {
    const ro = new globalThis.ResizeObserver(() => {})
    for (const nom of ['observe', 'unobserve', 'disconnect'] as const) {
      expect(
        vi.isMockFunction(ro[nom]),
        `\`${nom}\` est un \`vi.fn\` : un \`vi.resetAllMocks()\` d’un AUTRE fichier le ` +
          'réinitialiserait, et le stub cesserait de tenir au milieu de la suite.',
      ).toBe(false)
    }
    // Le geste réel qui casserait un stub à base de `vi.fn`.
    vi.resetAllMocks()
    expect(() => new globalThis.ResizeObserver(() => {}).observe(document.body)).not.toThrow()
  })
})

describe('28-2.2 / AC4 — la FORME du stub dans `setup.ts` (D3)', () => {
  const source = fs.readFileSync(SETUP, 'utf8')
  /** ⛔ Le rideau lit du CODE, jamais des commentaires : la docstring du stub `<canvas>`
   *  cite `vi.fn` en toutes lettres pour dire pourquoi il ne s'écrit pas ainsi. Sans le
   *  découpage, la garde tirerait sur la mémoire qu'elle est censée protéger (précédent
   *  exact : revue adverse de 28-2.1, « R1 lisait les commentaires »). */
  const code = stripComments(source)

  it('la pose est CONDITIONNELLE (elle n’écrase jamais un stub local plus riche)', () => {
    expect(
      code,
      '`MobileScrollContainer.test.tsx` installe son PROPRE `ResizeObserver` (qui garde le ' +
        'rappel et l’expose) puis restaure `globalThis.ResizeObserver`. Une pose ' +
        'inconditionnelle ici serait sans effet sur lui, mais la condition dit l’intention et ' +
        'protège tout futur stub local.',
    ).toMatch(/typeof\s+globalThis\.ResizeObserver\s*===\s*'undefined'/)
  })

  it('aucun `vi.fn` dans le fichier de setup', () => {
    expect(
      code,
      'les stubs du setup sont des fonctions SIMPLES : un `vi.resetAllMocks()` d’un autre ' +
        'fichier ne doit pas pouvoir les désarmer (raison déjà écrite pour le stub `<canvas>`).',
    ).not.toMatch(/\bvi\.fn\b/)
  })
})
