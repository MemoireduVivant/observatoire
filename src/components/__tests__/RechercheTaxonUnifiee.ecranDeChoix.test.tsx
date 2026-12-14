// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `RechercheTaxonUnifiee` dans une feuille (feuille de filtres du territoire, menu Espèce), story
 * backlog-smartphone-5, AC1 à AC4. Une source (`useSourceTaxoUnifie`, l'index du noyau pur),
 * deux rendus ; multiple : coche et reste ; l'écriture garde sa clé de rang.
 */
import React, { useState } from 'react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import RechercheTaxonUnifiee from '../RechercheTaxonUnifiee'
import { DansUneFeuille, listesHorsFeuille } from '@/test/feuille'
import type { CleTaxoUnifiee, EspeceIndexable } from '@/lib/filters/rechercheTaxonUnifiee'

const obs = (n: number) => [{ 'Insee (Synthese!Insee)': '80001', 'An Obs': 2020, 'Cd Ref': '1', 'Nb Obs': n }]
const esp = (classe: string, ordre: string, famille: string, group2: string, n: number, phylum = 'Chordata'): EspeceIndexable =>
  ({ regne: 'Animalia', phylum, classe, ordre, famille, group2, observations: obs(n) }) as EspeceIndexable
const ESPECES: EspeceIndexable[] = [
  esp('Aves', 'Passeriformes', 'Corvidae', 'Oiseaux', 500),
  esp('Aves', 'Passeriformes', 'Paridae', 'Oiseaux', 300),
  esp('Insecta', 'Lepidoptera', 'Nymphalidae', 'Insectes', 120, 'Arthropoda'),
  esp('Amphibia', 'Anura', 'Ranidae', 'Amphibiens', 30),
]
const DISPONIBLES = {
  group2_inpn: ['Amphibiens', 'Insectes', 'Oiseaux'],
  regne: ['Animalia'],
  phylum: ['Arthropoda', 'Chordata'],
  classe: ['Amphibia', 'Aves', 'Insecta'],
  ordre: ['Anura', 'Lepidoptera', 'Passeriformes'],
  famille: ['Corvidae', 'Nymphalidae', 'Paridae', 'Ranidae'],
}

function Etat({ onToggle = vi.fn(), compteEcran }: { onToggle?: (c: CleTaxoUnifiee, v: string) => void; compteEcran?: string | null }) {
  const [sel, setSel] = useState<Partial<Record<CleTaxoUnifiee, string[]>>>({})
  return (
    <RechercheTaxonUnifiee
      especes={ESPECES}
      disponibles={DISPONIBLES}
      selection={sel}
      compteEcran={compteEcran}
      onToggle={(cle, v) => {
        onToggle(cle, v)
        setSel((s) => {
          const vs = s[cle] ?? []
          return { ...s, [cle]: vs.includes(v) ? vs.filter((x) => x !== v) : [...vs, v] }
        })
      }}
    />
  )
}

const ligne = () => screen.getByRole('button', { name: /^Groupe taxonomique :/ })
const ecran = () => screen.getByTestId('ecran-de-choix')

afterEach(() => vi.useRealTimers())

describe('AC1 — une source, deux rendus', () => {
  it('la même saisie donne les mêmes suggestions, dans le même ordre, avec les mêmes sections', () => {
    const { unmount } = render(<Etat />)
    const champ = screen.getByRole('combobox')
    fireEvent.focus(champ)
    fireEvent.change(champ, { target: { value: 'pa' } })
    const lb = screen.getByRole('listbox')
    const flottantes = within(lb).getAllByRole('option').map((o) => o.getAttribute('data-cle') + ':' + o.querySelector('.text-gradient')?.firstChild?.textContent)
    const sections = within(lb).getAllByRole('group').map((g) => g.getAttribute('aria-label'))
    expect(flottantes.length).toBeGreaterThan(0)
    unmount()

    render(<DansUneFeuille><Etat /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'pa' } })
    expect(within(ecran()).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(sections)
    const libelles = within(ecran()).getAllByRole('option').map((o) => o.querySelector('span.truncate')?.textContent)
    expect(libelles).toEqual(flottantes.map((f) => f.split(':')[1]))
  })
})

