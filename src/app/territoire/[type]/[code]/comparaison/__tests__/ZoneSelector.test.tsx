// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-14 : le sélecteur de la comparaison, hissé au niveau du module (D14-2).
 *
 * AC3 : le champ reste le même nœud et garde le focus pendant la frappe (F1 : déclaré dans le
 * rendu du parent, il remontait à chaque lettre et le clavier d'iOS se refermait).
 * AC4 : un rendu du parent sans changement de recherche ne remet pas la liste en haut.
 * AC5 : le champ est fait pour être tapé, et rien ne prend le focus à l'arrivée.
 */
import React, { useState } from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import ZoneSelector from '../ZoneSelector'
import type { TerritoireStats } from '@/utils/csvLoader'

const ZONES: TerritoireStats[] = [
  { code: 'A1', nom: 'Abbeville', nb_obs: 1200, nb_esp: 350 },
  { code: 'A2', nom: 'Abbécourt', nb_obs: 300, nb_esp: 90 },
  { code: 'M1', nom: 'Marais', nb_obs: 100, nb_esp: 10 },
] as TerritoireStats[]

/** Le parent tel que `TerritoireComparisonClient` le câble : état de recherche, filtrage, et un
 *  rendu provoqué de l'extérieur (l'arrivée d'une donnée) sans toucher à la recherche. */
let provoquerRendu: () => void = () => {}
function Parent() {
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCode, setSelectedCode] = useState('')
  const [, setTic] = useState(0)
  provoquerRendu = () => setTic((n) => n + 1)
  const zones = ZONES.filter((z) => (z.nom ?? '').toLowerCase().includes(searchTerm.toLowerCase()))
  return (
    <ZoneSelector
      typeLabel="Communes"
      type="com"
      zones={zones}
      searchTerm={searchTerm}
      onSearchChange={setSearchTerm}
      selectedCode={selectedCode}
      onSelect={setSelectedCode}
      hauteurClasse="h-svh"
    />
  )
}

const champ = () => screen.getByRole('textbox', { name: 'Rechercher un territoire à comparer' })
const liste = (c: HTMLElement) => c.querySelector('[data-selecteur-liste]') as HTMLElement

describe('ZoneSelector, backlog-smartphone-14', () => {
  it('AC3 · le champ reste le même nœud et garde le focus à chaque lettre', () => {
    render(<Parent />)
    const avant = champ()
    avant.focus()
    let saisie = ''
    for (const lettre of 'Abb') {
      saisie += lettre
      fireEvent.change(champ(), { target: { value: saisie } })
      expect(champ()).toBe(avant)
      expect(document.activeElement).toBe(avant)
    }
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })

  it('AC4 · un rendu du parent sans changement de recherche garde la position de la liste', () => {
    const { container } = render(<Parent />)
    const l = liste(container)
    l.scrollTop = 300
    act(() => provoquerRendu())
    expect(liste(container)).toBe(l)
    expect(liste(container).scrollTop).toBe(300)
  })

  it('AC5 · le champ est fait pour être tapé, sans autofocus', () => {
    render(<Parent />)
    const c = champ()
    expect(document.activeElement).toBe(document.body)
    expect(c.getAttribute('enterkeyhint')).toBe('search')
    expect(c.getAttribute('autocorrect')).toBe('off')
    expect(c.getAttribute('autocapitalize')).toBe('off')
    expect(c.getAttribute('spellcheck')).toBe('false')
    expect(c.hasAttribute('autofocus')).toBe(false)
    expect(c.getAttribute('type')).toBe('text')
    // F7 : 16 px sous 1024 (sinon Safari iOS zoome au focus), 14 px au-delà comme avant.
    expect(c.className).toMatch(/(^|\s)text-base(\s|$)/)
    expect(c.className).toMatch(/(^|\s)lg:text-sm(\s|$)/)
  })

  it('AC2 · la liste retient son défilement (`overscroll-contain`)', () => {
    const { container } = render(<Parent />)
    expect(liste(container).className).toMatch(/(^|\s)overscroll-contain(\s|$)/)
  })

  it('⛔ D14-2 · `TerritoireComparisonClient` importe le composant, il ne le déclare pas dans son rendu', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../TerritoireComparisonClient.tsx'), 'utf8')
    expect(src).toMatch(/^import ZoneSelector from '\.\/ZoneSelector'$/m)
    expect(src).not.toMatch(/const\s+ZoneSelector\s*=/)
  })
})

describe('ZoneSelector, backlog-zones-taxons-sans-espece', () => {
  const rendre = (zones: TerritoireStats[]) =>
    render(
      <ZoneSelector
        typeLabel="Communes"
        type="com"
        zones={zones}
        searchTerm=""
        onSearchChange={() => {}}
        selectedCode=""
        onSelect={() => {}}
        hauteurClasse="h-svh"
      />,
    )
  const ligne = (nom: string) => screen.getByText(nom).closest('button') as HTMLElement

  it('une zone observée sans espèce affiche ses taxons, au singulier et au pluriel', () => {
    rendre([
      { code: '62839', nom: 'Vaulx-Vraucourt', nb_obs: 1, nb_esp: 0, nb_taxons: 1 },
      { code: 'Z1', nom: 'Zone supra', nb_obs: 4, nb_esp: 0, nb_taxons: 3 },
    ])
    expect(ligne('Vaulx-Vraucourt').textContent).toContain('1 taxon')
    expect(ligne('Vaulx-Vraucourt').textContent).not.toContain('esp.')
    expect(ligne('Zone supra').textContent).toContain('3 taxons')
  })

  it('une zone vide et une zone ordinaire gardent « esp. »', () => {
    rendre([
      { code: '62879', nom: 'Warluzel', nb_obs: 0, nb_esp: 0 },
      { code: '62841', nom: 'Vaulx-Milieu', nb_obs: 55, nb_esp: 8 },
    ])
    expect(ligne('Warluzel').textContent).toContain('0 esp.')
    expect(ligne('Vaulx-Milieu').textContent).toContain('8 esp.')
  })
})
