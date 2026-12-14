// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 18-21 — `ActiveFilterChips` (rangée de chips actifs partagée store-agnostique).
 *
 * AC2 : VM neutre `chips[]` (le composant ne connaît ni « mois » ni « LR »). AC3 : ponctuation
 * ESPACE INSÉCABLE `&nbsp;:` dans tous les labels. + snapshot (markup + classes) + croix a11y +
 * self-collapse (chips vide → null).
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ActiveFilterChips, { type FilterChip } from '../ActiveFilterChips'

const NBSP = String.fromCharCode(160)

const chip = (over: Partial<FilterChip> = {}): FilterChip => ({
  key: 'k',
  label: 'Mois',
  value: 'Mars, Juin',
  color: 'color-mix(in srgb, var(--color-primary) 100%, var(--color-accent))',
  onRemove: () => {},
  ariaLabel: 'Retirer le filtre mois',
  ...over,
})

describe('ActiveFilterChips', () => {
  it('snapshot (markup + classes du chip)', () => {
    const { container } = render(<ActiveFilterChips chips={[chip()]} />)
    expect(container.firstChild).toMatchSnapshot()
  })

  it('AC3 — la ponctuation est un ESPACE INSÉCABLE, jamais un espace normal + deux-points', () => {
    render(<ActiveFilterChips chips={[chip({ label: "Depuis l'année", value: '2015' })]} />)
    const term = screen.getByText(/Depuis l'année/).closest('span')!
    expect(term.textContent).toContain(NBSP + ':')
    expect(term.textContent).not.toContain(' :')
  })

  it('rend un chip par entrée du VM, dans l\'ordre, avec sa valeur', () => {
    render(
      <ActiveFilterChips
        chips={[
          chip({ key: 'a', label: 'Mois', value: 'Mars' }),
          chip({ key: 'b', label: 'Territoire', value: 'Antrain', ariaLabel: 'Retirer le filtre territoire Antrain' }),
        ]}
      />,
    )
    expect(screen.getByText('Mars')).toBeInTheDocument()
    expect(screen.getByText('Antrain')).toBeInTheDocument()
  })

  it('la croix porte l\'`aria-label` du VM et déclenche `onRemove` (X décoratif aria-hidden)', () => {
    const onRemove = vi.fn()
    render(<ActiveFilterChips chips={[chip({ ariaLabel: 'Retirer le filtre territoire Antrain', onRemove })]} />)
    const close = screen.getByRole('button', { name: 'Retirer le filtre territoire Antrain' })
    expect(close.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    fireEvent.click(close)
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('UNE LIGNE MAX : la valeur TRONQUE, elle ne revient jamais à la ligne', () => {
    const long = 'Disparue au niveau régional'
    render(<ActiveFilterChips chips={[chip({ label: 'Liste Rouge', value: long })]} />)
    const val = screen.getByText(long)
    // Idiome convergent avec la vue figée de `FilterBar` (chips read-only) : `truncate`
    // (= `overflow-hidden text-ellipsis whitespace-nowrap`), jamais `break-words`.
    expect(val.className).toContain('truncate')
    expect(val.className).not.toContain('break-words')
    expect(val.className).not.toContain('whitespace-normal')
    // La valeur complète reste accessible au survol (elle est aussi dans l'`aria-label` de la croix).
    expect(val).toHaveAttribute('title', long)
    // Le chip borne la ligne : sans `overflow-hidden` le `truncate` de l'enfant ne mord pas.
    expect(val.parentElement!.className).toContain('overflow-hidden')
    // La croix ne se laisse pas comprimer par une valeur longue.
    expect(screen.getByRole('button').className).toContain('shrink-0')
  })

  it('`deplier` (backlog-filtres-especes-9, AC4) : un bouton à `aria-expanded` avant la croix, absent sinon', () => {
    const onToggle = vi.fn()
    const { rerender } = render(
      <ActiveFilterChips chips={[chip({ deplier: { ouvert: false, libelle: 'Afficher les 4 lieux', onToggle } })]} />,
    )
    const bouton = screen.getByRole('button', { name: 'Afficher les 4 lieux' })
    expect(bouton).toHaveAttribute('aria-expanded', 'false')
    expect(bouton.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    fireEvent.click(bouton)
    expect(onToggle).toHaveBeenCalledTimes(1)
    rerender(<ActiveFilterChips chips={[chip({ deplier: { ouvert: true, libelle: 'Replier les 4 lieux', onToggle } })]} />)
    expect(screen.getByRole('button', { name: 'Replier les 4 lieux' })).toHaveAttribute('aria-expanded', 'true')
    rerender(<ActiveFilterChips chips={[chip()]} />)
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('self-collapse : VM vide → ne rend rien (null)', () => {
    const { container } = render(<ActiveFilterChips chips={[]} />)
    expect(container.firstChild).toBeNull()
  })
})
