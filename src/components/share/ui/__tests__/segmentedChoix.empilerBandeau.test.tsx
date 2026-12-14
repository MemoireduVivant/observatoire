// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-8` (D8-7, AC9) : la branche `empilerSousLg` de `SegmentedChoix` porte les
 * variantes du conteneur nommé `bandeau`, et elle seule. La cascade (une variante `@max-md/bandeau:`
 * bat `lg:`) et la géométrie sont prouvées en Playwright (`tete-du-bandeau-bandeau-8.spec.ts`).
 */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Globe, ListFilter } from 'lucide-react'
import { SegmentedChoix } from '../ScopeSegmented'

const OPTIONS = [
  { value: 'a', label: 'Toutes (1 234 signalées plus large)', icon: ListFilter },
  { value: 'b', label: 'Observées ici seulement', icon: Globe },
] as const

const rendre = (empilerSousLg?: boolean) =>
  render(<SegmentedChoix options={OPTIONS} value="a" onChange={() => {}} ariaLabel="Afficher" empilerSousLg={empilerSousLg} />)

describe('SegmentedChoix : empilé dans le bandeau latéral (D8-7)', () => {
  it('la branche `empilerSousLg` remet en colonne pleine largeur dans le conteneur `bandeau`', () => {
    rendre(true)
    const groupe = screen.getByRole('radiogroup', { name: 'Afficher' })
    for (const c of ['@max-md/bandeau:flex', '@max-md/bandeau:flex-col', '@max-md/bandeau:items-stretch', '@max-md/bandeau:w-full', '@max-md/bandeau:rounded-2xl']) {
      expect(groupe.className.split(' ')).toContain(c)
    }
    for (const b of screen.getAllByRole('radio')) expect(b.className.split(' ')).toContain('@max-md/bandeau:justify-center')
  })

  it('même sémantique : un `radiogroup`, deux `radio` cochables par `aria-checked`, même texte', () => {
    rendre(true)
    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => [r.textContent, r.getAttribute('aria-checked')])).toEqual([
      ['Toutes (1 234 signalées plus large)', 'true'],
      ['Observées ici seulement', 'false'],
    ])
  })

  it('sans `empilerSousLg`, aucune variante de conteneur (le rail d’origine)', () => {
    const { container } = rendre()
    expect(container.innerHTML).not.toContain('@')
  })
})
