// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'écran de choix et sa ligne (backlog-smartphone-4, T3 : AC3 à AC6, AC9).
 *
 * ⛔ jsdom ne calcule aucun layout et n'ouvre aucun clavier : la géométrie (AC8) et le clavier
 * iOS (AC12) se prouvent en E2E et sur iPhone. Ici, l'ORDRE des gestes : le `focus()` du champ
 * est fait avant que le gestionnaire du toucher rende la main (AC4).
 */
import React, { useState } from 'react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { FeuilleEcranSuivant } from '../FeuilleEcranSuivant'
import LigneDeChoix, { type LigneDeChoixProps } from '../LigneDeChoix'
import type { OptionChoix, SourceChoix } from '@/lib/filters/ecranDeChoix'
import { resumeLigne } from '@/lib/filters/ecranDeChoix'
import { auditA11y } from '@/test/axe'

const FAMILLES: OptionChoix[] = [
  { value: 'Canidae', label: 'Canidés', compte: 3 },
  { value: 'Felidae', label: 'Félidés', compte: 2 },
  { value: 'Mustelidae', label: 'Mustélidés', compte: 0, inerte: true },
]

type Harnais = Partial<Omit<LigneDeChoixProps, 'source' | 'valeur'>> & {
  options?: OptionChoix[]
  multiple?: boolean
  onChoisir?: (v: string) => void | boolean
  valeursInitiales?: string[]
  reste?: number
}

function Harnais({ options = FAMILLES, multiple = true, onChoisir, valeursInitiales = [], reste, ...props }: Harnais) {
  const [requete, setRequete] = useState('')
  const [valeurs, setValeurs] = useState<string[]>(valeursInitiales)
  const q = requete.trim().toLowerCase()
  const source: SourceChoix = {
    requete,
    setRequete,
    options: q ? options.filter((o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)) : options,
    chargement: false,
    valeurs,
    multiple,
    reste,
    onChoisir: (v) => {
      const r = onChoisir?.(v)
      if (r === false) return false
      setValeurs((vs) => (multiple ? (vs.includes(v) ? vs.filter((x) => x !== v) : [...vs, v]) : [v]))
    },
  }
  const libelle = (v: string) => options.find((o) => o.value === v)?.label ?? v
  return (
    <div className="fixed inset-0 flex flex-col" data-testid="feuille">
      <FeuilleEcranSuivant>
        <LigneDeChoix
          titre="Famille"
          valeur={resumeLigne('Famille', valeurs, libelle, 'Toutes').valeur}
          source={source}
          recherche
          invite="Toutes les familles"
          {...props}
        />
      </FeuilleEcranSuivant>
    </div>
  )
}

const ligne = (nom: RegExp | string = /^Famille :/) => screen.getByRole('button', { name: nom })
const ecran = () => screen.getByTestId('ecran-de-choix')

afterEach(() => {
  vi.useRealTimers()
})

describe('LigneDeChoix : la ligne', () => {
  it('un bouton nommé par son texte visible, chevron décoratif, 44 px de haut', () => {
    render(<Harnais />)
    const b = ligne('Famille : Toutes')
    expect(b.textContent).toBe('Famille : Toutes')
    expect(b.className).toMatch(/\bmin-h-11\b/)
    const svg = b.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
  })
})

describe('EcranDeChoix : typographie des noms de taxons (backlog-noms-fr-4, D-N10)', () => {
  it('`labelItalique` met le libellé en italique ; `detailRomain` tient la seconde ligne en romain', () => {
    render(
      <Harnais
        options={[
          { value: 'espece:1', label: 'Xus yus', labelItalique: true },
          { value: 'classe:Aves', label: 'Oiseaux', detail: 'Aves · classe', detailRomain: true },
          { value: 'espece:2', label: 'Citron', detail: 'Gonepteryx rhamni' },
        ]}
      />,
    )
    fireEvent.click(ligne())
    expect(within(ecran()).getByText('Xus yus').className).toMatch(/\bitalic\b/)
    expect(within(ecran()).getByText('Oiseaux').className).not.toMatch(/\bitalic\b/)
    expect(within(ecran()).getByText('Aves · classe').className).not.toMatch(/\bitalic\b/)
    expect(within(ecran()).getByText('Gonepteryx rhamni').className).toMatch(/\bitalic\b/)
  })
})

describe('EcranDeChoix : écran suivant (AC3)', () => {
  it('le toucher monte l’écran dans l’emplacement : en-tête Retour, titre en h2, menu inerte', () => {
    render(<Harnais />)
    fireEvent.click(ligne())
    expect(screen.getByTestId('feuille-ecran-suivant-emplacement').contains(ecran())).toBe(true)
    expect(within(ecran()).getByRole('heading', { level: 2, name: 'Famille' })).toBeDefined()
    expect(within(ecran()).getAllByRole('button', { name: /^Retour/ })[0].textContent).toBe('Retour')
    expect(screen.getByTestId('feuille-premier-niveau').hasAttribute('inert')).toBe(true)
  })

  it('« Retour » démonte l’écran, retire `inert` et rend le focus à la ligne', () => {
    render(<Harnais />)
    fireEvent.click(ligne())
    fireEvent.click(within(ecran()).getAllByRole('button', { name: /^Retour/ })[0])
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(screen.getByTestId('feuille-premier-niveau').hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(ligne())
  })

  it('la requête est remise à zéro en sortant : l’écran rouvert montre toute la liste', () => {
    render(<Harnais />)
    fireEvent.click(ligne())
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'can' } })
    expect(within(ecran()).getAllByRole('option')).toHaveLength(1)
    fireEvent.click(within(ecran()).getAllByRole('button', { name: /^Retour/ })[0])
    fireEvent.click(ligne())
    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('')
    expect(within(ecran()).getAllByRole('option')).toHaveLength(3)
  })
})

