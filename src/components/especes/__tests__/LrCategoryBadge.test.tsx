// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — `LrCategoryBadge` (Story prep-postepic10-1, AC3).
 *
 * Couvre : rendu conditionnel (catégorie évaluée vs null/NA/NE vs code inconnu),
 * couleur issue de la palette pivot `IUCN_OFFICIAL` (source unique), texte
 * accessible via `getContrastTextColor`, et garde « 0 hex UICN hardcodé » dans
 * les composants card (palette = 1 seul fichier).
 */
import React from 'react'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LrCategoryBadge } from '../LrCategoryBadge'
import { IUCN_OFFICIAL } from '@/lib/iucnColors'

describe('LrCategoryBadge — rendu conditionnel (AC3)', () => {
  it('catégorie menacée (VU) → pastille avec le code + title Liste rouge', () => {
    render(<LrCategoryBadge code="VU" />)
    const badge = screen.getByText('VU')
    expect(badge).toBeInTheDocument()
    expect(badge.getAttribute('title')).toMatch(/Liste rouge/i)
  })

  it('catégorie évaluée non menacée (LC) → pastille rendue (UX §5.3 : évaluée)', () => {
    render(<LrCategoryBadge code="LC" />)
    expect(screen.getByText('LC')).toBeInTheDocument()
  })

  it.each(['NA', 'NE'])('catégorie « %s » (non applicable / non évalué) → pas de pastille', (code) => {
    const { container } = render(<LrCategoryBadge code={code} />)
    expect(container.firstChild).toBeNull()
  })

  it.each([null, undefined, ''])('code vide (%s) → pas de pastille (fallback gracieux)', (code) => {
    const { container } = render(<LrCategoryBadge code={code} />)
    expect(container.firstChild).toBeNull()
  })

  it('code inconnu (hors palette UICN) → pas de pastille', () => {
    const { container } = render(<LrCategoryBadge code="ZZZ" />)
    expect(container.firstChild).toBeNull()
  })

  it('couleur de fond = valeur exacte de la palette pivot IUCN_OFFICIAL (source unique)', () => {
    render(<LrCategoryBadge code="EN" />)
    const badge = screen.getByText('EN')
    // rgb attendu pour IUCN_OFFICIAL.EN (#FC7F3F) — jsdom normalise hex → rgb().
    expect(badge.style.backgroundColor).toBe('rgb(252, 127, 63)')
    // Sanity : la valeur testée provient bien du module pivot (pas d'un littéral).
    expect(IUCN_OFFICIAL.EN.toUpperCase()).toBe('#FC7F3F')
  })

  it('accepte un code minuscule (normalisation upper)', () => {
    render(<LrCategoryBadge code="vu" />)
    expect(screen.getByText('VU')).toBeInTheDocument()
  })
})

describe('Palette source unique — 0 hex UICN hardcodé dans les cards (AC3)', () => {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const read = (rel: string) => readFileSync(path.resolve(here, rel), 'utf-8')

  it('aucune valeur hex de la palette UICN n’est hardcodée dans les cards / le badge', () => {
    // AC3 : la palette LR vit UNIQUEMENT dans iucnColors.ts. Aucune des valeurs hex
    // UICN ne doit réapparaître dans les composants (réutilisation via LrCategoryBadge).
    const sources = [
      read('../CardEspece.tsx'),
      // `CardMiseEnAvant.tsx` a été supprimée (story B — plus de card promue) : la
      // surface à surveiller se réduit à la card de liste + le badge lui-même.
      read('../Zone5Especes.tsx'),
      read('../LrCategoryBadge.tsx'),
    ]
    const iucnHexes = Object.values(IUCN_OFFICIAL).map((h) => h.toLowerCase())
    for (const src of sources) {
      const lower = src.toLowerCase()
      for (const hex of iucnHexes) {
        expect(lower).not.toContain(hex)
      }
    }
  })
})
