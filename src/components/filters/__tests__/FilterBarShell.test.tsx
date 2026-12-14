// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 18-20 — `FilterBarHeaderCluster` (atome header partagé) + `FilterBarShell`
 * (cadre empilé fiche). AC4 : snapshots + a11y collapse (controlled, aucun state interne).
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Search } from 'lucide-react'
import { FilterBarHeaderCluster, FilterBarShell } from '../FilterBarShell'

describe('FilterBarHeaderCluster — atome header partagé', () => {
  it('forme TERRITOIRE — snapshot (pas de type bouton, conteneur shrink-0)', () => {
    const { container } = render(
      <FilterBarHeaderCluster
        title="Filtres"
        icon={<Search size={20} color="var(--color-accent)" />}
        collapsed={false}
        onToggleCollapse={() => {}}
        collapsibleId="filterbar-collapsible"
        collapseLabels={{ collapse: 'Replier les filtres', expand: 'Déplier les filtres' }}
        className="flex items-center gap-2 shrink-0"
      />
    )
    expect(container.firstChild).toMatchSnapshot()
  })

  it('collapse CONTROLLED : aria-expanded suit la prop, le clic remonte onToggleCollapse', () => {
    const onToggle = vi.fn()
    const { rerender } = render(
      <FilterBarHeaderCluster
        title="Filtres"
        icon={<Search size={20} />}
        collapsed={false}
        onToggleCollapse={onToggle}
        collapsibleId="x"
        collapseLabels={{ collapse: 'Replier les filtres', expand: 'Déplier les filtres' }}
      />
    )
    const btn = screen.getByRole('button', { name: /replier les filtres/i })
    expect(btn).toHaveAttribute('aria-expanded', 'true')
    expect(btn).toHaveAttribute('aria-controls', 'x')
    fireEvent.click(btn)
    expect(onToggle).toHaveBeenCalledTimes(1)

    // Replié : aria-expanded=false + label « Déplier » (aucun state interne, piloté par la prop).
    rerender(
      <FilterBarHeaderCluster
        title="Filtres"
        icon={<Search size={20} />}
        collapsed
        onToggleCollapse={onToggle}
        collapsibleId="x"
        collapseLabels={{ collapse: 'Replier les filtres', expand: 'Déplier les filtres' }}
      />
    )
    expect(screen.getByRole('button', { name: /déplier les filtres/i })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
  })
})

describe('FilterBarShell — cadre empilé fiche', () => {
  it('snapshot (.modern-card + cluster + région collapsible reliée)', () => {
    const { container } = render(
      <FilterBarShell
        title="Filtres"
        icon={<Search size={20} color="var(--color-accent)" aria-hidden="true" />}
        collapsibleId="fiche-filtres-collapsible"
        collapsed={false}
        onToggleCollapse={() => {}}
        collapseLabels={{ collapse: 'Replier filtres', expand: 'Déplier filtres' }}
        collapseButtonType="button"
        headerClassName="flex items-center gap-2"
        testId="zone"
      >
        <p>contenu</p>
      </FilterBarShell>
    )
    expect(container.firstChild).toMatchSnapshot()
  })

  it('replié → contenu masqué + region hidden', () => {
    render(
      <FilterBarShell
        title="Filtres"
        icon={<Search size={20} />}
        collapsibleId="z"
        collapsed
        onToggleCollapse={() => {}}
        collapseLabels={{ collapse: 'Replier filtres', expand: 'Déplier filtres' }}
        collapseButtonType="button"
      >
        <p>masqué</p>
      </FilterBarShell>
    )
    expect(screen.queryByText('masqué')).not.toBeInTheDocument()
  })
})