describe('EcranDeChoix : le focus dans le geste (AC4, D5)', () => {
  it('le champ est focalisé à la fin du gestionnaire de clic, sans avancer d’horloge', () => {
    vi.useFakeTimers()
    render(<Harnais />)
    fireEvent.click(ligne())
    // Aucune horloge avancée, aucune frame attendue : le focus est déjà là.
    const champ = screen.getByRole('combobox', { name: 'Toutes les familles' })
    expect(document.activeElement).toBe(champ)
  })

  it('le champ fait 16 px (`text-base`) : sous 16 px, iOS zoome la page à l’ouverture (F2)', () => {
    render(<Harnais />)
    fireEvent.click(ligne())
    expect(screen.getByRole('combobox').className).toMatch(/\btext-base\b/)
  })
})

describe('EcranDeChoix : avec recherche (AC5)', () => {
  it('motif combobox : le focus reste dans le champ, flèche + Entrée cochent, le compte est annoncé', () => {
    render(<Harnais />)
    fireEvent.click(ligne())
    const champ = screen.getByRole('combobox')
    expect(champ.getAttribute('aria-controls')).toBe(within(ecran()).getByRole('listbox').id)
    expect(within(ecran()).getByRole('listbox').getAttribute('aria-multiselectable')).toBe('true')
    fireEvent.change(champ, { target: { value: 'can' } })
    expect(within(ecran()).getByText('1 valeur trouvée').getAttribute('aria-live')).toBe('polite')
    fireEvent.keyDown(champ, { key: 'ArrowDown' })
    const option = within(ecran()).getByRole('option', { name: /Canidés/ })
    expect(champ.getAttribute('aria-activedescendant')).toBe(option.id)
    fireEvent.keyDown(champ, { key: 'Enter' })
    expect(option.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(champ)
  })

  it('les messages sont HORS du listbox : rien trouvé, et « … et N autres »', () => {
    render(<Harnais reste={12} />)
    fireEvent.click(ligne())
    const listbox = within(ecran()).getByRole('listbox')
    const autres = within(ecran()).getByText('… et 12 autres : précisez la saisie.')
    expect(listbox.contains(autres)).toBe(false)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'xyz' } })
    const vide = within(ecran()).getByText(/Aucune valeur ne contient/)
    expect(vide.textContent).toBe('Aucune valeur ne contient «\u00a0xyz\u00a0».')
    expect(within(ecran()).getByRole('listbox').contains(vide)).toBe(false)
  })
})

