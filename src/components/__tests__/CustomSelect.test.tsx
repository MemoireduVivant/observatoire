// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import CustomSelect from '../CustomSelect'

// lucide-react mock — rendu léger
vi.mock('lucide-react', () => ({
  ChevronDown: ({ size }: { size: number }) => <span data-testid="chevron-down" data-size={size} />,
  Check: ({ size }: { size: number }) => <span data-testid="check-icon" data-size={size} />,
  X: ({ size }: { size: number }) => <span data-testid="x-icon" data-size={size} />,
}))

const baseOptions = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Charlie' },
  { value: 'd', label: 'Delta' },
]

describe('CustomSelect — mode single (rétrocompatibilité)', () => {
  it('affiche le placeholder quand rien n\'est sélectionné', () => {
    render(<CustomSelect placeholder="Choisir" options={baseOptions} onChange={() => {}} />)
    expect(screen.getByText('Choisir')).toBeTruthy()
  })

  it('appelle onChange et ferme le dropdown au clic sur une option', () => {
    const onChange = vi.fn()
    render(<CustomSelect placeholder="Choisir" options={baseOptions} onChange={onChange} />)

    // Ouvrir le dropdown
    fireEvent.click(screen.getByRole('combobox', { name: /Choisir/i }))
    // Cliquer sur une option
    fireEvent.click(screen.getByText('Alpha'))

    expect(onChange).toHaveBeenCalledWith('a')
  })

  it('affiche la valeur sélectionnée via selectedSingle', () => {
    render(
      <CustomSelect
        placeholder="Tous les règnes"
        options={baseOptions}
        onChange={() => {}}
        selectedSingle="b"
      />
    )
    expect(screen.getByText('Beta')).toBeTruthy()
  })

  it('affiche le bouton × quand selectedSingle est défini', () => {
    const onClear = vi.fn()
    render(
      <CustomSelect
        placeholder="Tous"
        options={baseOptions}
        onChange={() => {}}
        selectedSingle="a"
        onClear={onClear}
      />
    )
    expect(screen.getByTestId('x-icon')).toBeTruthy()
  })

  it('n\'affiche pas le × quand selectedSingle est null', () => {
    render(
      <CustomSelect
        placeholder="Tous"
        options={baseOptions}
        onChange={() => {}}
        selectedSingle={null}
        onClear={() => {}}
      />
    )
    expect(screen.queryByTestId('x-icon')).toBeNull()
  })

  it('appelle onClear au clic sur × sans ouvrir le dropdown', () => {
    const onClear = vi.fn()
    render(
      <CustomSelect
        placeholder="Tous"
        options={baseOptions}
        onChange={() => {}}
        selectedSingle="a"
        onClear={onClear}
      />
    )

    const clearButton = screen.getByTestId('x-icon').parentElement!
    fireEvent.click(clearButton)
    expect(onClear).toHaveBeenCalledTimes(1)
    // Le dropdown ne doit PAS être ouvert (pas d'options visibles)
    expect(screen.queryByText('Beta')).toBeNull()
  })
})

