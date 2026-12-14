// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Assistant axe-core partagé par les suites E2E (story backlog-admin-21, AC10).
 *
 * Extrait de `e2e/a11y/axe-pages.spec.ts`, qui le répétait à chaque test : balises WCAG, règles
 * désactivées connues, filtre des sévérités bloquantes et rapport des violations. La suite du bac
 * à sable (`e2e/bas/axe-admin-theme-hostile.spec.ts`) l'importe au lieu d'ajouter ses tests dans
 * `axe-pages.spec.ts`, qui tourne sans `SANDBOX_ADMIN_ENABLED`.
 */
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

/** Balises WCAG 2.1 A et AA : le périmètre de toutes les suites. */
export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

/**
 * Règles désactivées connues. `svg-img-alt` : Nivo injecte des `<svg role="img">` sans `<title>`
 * (dette D3, acceptée). Voir l'en-tête de `axe-pages.spec.ts` pour l'historique.
 */
export const KNOWN_A11Y_RULES_TO_DISABLE = ['svg-img-alt']

/** Les sévérités qui font échouer un test : `critical` et `serious`. */
export const IMPACTS_GRAVES: readonly string[] = ['critical', 'serious']

export type ViolationAxe = Awaited<ReturnType<AxeBuilder['analyze']>>['violations'][number]

export function violationsGraves(violations: readonly ViolationAxe[]): ViolationAxe[] {
  return violations.filter((v) => IMPACTS_GRAVES.includes(v.impact ?? ''))
}

/** Écrit les violations dans la sortie d'erreur, une par ligne, avec les sélecteurs fautifs. */
export function signalerViolations(contexte: string, violations: readonly ViolationAxe[]): void {
  if (violations.length === 0) return
  console.error(
    `\n${contexte} : ${violations.length} violation(s) critical/serious :\n` +
      violations
        .map((v) => `  [${v.impact}] ${v.id}: ${v.description}\n    ${v.nodes.map((n) => n.target.join(' ')).join('\n    ')}`)
        .join('\n'),
  )
}

/**
 * Attend la fin des animations FINIES de la page (les boucles infinies, comme le `pulse` du nudge,
 * sont ignorées), cinq secondes au plus.
 *
 * Pourquoi : axe calcule le contraste avec l'opacité RÉELLE des ancêtres. Pendant l'entrée
 * `fade-in-up` (0,6 s) des accueils, l'en-tête est à 0,94 d'opacité : le blanc sur l'accent mesure
 * 4,3:1, contre 4,63:1 une fois l'animation finie. Mesuré le 2026-10-05 sur `/especes` (story
 * `backlog-e2e-reprise-3-a11y-axe`) : la « violation » n'existait qu'au milieu de l'animation.
 */
export async function attendreAnimationsFinies(page: Page): Promise<void> {
  try {
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const fin = Date.now() + 5_000
          const encours = () =>
            document
              .getAnimations()
              .filter(
                (a) =>
                  a.effect?.getComputedTiming().endTime !== Infinity &&
                  (a.playState === 'running' || a.playState === 'pending'),
              )
          // Relit la liste à chaque tour : une animation peut en enchaîner une autre.
          const tour = () => {
            const liste = encours()
            if (liste.length === 0 || Date.now() >= fin) return requestAnimationFrame(() => resolve())
            Promise.all(liste.map((a) => a.finished.catch(() => undefined))).then(tour)
          }
          tour()
        }),
    )
  } catch {
    // Contexte détruit (redirection, gate, 404) : l'audit qui suit rendra son propre verdict.
  }
}

export interface OptionsAudit {
  /** Règles à ne pas lancer (par défaut aucune). */
  desactiver?: readonly string[]
  /** Ne lancer QUE ces règles, à la place des balises WCAG (`color-contrast` seul, par exemple). */
  regles?: readonly string[]
  /** Restreindre l'analyse à ce sélecteur (un bouton survolé, par exemple). */
  inclure?: string
  /** Retirer ce sélecteur de l'analyse : un défaut connu, nommé et suivi ailleurs. */
  exclure?: string
}

/**
 * Lance axe sur la page, une fois ses animations finies, et rend les violations `critical` ou
 * `serious`, déjà signalées dans la sortie d'erreur. Le test garde son `expect(…).toEqual([])`
 * et son message.
 */
export async function auditerAxe(page: Page, contexte: string, options: OptionsAudit = {}): Promise<ViolationAxe[]> {
  await attendreAnimationsFinies(page)
  let axe = new AxeBuilder({ page })
  axe = options.regles ? axe.withRules([...options.regles]) : axe.withTags(WCAG_TAGS)
  if (options.desactiver && options.desactiver.length > 0) axe = axe.disableRules([...options.desactiver])
  if (options.inclure) axe = axe.include(options.inclure)
  if (options.exclure) axe = axe.exclude(options.exclure)
  const graves = violationsGraves((await axe.analyze()).violations)
  signalerViolations(contexte, graves)
  return graves
}
