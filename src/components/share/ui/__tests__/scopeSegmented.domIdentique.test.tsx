// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `ScopeSegmented` a été généralisé (`SegmentedChoix`, valeur et icônes injectées) pour servir le
 * périmètre de la fiche espèce. Ses trois consommateurs d'origine (onglets Partager et Données,
 * modale) doivent rendre exactement le même DOM : la référence `scopeSegmented.dom-avant.json` a
 * été capturée sur l'implémentation d'origine. Écarts portés depuis, eux seuls : la pastille active
 * lit `text-(--color-on-accent)` au lieu de `text-white` ; le tracé de `ListFilter`, redessiné par
 * `lucide-react` 1.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ScopeSegmented from '../ScopeSegmented'
import avant from './scopeSegmented.dom-avant.json'

const labels = { filtered: 'Vue filtrée', full: 'Tout le territoire' }

describe('ScopeSegmented : DOM identique après généralisation (AC7)', () => {
  it('« vue filtrée » active', () => {
    expect(render(<ScopeSegmented labels={labels} value="filtered" onChange={() => {}} />).container.innerHTML).toBe(avant.filtered)
  })
  it('« tout » actif', () => {
    expect(render(<ScopeSegmented labels={labels} value="full" onChange={() => {}} />).container.innerHTML).toBe(avant.full)
  })
  it('« vue filtrée » désactivée, étiquette personnalisée', () => {
    expect(
      render(<ScopeSegmented labels={labels} value="full" onChange={() => {}} filteredDisabled ariaLabel="Périmètre exporté" />).container.innerHTML,
    ).toBe(avant.disabled)
  })
  it('a11y conservée : radiogroup, aria-checked, clic', () => {
    const vus: string[] = []
    render(<ScopeSegmented labels={labels} value="full" onChange={(m) => vus.push(m)} />)
    expect(screen.getByRole('radiogroup', { name: 'Périmètre du lien' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Tout le territoire' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Vue filtrée' }))
    expect(vus).toEqual(['filtered'])
  })
})