describe('CustomSelect — mode multi', () => {
  it('affiche le placeholder quand aucune valeur n\'est sélectionnée', () => {
    render(
      <CustomSelect
        multi
        placeholder="Mois d'observation"
        options={baseOptions}
        onChange={() => {}}
        selected={[]}
      />
    )
    // Le bouton affiche le placeholder (le span invisible de sizing peut aussi le contenir)
    const button = screen.getByRole('combobox', { name: /Mois d'observation/ })
    expect(button).toBeTruthy()
  })

  it('affiche le label d\'une seule valeur sélectionnée', () => {
    render(
      <CustomSelect
        multi
        placeholder="Mois"
        options={baseOptions}
        onChange={() => {}}
        selected={['a']}
      />
    )
    expect(screen.getByText('Alpha')).toBeTruthy()
  })

  it('affiche "val1, val2" pour 2 valeurs', () => {
    render(
      <CustomSelect
        multi
        placeholder="Mois"
        options={baseOptions}
        onChange={() => {}}
        selected={['a', 'b']}
      />
    )
    expect(screen.getByText('Alpha, Beta')).toBeTruthy()
  })

  it('affiche le compteur "N countLabel" pour 3+ valeurs', () => {
    render(
      <CustomSelect
        multi
        placeholder="Mois"
        options={baseOptions}
        onChange={() => {}}
        selected={['a', 'b', 'c']}
        countLabel="mois"
      />
    )
    expect(screen.getByText('3 mois')).toBeTruthy()
  })

  it('affiche "N sélections" par défaut sans countLabel', () => {
    render(
      <CustomSelect
        multi
        placeholder="Filtres"
        options={baseOptions}
        onChange={() => {}}
        selected={['a', 'b', 'c', 'd']}
      />
    )
    expect(screen.getByText('4 sélections')).toBeTruthy()
  })

  it('affiche des checkboxes dans le dropdown', () => {
    render(
      <CustomSelect
        multi
        placeholder="Mois"
        options={baseOptions}
        onChange={() => {}}
        selected={['a']}
        onToggle={() => {}}
      />
    )

    // Ouvrir le dropdown — name accessible = aria-label du combobox = "Mois"
    const button = screen.getByRole('combobox', { name: /Mois/i })
    fireEvent.click(button)

    // Les checkboxes sont rendues — celle de 'a' est cochée (contient l'icône check)
    const checkIcons = screen.getAllByTestId('check-icon')
    expect(checkIcons.length).toBe(1) // seule Alpha est cochée
  })

  it('appelle onToggle (pas onChange) au clic sur une option multi', () => {
    const onToggle = vi.fn()
    const onChange = vi.fn()

    render(
      <CustomSelect
        multi
        placeholder="Mois"
        options={baseOptions}
        onChange={onChange}
        selected={[]}
        onToggle={onToggle}
      />
    )

    fireEvent.click(screen.getByRole('combobox', { name: /Mois/i }))
    fireEvent.click(screen.getByText('Beta'))

    expect(onToggle).toHaveBeenCalledWith('b')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('le dropdown reste ouvert après un clic sur une option', () => {
    render(
      <CustomSelect
        multi
        placeholder="Mois"
        options={baseOptions}
        onChange={() => {}}
        selected={[]}
        onToggle={() => {}}
      />
    )

    fireEvent.click(screen.getByRole('combobox', { name: /Mois/i }))
    fireEvent.click(screen.getByText('Alpha'))

    // Le dropdown doit rester ouvert — les autres options sont toujours visibles
    // getAllByText car le span de sizing peut aussi contenir le mot le plus long
    expect(screen.getAllByText('Beta').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Charlie').length).toBeGreaterThanOrEqual(1)
  })

  it('affiche le × quand des valeurs sont sélectionnées', () => {
    render(
      <CustomSelect
        multi
        placeholder="Mois"
        options={baseOptions}
        onChange={() => {}}
        selected={['a', 'b']}
        onClear={() => {}}
      />
    )
    expect(screen.getByTestId('x-icon')).toBeTruthy()
  })

  it('n\'affiche pas le × quand aucune valeur n\'est sélectionnée', () => {
    render(
      <CustomSelect
        multi
        placeholder="Mois"
        options={baseOptions}
        onChange={() => {}}
        selected={[]}
        onClear={() => {}}
      />
    )
    expect(screen.queryByTestId('x-icon')).toBeNull()
  })

  it('appelle onClear au clic sur × et ne toggles pas le dropdown', () => {
    const onClear = vi.fn()
    render(
      <CustomSelect
        multi
        placeholder="Mois"
        options={baseOptions}
        onChange={() => {}}
        selected={['a']}
        onClear={onClear}
      />
    )

    const clearButton = screen.getByTestId('x-icon').parentElement!
    fireEvent.click(clearButton)
    expect(onClear).toHaveBeenCalledTimes(1)
    // Dropdown ne doit pas s'ouvrir
    expect(screen.queryByText('Beta')).toBeNull()
  })
})

// Story `backlog-visites-5-v1-pnr` (répétition AC5) : Échap ferme la liste ouverte (motif WAI-ARIA
// combobox) et ne remonte plus : la visite guidée, ou toute modale autour, ne le reçoit pas.
describe('CustomSelect — Échap ferme la liste', () => {
  it('liste ouverte : Échap la ferme, rend le focus au bouton, et l’événement est consommé', () => {
    render(<CustomSelect placeholder="Choisir" options={baseOptions} onChange={() => {}} multi />)
    const bouton = screen.getByRole('combobox')
    fireEvent.click(bouton)
    expect(bouton).toHaveAttribute('aria-expanded', 'true')
    const option = screen.getAllByRole('option')[0]
    const consomme = !fireEvent.keyDown(option, { key: 'Escape' })
    expect(consomme).toBe(true)
    expect(bouton).toHaveAttribute('aria-expanded', 'false')
    expect(document.activeElement).toBe(bouton)
  })

  it('liste fermée : Échap passe, rien n’est consommé', () => {
    render(<CustomSelect placeholder="Choisir" options={baseOptions} onChange={() => {}} />)
    const bouton = screen.getByRole('combobox')
    expect(fireEvent.keyDown(bouton, { key: 'Escape' })).toBe(true)
  })
})
