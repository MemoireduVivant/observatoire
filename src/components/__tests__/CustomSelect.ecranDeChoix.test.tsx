// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `CustomSelect` dans une feuille plein écran (story backlog-smartphone-5, AC1 à AC4, D2, D4, D6).
 *
 * ⛔ jsdom n'ouvre aucun clavier et ne calcule aucun layout : la géométrie (AC8) et iOS (AC9) se
 * prouvent en E2E et sur iPhone. Ici : une source, deux rendus ; l'ordre des gestes ; les seuils.
 */
import React, { useState } from 'react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import CustomSelect from '../CustomSelect'
import { DansUneFeuille, listesHorsFeuille } from '@/test/feuille'
import { PLAFOND_AFFICHAGE, SEUIL_LISTE_COURTE } from '@/lib/filters/ecranDeChoix'

const FAMILLES = [
  { value: 'Canidae', label: 'Canidés' },
  { value: 'Felidae', label: 'Félidés' },
  { value: 'Mustelidae', label: 'Mustélidés' },
]
const options = (n: number) => Array.from({ length: n }, (_, i) => ({ value: `v${i}`, label: `Valeur ${String(i).padStart(3, '0')}` }))

function Multi({ opts = FAMILLES, onToggle = vi.fn() }: { opts?: { value: string; label: string }[]; onToggle?: (v: string) => void }) {
  const [sel, setSel] = useState<string[]>([])
  return (
    <CustomSelect
      multi
      placeholder="Toutes les familles"
      titreLigne="Familles"
      videLigne="Toutes"
      options={opts}
      onChange={() => {}}
      selected={sel}
      onToggle={(v) => {
        onToggle(v)
        setSel((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v]))
      }}
      onClear={() => setSel([])}
      countLabel="familles"
    />
  )
}

const ligne = (nom: RegExp) => screen.getByRole('button', { name: nom })
const ecran = () => screen.getByTestId('ecran-de-choix')
const libellesEcran = () => within(ecran()).getAllByRole('option').map((o) => o.textContent)

afterEach(() => vi.useRealTimers())

describe('AC1 — une source, deux rendus', () => {
  it('hors feuille : le combobox d’aujourd’hui ; dans une feuille : une ligne, sans combobox', () => {
    const { unmount } = render(<Multi />)
    expect(screen.getByRole('combobox', { name: 'Toutes les familles' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Familles :/ })).toBeNull()
    unmount()
    render(<DansUneFeuille><Multi /></DansUneFeuille>)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(ligne(/^Familles : Toutes$/)).toBeInTheDocument()
  })

  it('les mêmes options, dans le même ordre, dans la liste flottante et dans l’écran', () => {
    const { unmount } = render(<Multi />)
    fireEvent.click(screen.getByRole('combobox'))
    const flottantes = screen.getAllByRole('option').map((o) => o.textContent)
    unmount()
    render(<DansUneFeuille><Multi /></DansUneFeuille>)
    fireEvent.click(ligne(/^Familles/))
    expect(libellesEcran()).toEqual(flottantes)
  })
})

describe('AC2 — rien ne flotte dans une feuille', () => {
  it('aucun listbox portalisé hors de la feuille, écran ouvert', () => {
    render(<DansUneFeuille><Multi /></DansUneFeuille>)
    fireEvent.click(ligne(/^Familles/))
    expect(within(ecran()).getByRole('listbox')).toBeInTheDocument()
    expect(listesHorsFeuille()).toEqual([])
  })
})

describe('AC3 — seuil S, plafond P, focus dans le geste', () => {
  it(`jusqu’à ${SEUIL_LISTE_COURTE} options : des coches, sans champ de recherche`, () => {
    render(<DansUneFeuille><Multi opts={options(SEUIL_LISTE_COURTE)} /></DansUneFeuille>)
    fireEvent.click(ligne(/^Familles/))
    expect(within(ecran()).queryByRole('combobox')).toBeNull()
    expect(within(ecran()).getAllByRole('option')).toHaveLength(SEUIL_LISTE_COURTE)
  })

  it(`au-delà : un champ à 16 px, focalisé AVANT la fin du gestionnaire du toucher (aucune minuterie)`, () => {
    vi.useFakeTimers()
    render(<DansUneFeuille><Multi opts={options(SEUIL_LISTE_COURTE + 1)} /></DansUneFeuille>)
    fireEvent.click(ligne(/^Familles/))
    const champ = within(ecran()).getByRole('combobox')
    expect(document.activeElement).toBe(champ)
    expect(champ.className).toMatch(/text-base/)
  })

  it(`plafond de ${PLAFOND_AFFICHAGE} options et « … et N autres » ; recherche sans accents`, () => {
    render(<DansUneFeuille><Multi opts={[...options(60), { value: 'Felidae', label: 'Félidés' }]} /></DansUneFeuille>)
    fireEvent.click(ligne(/^Familles/))
    expect(within(ecran()).getAllByRole('option')).toHaveLength(PLAFOND_AFFICHAGE)
    expect(within(ecran()).getByText(/et 11 autres : précisez la saisie/)).toBeInTheDocument()
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'felides' } })
    expect(libellesEcran()).toEqual(['Félidés'])
  })
})

