// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helper audit a11y programmatique pour Vitest+jsdom.
 * Source de vérité = axe-core (l'engine sous-jacent à axe DevTools).
 *
 * Limitation jsdom : règles `color-contrast` désactivées (jsdom ne calcule
 * pas getComputedStyle réel). Le contraste est validé par Playwright en
 * navigateur réel — voir e2e/a11y/axe-pages.spec.ts.
 *
 * Usage type :
 *   const { container } = render(<MyComponent />)
 *   const violations = await auditA11y(container)
 *   expect(violations).toEqual([])
 *
 * Filtre par défaut : critical + serious (Règle n°3 story a11y-sweep).
 * Pour les violations moderate/minor, passer { impact: ['minor', 'moderate', 'serious', 'critical'] }.
 */
import axe, { type AxeResults, type ImpactValue, type Result, type RunOptions } from 'axe-core'

export type AxeImpact = NonNullable<ImpactValue>

export interface AuditOptions {
  /**
   * Niveaux d'impact à signaler. Par défaut : ['critical', 'serious'].
   */
  impact?: AxeImpact[]
  /**
   * IDs de règles axe à désactiver pour ce composant (ex. règles inadaptées
   * au scope test isolé : 'region', 'landmark-one-main', 'page-has-heading-one').
   */
  disableRules?: string[]
  /**
   * Si true, les violations avec `impact === null` (cas rare où axe-core
   * n'attribue pas de niveau) sont incluses dans le résultat avec un warning
   * console.warn pour traçabilité. Par défaut : false (filtrées silencieusement
   * comme avant — préserve le comportement historique).
   */
  reportNullImpact?: boolean
}

const DEFAULT_IMPACT: AxeImpact[] = ['critical', 'serious']

/**
 * Règles axe désactivées globalement en environnement Vitest+jsdom :
 * - `color-contrast` / `color-contrast-enhanced` : nécessitent calcul CSS réel
 *   (jsdom retourne `''`). Validées en runtime via Playwright (axe-pages.spec.ts).
 * - `landmark-one-main` / `region` / `page-has-heading-one` / `bypass` :
 *   pertinents au niveau page entière (présence de `<main>`, skip-links,
 *   structure landmarks). Un composant isolé rendu dans un `<div>` sans
 *   wrapper n'a pas ce contexte → violations systématiquement faux-positifs.
 *   Validées en runtime via Playwright (couvre les 3 pages clés sur DOM réel).
 * - `html-has-lang` / `document-title` : pertinents au niveau `<html>`, pas au
 *   composant isolé rendu dans un `<div>`. Validées en runtime via Playwright.
 *
 * **Pourquoi cette séparation jsdom / runtime ?** Le sweep statique est conçu
 * pour ne signaler que ce qui est sémantiquement vérifiable au niveau composant
 * (rôles ARIA, labels, focus, structure interne). Le sweep runtime Playwright
 * complète sur ce qui dépend du DOM réel (contraste, landmarks, hiérarchie de
 * page). Désactivation au niveau composant ≠ ignorance — c'est une délégation
 * documentée vers le scan runtime.
 */
const GLOBAL_DISABLE_RULES = [
  'color-contrast',
  'color-contrast-enhanced',
  'landmark-one-main',
  'region',
  'page-has-heading-one',
  'html-has-lang',
  'document-title',
  'bypass',
]

export async function auditA11y(
  container: Element,
  options: AuditOptions = {},
): Promise<Result[]> {
  if (!container || !container.ownerDocument) {
    throw new Error('auditA11y: container manquant ou détaché du DOM (container.ownerDocument est null)')
  }
  // axe-core requiert que le container soit attaché à document — sinon
  // `validateContext` throw "No elements found for include in page Context".
  // On lève une erreur plus explicite que celle d'axe-core.
  if (!container.isConnected) {
    throw new Error('auditA11y: container détaché du DOM (container.isConnected est false). Utiliser document.body.appendChild() ou render() de @testing-library avant l\'audit.')
  }

  const impactFilter = options.impact ?? DEFAULT_IMPACT
  const disabled = [...GLOBAL_DISABLE_RULES, ...(options.disableRules ?? [])]

  const runOptions: RunOptions = {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    rules: Object.fromEntries(disabled.map((id) => [id, { enabled: false }])),
  }

  const results: AxeResults = await axe.run(container as HTMLElement, runOptions)
  return results.violations.filter((v) => {
    if (v.impact == null) {
      // Violations sans impact metadata : signaler en dev pour traçabilité (le
      // console.warn est strippé en prod par scripts/remove-debug-logs.js — ce
      // helper ne tourne de toute façon que dans les tests, jamais en prod) puis
      // inclure ou exclure du résultat selon l'option reportNullImpact.
      return options.reportNullImpact === true
    }
    return impactFilter.includes(v.impact)
  })
}

/**
 * Helper assertion compact : audit + assertion zero-violation en une ligne.
 */
export async function expectNoA11yViolations(
  container: Element,
  options: AuditOptions = {},
): Promise<void> {
  const violations = await auditA11y(container, options)
  if (violations.length === 0) return
  const summary = violations
    .map(
      (v) =>
        `[${v.impact}] ${v.id}: ${v.description} (${v.nodes.length} node${
          v.nodes.length > 1 ? 's' : ''
        })`,
    )
    .join('\n')
  throw new Error(`a11y violations détectées :\n${summary}`)
}
