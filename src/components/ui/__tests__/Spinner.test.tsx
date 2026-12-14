// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-18 (AC1) : la roue de chargement unique du site public.
 */
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { Spinner, TAILLES_SPINNER, type TailleSpinner } from '../Spinner'

const roue = (el: HTMLElement) => el.firstElementChild as HTMLElement

describe('<Spinner> (story backlog-admin-18, AC1)', () => {
  it('décorative : `aria-hidden`, le sens passe par le texte voisin ou le `role="status"` de l’appelant', () => {
    const { container } = render(<Spinner taille={32} surface="fiche" />)
    expect(roue(container).getAttribute('aria-hidden')).toBe('true')
    expect(roue(container).hasAttribute('role')).toBe(false)
  })

  it('bordure basse colorée par le jeton `--color-spinner` (utilitaire `border-spinner`), plus par l’ambre', () => {
    const { container } = render(<Spinner taille={32} surface="fiche" />)
    const classes = roue(container).className.split(' ')
    expect(classes).toEqual(expect.arrayContaining(['animate-spin', 'rounded-full', 'border-spinner']))
    expect(roue(container).className).not.toMatch(/amber/)
  })

  // Les cinq tailles des neuf roues relevées le 2026-10-02 : diamètre et épaisseur ensemble.
  it.each([
    [32, 'h-8 w-8 border-b-2'],
    [40, 'h-10 w-10 border-b-2'],
    [48, 'h-12 w-12 border-b-3'],
    [64, 'h-16 w-16 border-b-3'],
    [80, 'h-20 w-20 border-b-3'],
  ] as const)('taille %i : classes statiques « %s »', (taille, attendu) => {
    expect(TAILLES_SPINNER[taille]).toBe(attendu)
    const { container } = render(<Spinner taille={taille} surface="fiche" />)
    expect(roue(container).className).toBe(`animate-spin rounded-full ${attendu} border-spinner`)
  })

  it('la table ne porte que des classes écrites en clair (aucune construite par interpolation)', () => {
    const CLASSE = /^(?:h|w)-\d+$|^border-b-\d$/
    for (const classes of Object.values(TAILLES_SPINNER)) {
      for (const c of classes.split(' ')) expect(c, c).toMatch(CLASSE)
    }
    expect(Object.keys(TAILLES_SPINNER).map(Number)).toEqual([32, 40, 48, 64, 80])
  })

  it('les marges restent à l’appelant, à la suite des classes de la roue', () => {
    const { container } = render(<Spinner taille={80} surface="fiche" className="mx-auto mb-6" />)
    expect(roue(container).className).toBe('animate-spin rounded-full h-20 w-20 border-b-3 border-spinner mx-auto mb-6')
  })

  it('`testId` posé en `data-testid`, absent sinon', () => {
    const avec = render(<Spinner taille={32} surface="fiche" testId="apercu-roue" />)
    expect(roue(avec.container).getAttribute('data-testid')).toBe('apercu-roue')
    const sans = render(<Spinner taille={32} surface="fiche" />)
    expect(roue(sans.container).hasAttribute('data-testid')).toBe(false)
  })

  it('le type refuse une taille hors table', () => {
    // @ts-expect-error 24 n'est pas une taille de la table
    const taille: TailleSpinner = 24
    void taille
  })
})
