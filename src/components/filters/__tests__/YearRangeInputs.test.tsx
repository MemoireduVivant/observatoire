// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 18-20 — `YearRangeInputs` (primitive année store-agnostique).
 *
 * AC4 (zéro changement visuel) : snapshots des DEUX formes (territoire sans label / fiche avec
 * labels) — témoins byte-identiques au markup précédent. + callbacks (remonte la saisie brute).
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import YearRangeInputs from '../YearRangeInputs'

describe('YearRangeInputs — forme TERRITOIRE (sans label, w-40)', () => {
  it('snapshot byte-identique (wrapper contents, placeholders texte, min/max string)', () => {
    const { container } = render(
      <YearRangeInputs
        depuis={2000}
        jusque={null}
        onChange={() => {}}
        placeholders={{ depuis: "Depuis l'année", jusque: "Jusque l'année" }}
        min="1900"
        max="2030"
        widthClass="w-40"
      />
    )
    expect(container.firstChild).toMatchSnapshot()
  })

  it('remonte la borne et la saisie brute via onChange', () => {
    const onChange = vi.fn()
    render(
      <YearRangeInputs
        depuis={null}
        jusque={null}
        onChange={onChange}
        placeholders={{ depuis: "Depuis l'année", jusque: "Jusque l'année" }}
        min="1900"
        max="2030"
        widthClass="w-40"
      />
    )
    fireEvent.change(screen.getByPlaceholderText("Depuis l'année"), { target: { value: '2001' } })
    expect(onChange).toHaveBeenCalledWith('depuis', '2001')
    fireEvent.change(screen.getByPlaceholderText("Jusque l'année"), { target: { value: '2010' } })
    expect(onChange).toHaveBeenCalledWith('jusque', '2010')
  })
})

describe('YearRangeInputs — forme FICHE (withLabels, w-32, inputMode)', () => {
  it('snapshot byte-identique (labels visibles, ids, placeholders bornes réelles)', () => {
    const { container } = render(
      <YearRangeInputs
        withLabels
        depuis={2015}
        jusque={null}
        onChange={() => {}}
        placeholders={{ depuis: '1990', jusque: '2024' }}
        min={1990}
        max={2024}
        inputMode="numeric"
        widthClass="w-32"
        labels={{ depuis: "Depuis l'année", jusque: "Jusque l'année" }}
        ids={{ depuis: 'fiche-annee-min', jusque: 'fiche-annee-max' }}
      />
    )
    expect(container.firstChild).toMatchSnapshot()
  })

  it('associe label↔input (spinbutton accessible par son label)', () => {
    render(
      <YearRangeInputs
        withLabels
        depuis={null}
        jusque={null}
        onChange={() => {}}
        placeholders={{ depuis: '1990', jusque: '2024' }}
        min={1990}
        max={2024}
        inputMode="numeric"
        widthClass="w-32"
        labels={{ depuis: "Depuis l'année", jusque: "Jusque l'année" }}
        ids={{ depuis: 'fiche-annee-min', jusque: 'fiche-annee-max' }}
      />
    )
    expect(screen.getByRole('spinbutton', { name: /Depuis l'année/i })).toBeTruthy()
    expect(screen.getByRole('spinbutton', { name: /Jusque l'année/i })).toBeTruthy()
  })
})

// ─── Bug 18-62 — corruption de la borne sœur en saisissant l'autre borne ──────────────
// Le réducteur fiche swap-e `min ≤ max` (DR9). Câblé en dispatch PAR FRAPPE, une saisie
// PARTIELLE (« 2 » mi-chemin de « 2005 ») descend sous `min` et déclenche le swap qui
// déverse la valeur en cours dans l'AUTRE champ. La forme `commitOnBlur` (fiche) bufferise
// la saisie et ne commit (dispatch) qu'au blur / Enter → le réducteur ne voit jamais de
// valeur partielle. Forme territoire (sans `commitOnBlur`) : dispatch live INCHANGÉ.
describe('YearRangeInputs — commitOnBlur (fiche, anti-corruption swap 18-62)', () => {
  const baseProps = {
    placeholders: { depuis: "Depuis l'année", jusque: "Jusque l'année" },
    min: '2010',
    max: '2025',
  } as const

  it('ne dispatch PAS par frappe — onChange seulement au blur (valeur brute complète)', () => {
    const onChange = vi.fn()
    render(<YearRangeInputs depuis={2015} jusque={null} onChange={onChange} commitOnBlur {...baseProps} />)
    const jusque = screen.getByPlaceholderText("Jusque l'année")
    fireEvent.change(jusque, { target: { value: '2' } })
    fireEvent.change(jusque, { target: { value: '2005' } })
    expect(onChange).not.toHaveBeenCalled() // aucune saisie partielle commit-ée
    fireEvent.blur(jusque)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('jusque', '2005')
  })

  it('la frappe reste VISIBLE (buffer local) avant le commit', () => {
    render(<YearRangeInputs depuis={2015} jusque={null} onChange={() => {}} commitOnBlur {...baseProps} />)
    const jusque = screen.getByPlaceholderText("Jusque l'année")
    fireEvent.change(jusque, { target: { value: '2005' } })
    expect(jusque).toHaveValue(2005)
  })

  it('Enter commit aussi (sans attendre le blur)', () => {
    const onChange = vi.fn()
    render(<YearRangeInputs depuis={2015} jusque={null} onChange={onChange} commitOnBlur {...baseProps} />)
    const jusque = screen.getByPlaceholderText("Jusque l'année")
    fireEvent.change(jusque, { target: { value: '2005' } })
    fireEvent.keyDown(jusque, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('jusque', '2005')
  })

  it('resync sur changement EXTERNE de la valeur (reset / swap au commit)', () => {
    const { rerender } = render(
      <YearRangeInputs depuis={2015} jusque={2020} onChange={() => {}} commitOnBlur {...baseProps} />
    )
    const jusque = screen.getByPlaceholderText("Jusque l'année")
    expect(jusque).toHaveValue(2020)
    // Le store remet la borne haute à null (ex. « Tout effacer ») → l'input se revide.
    rerender(<YearRangeInputs depuis={2015} jusque={null} onChange={() => {}} commitOnBlur {...baseProps} />)
    expect(jusque).toHaveValue(null)
  })
})
