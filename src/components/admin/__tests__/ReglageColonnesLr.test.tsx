// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-liste-patrimoniale-colonnes-lr` (AC9) : la rubrique « Colonnes de Listes rouges »
 * du panneau « Personnaliser » de la stat patrimoniale.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { ReglageColonnesLr, type ListeColonneAdmin } from '../ReglageColonnesLr'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

const LISTES: ListeColonneAdmin[] = [
  { cle: 'LRR|INSEER32', libelle: 'Liste rouge Hauts-de-France', nbEspeces: 180 },
  { cle: 'LRN|TERFXFR', libelle: 'Liste rouge France métropolitaine', nbEspeces: 212 },
  { cle: 'LRE|EUROPE', libelle: 'Liste rouge Europe', nbEspeces: 1 },
  { cle: 'LRM|WORLD', libelle: 'Liste rouge Monde', nbEspeces: 300 },
]

function monter(valeur: string[] | undefined, listePreferee: string | null = null) {
  const onChange = vi.fn()
  render(<ReglageColonnesLr valeur={valeur} onChange={onChange} listes={LISTES} listePreferee={listePreferee} />)
  return onChange
}

const caseDe = (nom: RegExp) => screen.getByRole('checkbox', { name: nom }) as HTMLInputElement

describe('ReglageColonnesLr', () => {
  it('dit que le tableau montre les listes cochées et elles seules, et renvoie à la page Espèces', () => {
    monter(undefined, 'LRR|INSEER32')
    const rubrique = screen.getByTestId('reglage-colonnes-lr')
    expect(rubrique.textContent).toContain('et seulement elles')
    expect(rubrique.textContent).not.toContain('Statut LR')
    expect(within(rubrique).getByRole('link').getAttribute('href')).toBe('/admin/especes')
  })

  it('sans réglage, la Liste rouge privilégiée est cochée : c’est la colonne par défaut', () => {
    monter(undefined, 'LRR|INSEER32')
    expect(caseDe(/Hauts-de-France/).checked).toBe(true)
    expect(caseDe(/France métropolitaine/).checked).toBe(false)
    expect(screen.getByTestId('colonnes-lr-privilegiee').closest('li')?.textContent).toContain('Hauts-de-France')
  })

  it('sans réglage, cocher une autre liste l’ajoute APRÈS la privilégiée', () => {
    const onChange = monter(undefined, 'LRR|INSEER32')
    fireEvent.click(caseDe(/France métropolitaine/))
    expect(onChange).toHaveBeenLastCalledWith(['LRR|INSEER32', 'LRN|TERFXFR'])
  })

  it('décocher la privilégiée quand une autre est cochée : seule l’autre reste', () => {
    const onChange = monter(['LRR|INSEER32', 'LRN|TERFXFR'], 'LRR|INSEER32')
    fireEvent.click(caseDe(/Hauts-de-France/))
    expect(onChange).toHaveBeenLastCalledWith(['LRN|TERFXFR'])
  })

  it('revenir à la seule privilégiée, c’est revenir au défaut : `undefined`, la barre ne compte rien', () => {
    const onChange = monter(['LRR|INSEER32', 'LRN|TERFXFR'], 'LRR|INSEER32')
    fireEvent.click(caseDe(/France métropolitaine/))
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it('la privilégiée seule cochée ne se décoche pas : la décocher ne changerait rien', () => {
    monter(undefined, 'LRR|INSEER32')
    expect(caseDe(/Hauts-de-France/).disabled).toBe(true)
  })

  it('sans liste privilégiée, aucune case n’est cochée par défaut', () => {
    monter(undefined, null)
    expect(screen.getAllByRole('checkbox').every((c) => !(c as HTMLInputElement).checked)).toBe(true)
    expect(screen.queryByTestId('colonnes-lr-privilegiee')).toBeNull()
  })

  it('une liste privilégiée absente de l’inventaire n’est pas cochée d’office', () => {
    monter(undefined, 'LRR|INSEER22')
    expect(screen.getAllByRole('checkbox').every((c) => !(c as HTMLInputElement).checked)).toBe(true)
  })

  it('une seule liste de cases : les cochées en tête, dans l’ordre des colonnes, puis les autres', () => {
    monter(['LRM|WORLD', 'LRN|TERFXFR'], null)
    const libelles = screen.getAllByRole('checkbox').map((c) => c.closest('li')?.textContent ?? '')
    expect(libelles[0]).toMatch(/^1\..*Monde/)
    expect(libelles[1]).toMatch(/^2\..*France métropolitaine/)
    expect(libelles.slice(2).join(' ')).toMatch(/Hauts-de-France.*Europe/)
    expect(screen.queryByRole('list', { name: 'Ordre des colonnes' })).toBeNull()
  })

  it('nomme chaque liste avec son volume pour tout l’observatoire, singulier compris', () => {
    monter(undefined)
    expect(screen.getByText('Liste rouge France métropolitaine : 212 espèces de l’observatoire')).toBeTruthy()
    expect(screen.getByText('Liste rouge Europe : 1 espèce de l’observatoire')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/INSEE|TERFXFR|LRN|territoire/)
  })

  it('cocher ajoute EN FIN de liste ; décocher la dernière rend `undefined`', () => {
    const onChange = monter(['LRN|TERFXFR'])
    fireEvent.click(screen.getByRole('checkbox', { name: /Hauts-de-France/ }))
    expect(onChange).toHaveBeenLastCalledWith(['LRN|TERFXFR', 'LRR|INSEER32'])
    fireEvent.click(screen.getByRole('checkbox', { name: /France métropolitaine/ }))
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it('trois au plus : la quatrième case est désactivée, et la raison est dite', () => {
    monter(['LRR|INSEER32', 'LRN|TERFXFR', 'LRE|EUROPE'])
    expect((screen.getByRole('checkbox', { name: /Liste rouge Monde/ }) as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('checkbox', { name: /Hauts-de-France/ }) as HTMLInputElement).disabled).toBe(false)
    expect(screen.getByTestId('colonnes-lr-plein').textContent).toContain('Trois colonnes au plus')
  })

  it('l’ordre se change par les boutons, sans glisser', () => {
    const onChange = monter(['LRR|INSEER32', 'LRN|TERFXFR'])
    fireEvent.click(screen.getByRole('button', { name: 'Placer « Liste rouge France métropolitaine » plus à gauche' }))
    expect(onChange).toHaveBeenLastCalledWith(['LRN|TERFXFR', 'LRR|INSEER32'])
    expect((screen.getByRole('button', { name: 'Placer « Liste rouge Hauts-de-France » plus à gauche' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('une clé stockée absente de la base : affichée, avertie, jamais réparée en silence', () => {
    const onChange = monter(['LRR|INSEER22', 'LRN|TERFXFR'])
    expect(screen.getByText('Liste rouge absente de la base')).toBeTruthy()
    expect(screen.getByTestId('colonnes-lr-absente')).toBeTruthy()
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(caseDe(/absente de la base/))
    expect(onChange).toHaveBeenLastCalledWith(['LRN|TERFXFR'])
  })

  it('inventaire illisible : l’écran le dit', () => {
    render(<ReglageColonnesLr valeur={undefined} onChange={vi.fn()} listes={[]} />)
    expect(screen.getByText(/n’ont pas pu être lues/)).toBeTruthy()
  })
})