describe('EcranDeChoix : coches sans recherche (AC5)', () => {
  it('pas de champ, focus sur l’écran nommé par son titre ; flèches, Espace et Entrée cochent', () => {
    render(<Harnais recherche={false} />)
    fireEvent.click(ligne())
    expect(within(ecran()).queryByRole('combobox')).toBeNull()
    expect(within(ecran()).queryByRole('textbox')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Famille' }))
    const listbox = within(ecran()).getByRole('listbox')
    expect(listbox.getAttribute('aria-multiselectable')).toBe('true')
    expect(listbox.tabIndex).toBe(0)
    // Le focus de la liste active sa première option ; une flèche passe à la seconde.
    fireEvent.focus(listbox)
    expect(listbox.getAttribute('aria-activedescendant')).toBe(within(ecran()).getByRole('option', { name: /Canidés/ }).id)
    fireEvent.keyDown(listbox, { key: 'ArrowDown' })
    const felides = within(ecran()).getByRole('option', { name: /Félidés/ })
    expect(listbox.getAttribute('aria-activedescendant')).toBe(felides.id)
    fireEvent.keyDown(listbox, { key: ' ' })
    expect(felides.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(listbox, { key: 'ArrowUp' })
    fireEvent.keyDown(listbox, { key: 'Enter' })
    expect(within(ecran()).getByRole('option', { name: /Canidés/ }).getAttribute('aria-selected')).toBe('true')
  })

  it('une valeur inerte est visible, `aria-disabled`, et ne se coche pas', () => {
    const onChoisir = vi.fn()
    render(<Harnais recherche={false} onChoisir={onChoisir} />)
    fireEvent.click(ligne())
    const inerte = within(ecran()).getByRole('option', { name: /Mustélidés/ })
    expect(inerte.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(inerte)
    expect(onChoisir).not.toHaveBeenCalled()
    expect(inerte.getAttribute('aria-selected')).toBe('false')
  })
})

describe('EcranDeChoix : simple revient, multiple reste (AC6)', () => {
  it('multiple : cocher applique et l’écran reste, l’option est `aria-selected`', () => {
    const onChoisir = vi.fn()
    render(<Harnais onChoisir={onChoisir} />)
    fireEvent.click(ligne())
    fireEvent.click(within(ecran()).getByRole('option', { name: /Canidés/ }))
    expect(onChoisir).toHaveBeenCalledWith('Canidae')
    expect(within(ecran()).getByRole('option', { name: /Canidés/ }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(within(ecran()).getByRole('option', { name: /Félidés/ }))
    fireEvent.click(within(ecran()).getAllByRole('button', { name: /^Retour/ })[0])
    expect(ligne().textContent).toBe('Famille : Canidés + 1')
  })

  it('simple : choisir applique, revient au menu, focus sur la ligne mise à jour', () => {
    const onChoisir = vi.fn()
    render(<Harnais multiple={false} recherche={false} onChoisir={onChoisir} />)
    fireEvent.click(ligne())
    expect(within(ecran()).getByRole('listbox').hasAttribute('aria-multiselectable')).toBe(false)
    fireEvent.click(within(ecran()).getByRole('option', { name: /Félidés/ }))
    expect(onChoisir).toHaveBeenCalledWith('Felidae')
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
    expect(document.activeElement).toBe(ligne('Famille : Félidés'))
  })

  it('simple : un choix qui rend `false` (confirmation en attente) garde l’écran', () => {
    render(<Harnais multiple={false} recherche={false} onChoisir={() => false} />)
    fireEvent.click(ligne())
    fireEvent.click(within(ecran()).getByRole('option', { name: /Félidés/ }))
    expect(screen.getByTestId('ecran-de-choix')).toBeDefined()
  })

  it('`avant` reçoit le retour : une confirmation peut revenir au menu', () => {
    render(
      <Harnais
        multiple={false}
        recherche={false}
        avant={(revenir) => (
          <button type="button" onClick={revenir}>
            Changer de type
          </button>
        )}
      />,
    )
    fireEvent.click(ligne())
    fireEvent.click(within(ecran()).getByRole('button', { name: 'Changer de type' }))
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
  })
})

describe('EcranDeChoix : le pied (AC6, D7)', () => {
  it('multiple : « Retour · N espèces » avec la valeur passée', () => {
    render(<Harnais compteEspeces="1 204 espèces" />)
    fireEvent.click(ligne())
    const pied = within(ecran()).getByRole('button', { name: 'Retour · 1 204 espèces' })
    // Pied sobre : aucun bouton en dégradé dans une feuille (backlog-smartphone-2 et 3).
    expect(pied.className).not.toMatch(/bg-gradient/)
    fireEvent.click(pied)
    expect(screen.queryByTestId('ecran-de-choix')).toBeNull()
  })

  it('multiple, valeur absente : « Retour » sans chiffre, ⛔ jamais « 0 espèce »', () => {
    render(<Harnais compteEspeces={null} />)
    fireEvent.click(ligne())
    const retours = within(ecran()).getAllByRole('button', { name: /^Retour/ })
    expect(retours.map((b) => b.textContent)).toEqual(['Retour', 'Retour'])
    expect(within(ecran()).queryByText(/0 espèce/)).toBeNull()
  })

  it('simple : pas de pied', () => {
    render(<Harnais multiple={false} compteEspeces="3 espèces" />)
    fireEvent.click(ligne())
    expect(within(ecran()).getAllByRole('button', { name: /^Retour/ })).toHaveLength(1)
  })
})

describe('EcranDeChoix : sections (contrat `groupe`, story 5)', () => {
  it('les options d’un même groupe sont rangées sous un groupe nommé, dans le listbox', () => {
    render(
      <Harnais
        options={[
          { value: 'Aves', label: 'Oiseaux', groupe: 'Classe' },
          { value: 'Canidae', label: 'Canidés', groupe: 'Famille' },
        ]}
      />,
    )
    fireEvent.click(ligne())
    const listbox = within(ecran()).getByRole('listbox')
    const groupes = within(listbox).getAllByRole('group')
    expect(groupes.map((g) => g.getAttribute('aria-label'))).toEqual(['Classe', 'Famille'])
    expect(within(groupes[1]).getByRole('option', { name: /Canidés/ })).toBeDefined()
  })
})

describe('EcranDeChoix : axe-core (AC9)', () => {
  it('0 violation : la ligne, l’écran avec recherche, l’écran à coches, l’écran simple', async () => {
    const { unmount } = render(<Harnais compteEspeces="3 espèces" />)
    expect(await auditA11y(document.body)).toEqual([])
    fireEvent.click(ligne())
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'c' } })
    expect(await auditA11y(ecran())).toEqual([])
    unmount()

    const coches = render(<Harnais recherche={false} />)
    fireEvent.click(ligne())
    expect(await auditA11y(ecran())).toEqual([])
    coches.unmount()

    render(<Harnais recherche={false} multiple={false} />)
    fireEvent.click(ligne())
    expect(await auditA11y(ecran())).toEqual([])
  })
})
