// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `SpeciesAutocomplete` dans une feuille plein écran (story backlog-smartphone-5, AC1 à AC4).
 * Une source (`useSourceEspeces`), deux rendus : liste flottante hors feuille, ligne et écran de
 * choix dedans. ⛔ Le focus différé de 40 ms (F5) reste au seul grand gabarit.
 */
import React, { useState } from 'react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import SpeciesAutocomplete from '../SpeciesAutocomplete'
import { DansUneFeuille, listesHorsFeuille } from '@/test/feuille'
import { TYPEAHEAD_HINT } from '../filters/TypeaheadShell'
import type { SpeciesData } from '@/utils/dataJoiner'

const sp = (cdRef: string, nomValide: string, nomVern: string) =>
  ({ cdRef, nomValide, nomVern, nomComplet: nomValide, groupe: '', group2: '', regne: 'Animalia', phylum: '', classe: '', ordre: '', famille: '', listeRouge: null, statuts: [], observations: [] }) as unknown as SpeciesData
const ESPECES = new Map<string, SpeciesData>([
  ['100', sp('100', 'Turdus merula', 'Merle noir')],
  ['200', sp('200', 'Turdus philomelos', 'Grive musicienne')],
  ['300', sp('300', 'Capreolus capreolus', 'Chevreuil européen')],
  ['400', sp('400', 'Rana temporaria', '')],
])

function Etat({ onToggle = vi.fn(), initial = [] as string[] }) {
  const [sel, setSel] = useState<string[]>(initial)
  return (
    <SpeciesAutocomplete
      speciesData={ESPECES}
      selected={sel}
      onToggle={(c) => { onToggle(c); setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c])) }}
      onClear={() => setSel([])}
    />
  )
}

const ligne = () => screen.getByRole('button', { name: /^Espèces :/ })
const ecran = () => screen.getByTestId('ecran-de-choix')

afterEach(() => vi.useRealTimers())

describe('AC1 — une source, deux rendus', () => {
  it('la même saisie donne les mêmes espèces, dans le même ordre, avec le nom scientifique dessous', () => {
    const { unmount } = render(<Etat />)
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher une espèce' }))
    fireEvent.change(screen.getByPlaceholderText('Nom vernaculaire ou scientifique…'), { target: { value: 'tu' } })
    const flottantes = screen.getAllByRole('button').map((b) => b.textContent).filter((t) => /Turdus/.test(t ?? ''))
    unmount()

    render(<DansUneFeuille><Etat /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'tu' } })
    const options = within(ecran()).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(flottantes)
    expect(options[0]).toContain('Turdus')
  })
})

describe('AC2, AC3 — dans la feuille', () => {
  it('une ligne « Espèces : Toutes », aucune liste hors de la feuille, champ focalisé dans le geste', () => {
    vi.useFakeTimers()
    render(<DansUneFeuille><Etat /></DansUneFeuille>)
    expect(ligne().textContent).toBe('Espèces : Toutes')
    fireEvent.click(ligne())
    const champ = within(ecran()).getByRole('combobox')
    // ⛔ Aucune avance d'horloge : le `setTimeout(…, 40)` du grand gabarit n'ouvre pas le clavier iOS (F5).
    expect(document.activeElement).toBe(champ)
    expect(champ.className).toMatch(/text-base/)
    expect(listesHorsFeuille()).toEqual([])
  })

  it('sous deux caractères : l’invite, et les espèces déjà choisies, décochables', () => {
    const onToggle = vi.fn()
    render(<DansUneFeuille><Etat initial={['300']} onToggle={onToggle} /></DansUneFeuille>)
    fireEvent.click(ligne())
    const choisie = within(ecran()).getByRole('option', { name: /Chevreuil européen/ })
    expect(choisie).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(choisie)
    expect(onToggle).toHaveBeenCalledExactlyOnceWith('300')
    expect(within(ecran()).getByText(TYPEAHEAD_HINT)).toBeInTheDocument()
  })
})

describe('AC4 — multiple : coche et reste', () => {
  it('cocher écrit par le même `onToggle`, l’écran reste, la ligne résume au retour', () => {
    const onToggle = vi.fn()
    render(<DansUneFeuille compte="42 observations"><Etat onToggle={onToggle} /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'merle' } })
    fireEvent.click(within(ecran()).getByRole('option', { name: /Merle noir/ }))
    expect(onToggle).toHaveBeenCalledExactlyOnceWith('100')
    expect(ecran()).toBeInTheDocument()
    fireEvent.click(within(ecran()).getByRole('button', { name: 'Retour · 42 observations' }))
    expect(ligne().textContent).toBe('Espèces : Merle noir')
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : l'écran de choix lit la même source, donc le même nom
 * français (`nomFrancaisEspece`, D-N4) en libellé et le latin en seconde ligne ; la valeur cochée
 * reste le `cd_ref` (D-N2).
 */
describe('Écran de choix — noms français (backlog-noms-fr)', () => {
  const AVEC_CITRON = new Map<string, SpeciesData>([
    ...ESPECES,
    ['54383', sp('54383', 'Gonepteryx rhamni', 'Citron (Le), Limon (Le), Piéride du Nerprun (La)')],
  ])
  function EtatCitron({ onToggle = vi.fn() }) {
    return <SpeciesAutocomplete speciesData={AVEC_CITRON} selected={[]} onToggle={onToggle} onClear={() => {}} />
  }

  it('« Citron » en libellé, *Gonepteryx rhamni* en seconde ligne, jamais la liste brute ; le clic pose le `cd_ref`', () => {
    const onToggle = vi.fn()
    render(<DansUneFeuille><EtatCitron onToggle={onToggle} /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'nerprun' } })
    const option = within(ecran()).getByRole('option', { name: /Citron/ })
    expect(within(option).getByText('Citron')).toBeInTheDocument()
    expect(within(option).getByText('Gonepteryx rhamni')).toHaveClass('italic')
    expect(option.textContent).not.toMatch(/Limon|\(Le\)/)
    fireEvent.click(option)
    expect(onToggle).toHaveBeenCalledExactlyOnceWith('54383')
  })

  it('espèce sans nom français : le latin seul, sans seconde ligne qui le répète', () => {
    render(<DansUneFeuille><EtatCitron /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'rana' } })
    const option = within(ecran()).getByRole('option', { name: /Rana temporaria/ })
    expect(within(option).getAllByText('Rana temporaria')).toHaveLength(1)
  })
})
