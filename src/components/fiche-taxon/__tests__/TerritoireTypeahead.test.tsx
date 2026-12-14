// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — typeahead territoire (Epic 15, story 15-10a — AC2 / D2 / A.9).
 *
 * Combobox a11y, recherche multi-type groupée par type, sélection mono-territoire.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import TerritoireTypeahead from '../TerritoireTypeahead'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'

const TERRITOIRES: AvailableTerritoire[] = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain' },
  { type_territoire: 'com', code_zone: '80022', nom_zone: 'Anthien' },
  { type_territoire: 'epci', code_zone: '200000', nom_zone: 'CA Antraine' },
  { type_territoire: 'znieff', code_zone: 'Z001', nom_zone: 'Marais de Berck' },
]

describe('TerritoireTypeahead — combobox a11y', () => {
  it('le champ porte role=combobox + aria-expanded + aria-controls', () => {
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode={null} onSelect={() => {}} onClear={() => {}} />)
    const input = screen.getByRole('combobox')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveAttribute('aria-controls')
    expect(input).toHaveAttribute('aria-autocomplete', 'list')
  })

  it('aucun panneau tant que < 2 caractères', () => {
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode={null} onSelect={() => {}} onClear={() => {}} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A' } })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  // story 18-39 (AC7) — invite « 2 caractères » partagée (`TypeaheadHint`), rendue sous le seuil
  // (parité « Rechercher une espèce »). Le conteneur du hint n'a PAS `role=listbox` → la garde
  // ci-dessus « aucun panneau [listbox] tant que < 2 caractères » reste vraie.
  it('affiche le hint « 2 caractères » sous le seuil, sans ouvrir de listbox', () => {
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode={null} onSelect={() => {}} onClear={() => {}} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A' } })
    expect(screen.getByText(/Saisir au moins 2 caractères/i)).toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('le hint cède la place au listbox dès 2 caractères', () => {
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode={null} onSelect={() => {}} onClear={() => {}} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Antr' } })
    expect(screen.queryByText(/Saisir au moins 2 caractères/i)).not.toBeInTheDocument()
    expect(screen.getByRole('listbox')).toBeInTheDocument()
  })

  it('≥ 2 car. → listbox ouverte, résultats groupés par type avec role=group + role=option', () => {
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode={null} onSelect={() => {}} onClear={() => {}} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Antr' } })

    const listbox = screen.getByRole('listbox')
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'true')

    // Groupes par type (Communes + Intercommunalités présents, ZNIEFF absent car "Marais" ne matche pas)
    const groups = within(listbox).getAllByRole('group')
    const labels = groups.map((g) => g.getAttribute('aria-label'))
    expect(labels).toContain('Communes')
    expect(labels).toContain('Intercommunalités')

    const options = within(listbox).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(
      expect.arrayContaining(['Antrain', 'CA Antraine']),
    )
  })

  it('cliquer une option déclenche onSelect avec le code_zone (mono-sélection)', () => {
    const onSelect = vi.fn()
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode={null} onSelect={onSelect} onClear={() => {}} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Antrain' } })
    // onMouseDown (devance le blur)
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Antrain' }))
    expect(onSelect).toHaveBeenCalledWith('80021')
  })

  it('clavier : ↓ active une option puis Entrée sélectionne', () => {
    const onSelect = vi.fn()
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode={null} onSelect={onSelect} onClear={() => {}} />)
    const input = screen.getByRole('combobox')
    fireEvent.change(input, { target: { value: 'Antr' } })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-activedescendant')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('Échap ferme le panneau', () => {
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode={null} onSelect={() => {}} onClear={() => {}} />)
    const input = screen.getByRole('combobox')
    fireEvent.change(input, { target: { value: 'Antr' } })
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('option sélectionnée porte aria-selected ; bouton effacer appelle onClear', () => {
    const onClear = vi.fn()
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode="80021" onSelect={() => {}} onClear={onClear} />)
    fireEvent.click(screen.getByRole('button', { name: /Effacer le filtre territoire/i }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })

  // prep-postEpic15-5 (AC2) — re-clic du même item = désélection (toggle radio) + fermeture.
  it('re-cliquer le territoire déjà sélectionné appelle onClear (toggle) et ferme le panneau', () => {
    const onSelect = vi.fn()
    const onClear = vi.fn()
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode="80021" onSelect={onSelect} onClear={onClear} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Antrain' } })
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Antrain' }))
    expect(onClear).toHaveBeenCalledTimes(1)
    expect(onSelect).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  // prep-postEpic15-5 (AC2) — noms longs (ZNIEFF…) : wrap, jamais truncate.
  it('les options wrappent les noms longs (whitespace-normal break-words, pas de truncate)', () => {
    render(<TerritoireTypeahead territoires={TERRITOIRES} selectedCode={null} onSelect={() => {}} onClear={() => {}} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Marais' } })
    const option = screen.getByRole('option', { name: 'Marais de Berck' })
    expect(option.innerHTML).not.toContain('truncate')
    expect(option.innerHTML).toContain('break-words')
  })

  // story 18-62 (AC1) — la racine du contrôle est CONTENT-SIZED, alignée sur le modèle
  // `SpeciesAutocomplete` territoire (`shrink-0 min-w-max`). Garde-fou anti-régression vers le
  // `w-full sm:max-w-xl` gourmand de prep-postEpic15-5 (qui causait l'orphelin « Statuts
  // réglementaires » au wrap de la barre de filtres fiche).
  it('la racine du typeahead est content-sized (shrink-0 min-w-max), jamais gourmande (w-full/max-w-xl)', () => {
    const { container } = render(
      <TerritoireTypeahead territoires={TERRITOIRES} selectedCode={null} onSelect={() => {}} onClear={() => {}} />,
    )
    const root = container.firstElementChild as HTMLElement
    // La racine héberge le champ combobox.
    expect(within(root).getByRole('combobox')).toBeInTheDocument()
    expect(root).toHaveClass('relative', 'shrink-0', 'min-w-max')
    expect(root.className).not.toContain('w-full')
    expect(root.className).not.toContain('max-w-xl')
  })
})
