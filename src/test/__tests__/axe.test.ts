// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, afterEach } from 'vitest'
import { auditA11y, expectNoA11yViolations } from '../axe'

function makeContainer(html: string): HTMLDivElement {
  const div = document.createElement('div')
  div.innerHTML = html
  document.body.appendChild(div)
  return div
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('helper audit a11y', () => {
  it('détecte une violation critical sur button sans label accessible', async () => {
    const container = makeContainer('<button></button>')

    const violations = await auditA11y(container)
    const ids = violations.map((v) => v.id)
    expect(ids).toContain('button-name')
  })

  it('passe sur un button avec aria-label', async () => {
    const container = makeContainer('<button aria-label="Fermer">×</button>')

    const violations = await auditA11y(container)
    expect(violations).toEqual([])
  })

  it('expectNoA11yViolations throw quand violation présente', async () => {
    const container = makeContainer('<img src="x.png">')

    await expect(expectNoA11yViolations(container)).rejects.toThrow(/a11y violations/)
  })

  it('expectNoA11yViolations passe sur structure conforme', async () => {
    const container = makeContainer('<img src="x.png" alt="Description">')

    await expect(expectNoA11yViolations(container)).resolves.toBeUndefined()
  })

  it('throw une erreur explicite si container est null/undefined', async () => {
    // @ts-expect-error - test runtime guard: simuler appel avec null
    await expect(auditA11y(null)).rejects.toThrow(/container manquant/)
    // @ts-expect-error - test runtime guard: simuler appel avec undefined
    await expect(auditA11y(undefined)).rejects.toThrow(/container manquant/)
  })

  it('throw une erreur explicite si container est détaché du DOM (orphan)', async () => {
    // Élément créé via document.createElement mais jamais attaché → axe-core
    // throw "No elements found for include". Le helper lève une erreur plus
    // explicite avant d'arriver à axe-core.
    const orphan = document.createElement('div')
    orphan.innerHTML = '<button aria-label="OK">OK</button>'
    await expect(auditA11y(orphan)).rejects.toThrow(/container détaché du DOM/)
  })
})
