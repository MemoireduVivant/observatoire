// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `TerritoireTypeahead` dans la feuille de filtres des fiches (story backlog-smartphone-5, AC1 à
 * AC4, D4). Choix SIMPLE : un territoire s'applique et revient ; « Tous les territoires » le retire.
 */
import React, { useState } from 'react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import TerritoireTypeahead from '../TerritoireTypeahead'
import { DansUneFeuille, listesHorsFeuille } from '@/test/feuille'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'

const TERRITOIRES: AvailableTerritoire[] = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain' },
  { type_territoire: 'com', code_zone: '80022', nom_zone: 'Anthien' },
  { type_territoire: 'epci', code_zone: '200000', nom_zone: 'CA Antraine' },
  { type_territoire: 'znieff', code_zone: 'Z001', nom_zone: 'Marais de Berck' },
]

function Etat({ onSelect = vi.fn(), onClear = vi.fn(), initial = null as string | null }) {
  const [code, setCode] = useState<string | null>(initial)
  return (
    <TerritoireTypeahead
      territoires={TERRITOIRES}
      selectedCode={code}
      onSelect={(c) => { onSelect(c); setCode(c) }}
      onClear={() => { onClear(); setCode(null) }}
    />
  )
}

const ligne = () => screen.getByRole('button', { name: /^Territoire :/ })
const ecran = () => screen.getByTestId('ecran-de-choix')

afterEach(() => vi.useRealTimers())

describe('AC1 — une source, deux rendus', () => {
  it('la même saisie donne les mêmes territoires, dans le même ordre et les mêmes sections', () => {
    const { unmount } = render(<Etat />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ant' } })
    const lb = screen.getByRole('listbox')
    const flottants = within(lb).getAllByRole('option').map((o) => o.textContent)
    const sectionsFlottantes = within(lb).getAllByRole('group').map((g) => g.getAttribute('aria-label'))
    unmount()

    render(<DansUneFeuille><Etat /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'ant' } })
    expect(within(ecran()).getAllByRole('option').map((o) => o.textContent)).toEqual(flottants)
    expect(within(ecran()).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(sectionsFlottantes)
  })
})

describe('AC2 à AC4 — dans la feuille', () => {
  it('ligne « Territoire : Tous », champ focalisé dans le geste, rien hors de la feuille', () => {
    vi.useFakeTimers()
    render(<DansUneFeuille><Etat /></DansUneFeuille>)
    expect(ligne().textContent).toBe('Territoire : Tous')
    fireEvent.click(ligne())
    expect(document.activeElement).toBe(within(ecran()).getByRole('combobox'))
    expect(listesHorsFeuille()).toEqual([])
  })

  it('choisir un territoire l’applique (même `onSelect`), revient au menu et rend le focus à la ligne', () => {
    const onSelect = vi.fn()
    render(<DansUneFeuille><Etat onSelect={onSelect} /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'berck' } })
    fireEvent.click(within(ecran()).getByRole('option', { name: 'Marais de Berck' }))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('Z001')
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(document.activeElement).toBe(ligne())
    expect(ligne().textContent).toBe('Territoire : Marais de Berck')
  })

  it('D4 : « Tous les territoires » en tête, sans saisie ; le toucher retire le filtre et revient', () => {
    const onClear = vi.fn()
    render(<DansUneFeuille><Etat initial="80021" onClear={onClear} /></DansUneFeuille>)
    expect(ligne().textContent).toBe('Territoire : Antrain')
    fireEvent.click(ligne())
    const tous = within(ecran()).getByRole('option', { name: 'Tous les territoires' })
    expect(tous).toHaveAttribute('aria-selected', 'false')
    fireEvent.click(tous)
    expect(onClear).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(ligne().textContent).toBe('Territoire : Tous')
  })

  it('re-choisir le territoire posé l’efface (sémantique radio de prep-postEpic15-5, inchangée)', () => {
    const onClear = vi.fn()
    render(<DansUneFeuille><Etat initial="80021" onClear={onClear} /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'antrain' } })
    fireEvent.click(within(ecran()).getByRole('option', { name: 'Antrain' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })
})
