// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-26-epaisseur-contours-accueil`, AC8 : le réglage commun de l'épaisseur des
 * contours de la carte d'accueil.
 */
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import EpaisseurContourControl from '../EpaisseurContourControl'
import { FACTEURS_CONTOUR } from '@/lib/polygonOutline'

const curseur = () => screen.getByRole('slider', { name: 'Épaisseur des contours' }) as HTMLInputElement

describe('EpaisseurContourControl', () => {
  it('un curseur natif à crans sur les index de `FACTEURS_CONTOUR`', () => {
    render(<EpaisseurContourControl value={1} onChange={() => {}} />)
    const c = curseur()
    expect(c.type).toBe('range')
    expect(Number(c.min)).toBe(0)
    expect(Number(c.max)).toBe(FACTEURS_CONTOUR.length - 1)
    expect(Number(c.step)).toBe(1)
    expect(Number(c.value)).toBe(FACTEURS_CONTOUR.indexOf(1))
  })

  it.each([
    [0, 'Trait invisible'],
    [0.5, 'Fin'],
    [1, 'Normal'],
    [1.5, 'Épais'],
  ] as const)('cran %s : libellé « %s » affiché et lu par `aria-valuetext`', (f, libelle) => {
    render(<EpaisseurContourControl value={f} onChange={() => {}} />)
    expect(curseur().getAttribute('aria-valuetext')).toBe(libelle)
    expect(screen.getByText(libelle)).toBeInTheDocument()
  })

  it('déplacer le curseur remonte le FACTEUR du cran, pas son index', () => {
    const onChange = vi.fn()
    render(<EpaisseurContourControl value={1} onChange={onChange} />)
    fireEvent.change(curseur(), { target: { value: '1' } })
    expect(onChange).toHaveBeenCalledWith(0.5)
    fireEvent.change(curseur(), { target: { value: '0' } })
    expect(onChange).toHaveBeenCalledWith(0)
  })

  it('l’aide parle au visiteur, sans « px », « zoom » ni « multiplicateur »', () => {
    const { container } = render(<EpaisseurContourControl value={1} onChange={() => {}} />)
    expect(
      screen.getByText(
        'Vaut pour toutes les cartes de l’observatoire, pages territoire, images exportées et fiches comprises. Sur la carte d’accueil, le trait s’affine quand on la regarde de loin et s’épaissit quand on s’approche. Sur un territoire avec beaucoup de communes, un trait fin laisse mieux voir les couleurs. Le contour du territoire choisi garde toujours son épaisseur.',
      ),
    ).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/px|zoom|multiplicateur/i)
  })

  it('aucune case ni bouton « supprimer » : 0 n’est que le cran le plus bas', () => {
    render(<EpaisseurContourControl value={0} onChange={() => {}} />)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('au cran 0 seulement, un avertissement non bloquant', () => {
    const { rerender } = render(<EpaisseurContourControl value={0.5} onChange={() => {}} />)
    expect(screen.queryByRole('alert')).toBeNull()
    rerender(<EpaisseurContourControl value={0} onChange={() => {}} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Sans trait visible, deux zones voisines de même couleur se confondent.')
    expect(curseur()).not.toBeDisabled()
  })
})