describe('AC2 à AC4 — dans la feuille', () => {
  it('ligne « Groupe taxonomique : Tous », découverte à l’ouverture, champ focalisé dans le geste', () => {
    vi.useFakeTimers()
    render(<DansUneFeuille><Etat /></DansUneFeuille>)
    expect(ligne().textContent).toBe('Groupe taxonomique : Tous')
    fireEvent.click(ligne())
    expect(document.activeElement).toBe(within(ecran()).getByRole('combobox'))
    expect(within(ecran()).getByRole('group', { name: 'Les plus observés ici' })).toBeInTheDocument()
    expect(listesHorsFeuille()).toEqual([])
    expect(document.querySelector('[data-testid="recherche-taxo-unifiee-dropdown"]')).toBeNull()
  })

  it('cocher écrit par le même `onToggle`, AVEC sa clé de rang ; l’écran reste ; le pied porte le chiffre de l’hôte', () => {
    const onToggle = vi.fn()
    render(<DansUneFeuille><Etat onToggle={onToggle} compteEcran="1 204 espèces" /></DansUneFeuille>)
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'corv' } })
    const option = within(ecran()).getAllByRole('option')[0]
    fireEvent.click(option)
    expect(onToggle).toHaveBeenCalledExactlyOnceWith('famille', 'Corvidae')
    expect(option).toHaveAttribute('aria-selected', 'true')
    expect(within(ecran()).getByRole('button', { name: 'Retour · 1 204 espèces' })).toBeInTheDocument()
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N10, D-N11) : la sous-ligne d'une suggestion porte le latin
 * d'un rang supra en ROMAIN, dans la liste flottante comme dans l'écran de choix ; sans nom
 * français, le latin n'apparaît qu'une fois (le libellé).
 */
describe('Sous-ligne latine en romain (série backlog-noms-fr)', () => {
  const ESPECES_NOMS: EspeceIndexable[] = [
    esp('Aves', 'Passeriformes', 'Corvidae', 'Oiseaux', 500),
    { regne: 'Animalia', phylum: 'Mollusca', classe: 'Gastropoda', ordre: 'Stylommatophora', famille: 'Succineidae', group2: 'Gastéropodes', observations: obs(40) } as EspeceIndexable,
  ]
  const DISPO_NOMS = {
    group2_inpn: ['Gastéropodes', 'Oiseaux'],
    regne: ['Animalia'],
    phylum: ['Chordata', 'Mollusca'],
    classe: ['Aves', 'Gastropoda'],
    ordre: ['Passeriformes', 'Stylommatophora'],
    famille: ['Corvidae', 'Succineidae'],
  }
  const monter = () =>
    render(<RechercheTaxonUnifiee especes={ESPECES_NOMS} disponibles={DISPO_NOMS} selection={{}} onToggle={vi.fn()} />)

  it('liste flottante, Aves : « Oiseaux », sous-ligne « Aves · dans … » en romain', () => {
    monter()
    const champ = screen.getByRole('combobox')
    fireEvent.focus(champ)
    fireEvent.change(champ, { target: { value: 'aves' } })
    const option = within(screen.getByRole('listbox')).getAllByRole('option').find((o) => o.getAttribute('data-cle') === 'classe')!
    expect(option.querySelector('.text-gradient')?.firstChild?.textContent).toBe('Oiseaux')
    const secondaire = within(option).getByTestId('recherche-taxo-secondaire')
    expect(secondaire.textContent).toMatch(/^Aves · dans /)
    expect(secondaire.className).not.toMatch(/\bitalic\b/)
  })

  it('liste flottante, famille absente du fichier : le latin une seule fois', () => {
    monter()
    const champ = screen.getByRole('combobox')
    fireEvent.focus(champ)
    fireEvent.change(champ, { target: { value: 'succin' } })
    const option = within(screen.getByRole('listbox')).getAllByRole('option').find((o) => o.getAttribute('data-cle') === 'famille')!
    expect((option.textContent?.match(/Succineidae/g) ?? []).length).toBe(1)
  })

  it('écran de choix : la seconde ligne d’un rang supra est en romain', () => {
    render(
      <DansUneFeuille>
        <RechercheTaxonUnifiee especes={ESPECES_NOMS} disponibles={DISPO_NOMS} selection={{}} onToggle={vi.fn()} />
      </DansUneFeuille>
    )
    fireEvent.click(ligne())
    fireEvent.change(within(ecran()).getByRole('combobox'), { target: { value: 'aves' } })
    const option = within(ecran()).getAllByRole('option').find((o) => o.textContent?.includes('Oiseaux'))!
    const detail = Array.from(option.querySelectorAll('span.truncate')).find((s) => s.textContent?.includes('Aves'))!
    expect(detail.textContent).toMatch(/^Classe · Aves · dans /)
    expect(detail.className).not.toMatch(/\bitalic\b/)
  })
})