describe('AC4 — multiple : coche et reste ; pied conforme à D6', () => {
  it('cocher appelle le même gestionnaire UNE fois et l’écran reste ; la ligne se met à jour au retour', () => {
    const onToggle = vi.fn()
    render(<DansUneFeuille><Multi onToggle={onToggle} /></DansUneFeuille>)
    fireEvent.click(ligne(/^Familles/))
    fireEvent.click(within(ecran()).getByRole('option', { name: 'Félidés' }))
    expect(onToggle).toHaveBeenCalledExactlyOnceWith('Felidae')
    expect(within(ecran()).getByRole('option', { name: 'Félidés' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(within(ecran()).getAllByRole('button', { name: /Retour/ })[0])
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(document.activeElement).toBe(ligne(/^Familles : Félidés$/))
  })

  it('le pied reprend le nombre que publie le pied de la feuille hôte', () => {
    render(<DansUneFeuille compte="1 234 observations"><Multi /></DansUneFeuille>)
    fireEvent.click(ligne(/^Familles/))
    expect(within(ecran()).getByRole('button', { name: 'Retour · 1 234 observations' })).toBeInTheDocument()
  })

  it.each([
    ['un pied sans nombre (comparaison)', null],
    ['une feuille sans pied (menu Territoire)', undefined],
  ])('⛔ %s : « Retour » nu, jamais « · 0 »', (_, compte) => {
    render(<DansUneFeuille compte={compte}><Multi /></DansUneFeuille>)
    fireEvent.click(ligne(/^Familles/))
    const boutons = within(ecran()).getAllByRole('button', { name: /Retour/ }).map((b) => b.textContent)
    expect(boutons.every((t) => t === 'Retour')).toBe(true)
  })
})

describe('AC4 — simple : applique et revient (« Fonds de plan »)', () => {
  function FondsDePlan({ onChange = vi.fn(), onClear }: { onChange?: (v: string) => void; onClear?: () => void }) {
    const [fond, setFond] = useState('ign')
    return (
      <CustomSelect
        placeholder="Fonds de plan"
        selectedSingle={fond}
        options={[{ value: 'ign', label: 'Plan IGN' }, { value: 'osm', label: 'OpenStreetMap' }]}
        onChange={(v) => { onChange(v); setFond(v) }}
        onClear={onClear}
      />
    )
  }

  it('toucher une option l’applique, revient au menu et rend le focus à la ligne', () => {
    const onChange = vi.fn()
    render(<DansUneFeuille><FondsDePlan onChange={onChange} /></DansUneFeuille>)
    fireEvent.click(ligne(/^Fonds de plan : Plan IGN$/))
    expect(within(ecran()).getByRole('option', { name: 'Plan IGN' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(within(ecran()).getByRole('option', { name: 'OpenStreetMap' }))
    expect(onChange).toHaveBeenCalledExactlyOnceWith('osm')
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(document.activeElement).toBe(ligne(/^Fonds de plan : OpenStreetMap$/))
  })

  it('D4 : sans `onClear`, pas d’option de remise à zéro (il y a toujours un fond) ; avec, en tête', () => {
    const { unmount } = render(<DansUneFeuille><FondsDePlan /></DansUneFeuille>)
    fireEvent.click(ligne(/^Fonds de plan/))
    expect(libellesEcran()).toEqual(['Plan IGN', 'OpenStreetMap'])
    unmount()
    const onClear = vi.fn()
    render(<DansUneFeuille><FondsDePlan onClear={onClear} /></DansUneFeuille>)
    fireEvent.click(ligne(/^Fonds de plan/))
    expect(libellesEcran()[0]).toBe('Fonds de plan')
    fireEvent.click(within(ecran()).getAllByRole('option')[0])
    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('un choix simple n’a pas de pied (rien à compter)', () => {
    render(<DansUneFeuille compte="12 observations"><FondsDePlan /></DansUneFeuille>)
    fireEvent.click(ligne(/^Fonds de plan/))
    expect(within(ecran()).getAllByRole('button', { name: /Retour/ })).toHaveLength(1)
  })
})
