// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * « Amphibiens » dans la recherche du choroplèthe (story `backlog-noms-fr-2`, AC2 à AC5).
 *
 * La route rend de la donnée latine (mockée ici telle qu'elle la rend) ; le composant la nomme
 * en français, garde le latin en sous-ligne, et pose un filtre dont l'`id` reste latin (D-N2).
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react'
import type { ChoroplethSuggestions } from '@/lib/data/choropleth'
import { encodeChoroplethFiltreToParams } from '@/utils/urlUtils'

const loadChoroplethSuggestions = vi.fn<() => Promise<ChoroplethSuggestions>>()
vi.mock('@/lib/data/choropleth', () => ({
  loadChoroplethSuggestions: (...args: unknown[]) => loadChoroplethSuggestions(...(args as [])),
}))

const setChoroplethFiltre = vi.fn()
const mockState = {
  choroplethFiltre: null as null | { kind: 'espece' | 'supra'; rang: string; id: number | string; label: string },
  choroplethAllowedRanks: ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'],
  activeTerritoireType: 'com',
  setChoroplethFiltre,
}
vi.mock('@/store/useAppStore', () => ({
  useAppStore: <T,>(selector?: (s: typeof mockState) => T) => (selector ? selector(mockState) : mockState),
}))

import ChoroplethTaxoSearch from '../ChoroplethTaxoSearch'

const AMPHIBIENS: ChoroplethSuggestions = {
  categories: [{ rang: 'classe', label: 'Classes', items: [{ id: 'Amphibia', label: 'Amphibia', parent: 'Chordata' }] }],
}
const OISEAUX: ChoroplethSuggestions = {
  categories: [{ rang: 'classe', label: 'Classes', items: [{ id: 'Aves', label: 'Aves', parent: 'Chordata' }] }],
}
const AMPHIBI: ChoroplethSuggestions = {
  categories: [{
    rang: 'espece', label: 'Espèces', items: [
      { id: 64169, label: 'Succinea putris', vern: 'Ambrette amphibie', parent: 'Succineidae' },
      { id: 61258, label: 'Arvicola sapidus', vern: "Campagnol amphibie, Rat d'eau", parent: 'Cricetidae' },
      { id: 61281, label: 'Arvicola amphibius', vern: 'Campagnol fouisseur', parent: 'Cricetidae' },
    ],
  }],
}
const PIERIDE: ChoroplethSuggestions = {
  categories: [{
    rang: 'espece', label: 'Espèces', items: [
      { id: 54417, label: 'Gonepteryx rhamni', vern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', parent: 'Pieridae' },
    ],
  }],
}

const chercher = (saisie: string) => fireEvent.change(screen.getByRole('combobox'), { target: { value: saisie } })
const surlignes = (el: HTMLElement) => Array.from(el.querySelectorAll('mark')).map((m) => m.textContent)

beforeEach(() => {
  vi.clearAllMocks()
  mockState.choroplethFiltre = null
})
afterEach(() => cleanup())

describe('AC2 : un rang supra se trouve par son nom français', () => {
  it('« amphibiens » propose la classe « Amphibiens », sous-ligne « Amphibia · classe · Chordés »', async () => {
    loadChoroplethSuggestions.mockResolvedValue(AMPHIBIENS)
    render(<ChoroplethTaxoSearch />)
    chercher('amphibiens')
    const option = await screen.findByRole('option', { name: /Amphibiens/ })
    expect(option.textContent).toContain('Amphibia · classe · Chordés')
    // Le latin d'un rang supra est en romain (D-N10).
    expect(within(option).getByText('Amphibia').closest('.italic')).toBeNull()
  })
})

describe('AC3 : chaque ligne dit pourquoi elle est là', () => {
  it('« amphibi » : le nom français en titre, le binôme en italique, la portion saisie surlignée', async () => {
    loadChoroplethSuggestions.mockResolvedValue(AMPHIBI)
    render(<ChoroplethTaxoSearch />)
    chercher('amphibi')
    const [ambrette, campagnol, fouisseur] = await screen.findAllByRole('option')
    expect(ambrette.textContent).toMatch(/^Ambrette amphibie/)
    expect(ambrette.textContent).toContain('Succinea putris · espèce · Succineidae')
    expect(surlignes(ambrette)).toEqual(['amphibi'])
    expect(campagnol.textContent).toMatch(/^Campagnol amphibie/)
    // Trouvé par le latin : le surlignage porte sur la sous-ligne, en italique.
    expect(fouisseur.textContent).toMatch(/^Campagnol fouisseur/)
    const marque = fouisseur.querySelector('mark')!
    expect(marque.textContent).toBe('amphibi')
    expect(marque.closest('.italic')?.textContent).toBe('Arvicola amphibius')
  })

  it('« piéride du ner » propose « Citron » avec « aussi : Piéride du Nerprun », portion surlignée', async () => {
    loadChoroplethSuggestions.mockResolvedValue(PIERIDE)
    render(<ChoroplethTaxoSearch />)
    chercher('piéride du ner')
    const option = await screen.findByRole('option', { name: /Citron/ })
    expect(option.textContent).toContain('aussi : Piéride du Nerprun')
    expect(surlignes(option)).toEqual(['Piéride du Ner'])
  })
})

describe('AC4 : choisir « Oiseaux » pose l’identifiant latin (D-N2)', () => {
  it('store : { rang: classe, id: Aves } ; URL : choroValeur=Aves', async () => {
    loadChoroplethSuggestions.mockResolvedValue(OISEAUX)
    render(<ChoroplethTaxoSearch />)
    chercher('oiseau')
    fireEvent.mouseDown(await screen.findByRole('option', { name: /Oiseaux/ }))
    expect(setChoroplethFiltre).toHaveBeenCalledTimes(1)
    const filtre = setChoroplethFiltre.mock.calls[0][0]
    expect(filtre).toMatchObject({ kind: 'supra', rang: 'classe', id: 'Aves' })
    expect(encodeChoroplethFiltreToParams(filtre).get('choroValeur')).toBe('Aves')
  })

  it('la pastille affiche « Oiseaux · classe »', () => {
    mockState.choroplethFiltre = { kind: 'supra', rang: 'classe', id: 'Aves', label: 'Aves' }
    render(<ChoroplethTaxoSearch />)
    expect(screen.getByText('Oiseaux')).toBeTruthy()
    expect(screen.getByText('· classe')).toBeTruthy()
  })

  it('choisir une espèce pose son cd_ref_sp, et son nom français en libellé', async () => {
    loadChoroplethSuggestions.mockResolvedValue(PIERIDE)
    render(<ChoroplethTaxoSearch />)
    chercher('citron')
    fireEvent.mouseDown(await screen.findByRole('option', { name: /Citron/ }))
    expect(setChoroplethFiltre).toHaveBeenCalledWith({ kind: 'espece', rang: 'espece', id: 54417, label: 'Citron' })
  })
})

describe('AC5 : un lien ancien en latin s’affiche en français, sans migration', () => {
  it('choroValeur=Amphibia&choroLabel=Amphibia : la pastille dit « Amphibiens », « Affiner dans Amphibiens… »', () => {
    mockState.choroplethFiltre = { kind: 'supra', rang: 'classe', id: 'Amphibia', label: 'Amphibia' }
    render(<ChoroplethTaxoSearch />)
    expect(screen.getByRole('button', { name: 'Retirer le filtre Amphibiens' })).toBeTruthy()
    expect(screen.getByRole('combobox')).toHaveAttribute('placeholder', 'Affiner dans Amphibiens…')
  })
})

/**
 * Story `backlog-noms-fr-4` (D-N10) : une espèce sans nom français a son binôme pour titre, en
 * italique ; une espèce nommée garde un titre romain (« Citron ») et son binôme en sous-ligne.
 */
describe('backlog-noms-fr-4 : le titre latin d’une espèce sans nom est en italique', () => {
  const SANS_NOM: ChoroplethSuggestions = {
    categories: [{ rang: 'espece', label: 'Espèces', items: [{ id: 999001, label: 'Xus yus', vern: null, parent: 'Succineidae' }] }],
  }

  it('« Xus yus » : titre en italique, le latin une seule fois', async () => {
    loadChoroplethSuggestions.mockResolvedValue(SANS_NOM)
    render(<ChoroplethTaxoSearch />)
    chercher('xus')
    // Le surlignage découpe le titre (« <mark>Xus</mark> yus ») : la ligne se cherche par son texte.
    const [option] = await screen.findAllByRole('option')
    expect(option.textContent).toMatch(/^Xus yus/)
    const titre = option.querySelector('.text-gradient') as HTMLElement
    expect(titre.className).toMatch(/\bitalic\b/)
    expect((option.textContent?.match(/Xus yus/g) ?? []).length).toBe(1)
  })

  it('« Citron » : titre romain, *Gonepteryx rhamni* en sous-ligne italique', async () => {
    loadChoroplethSuggestions.mockResolvedValue(PIERIDE)
    render(<ChoroplethTaxoSearch />)
    chercher('citron')
    const option = await screen.findByRole('option', { name: /Citron/ })
    const titre = option.querySelector('.text-gradient') as HTMLElement
    expect(titre.textContent).toBe('Citron')
    expect(titre.className).not.toMatch(/\bitalic\b/)
    expect(within(option).getByText('Gonepteryx rhamni').closest('.italic')).not.toBeNull()
  })

  it('Aves : titre romain « Oiseaux »', async () => {
    loadChoroplethSuggestions.mockResolvedValue(OISEAUX)
    render(<ChoroplethTaxoSearch />)
    chercher('oiseaux')
    const option = await screen.findByRole('option', { name: /Oiseaux/ })
    expect((option.querySelector('.text-gradient') as HTMLElement).className).not.toMatch(/\bitalic\b/)
  })
})
