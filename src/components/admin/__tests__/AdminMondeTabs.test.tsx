// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — src/components/admin/AdminMondeTabs.tsx (story 12-1, AC5 / INV-B).
 *
 * Vérifie :
 * - parseMondeParam : whitelist + défaut + valeur inconnue → défaut + tableau.
 * - isMondeTabDisabled : grisé en mono-monde opposé, jamais en dual.
 * - Rendu : onglet actif (aria-current), liens ?monde=, onglet désactivé grisé
 *   (aria-disabled, pas de lien) + mention explicative (INV-B).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AdminMondeTabs, parseMondeParam, isMondeTabDisabled, resolveActiveMonde } from '../AdminMondeTabs'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

describe('parseMondeParam()', () => {
  it('especes → especes', () => expect(parseMondeParam('especes')).toBe('especes'))
  it('territoires → territoires', () => expect(parseMondeParam('territoires')).toBe('territoires'))
  it('valeur inconnue → défaut territoires', () => expect(parseMondeParam('zzz')).toBe('territoires'))
  it('absent → défaut territoires', () => {
    expect(parseMondeParam(undefined)).toBe('territoires')
    expect(parseMondeParam(null)).toBe('territoires')
  })
  it('tableau (param répété) → première valeur normalisée', () =>
    expect(parseMondeParam(['especes', 'territoires'])).toBe('especes'))
})

describe('isMondeTabDisabled()', () => {
  it('dual → aucun onglet désactivé', () => {
    expect(isMondeTabDisabled('territoires', 'dual')).toBe(false)
    expect(isMondeTabDisabled('especes', 'dual')).toBe(false)
  })
  it('mode territoire → especes désactivé, territoires actif', () => {
    expect(isMondeTabDisabled('especes', 'territoire')).toBe(true)
    expect(isMondeTabDisabled('territoires', 'territoire')).toBe(false)
  })
  it('mode espece → territoires désactivé, especes actif', () => {
    expect(isMondeTabDisabled('territoires', 'espece')).toBe(true)
    expect(isMondeTabDisabled('especes', 'espece')).toBe(false)
  })
})

describe('resolveActiveMonde()', () => {
  it('dual → renvoie l’onglet demandé tel quel', () => {
    expect(resolveActiveMonde('especes', 'dual')).toBe('especes')
    expect(resolveActiveMonde('territoires', 'dual')).toBe('territoires')
  })
  it('demande un monde désactivé → retombe sur le monde activé', () => {
    expect(resolveActiveMonde('especes', 'territoire')).toBe('territoires')
    expect(resolveActiveMonde('territoires', 'espece')).toBe('especes')
  })
  it('demande le monde activé → inchangé', () => {
    expect(resolveActiveMonde('territoires', 'territoire')).toBe('territoires')
    expect(resolveActiveMonde('especes', 'espece')).toBe('especes')
  })
})

describe('AdminMondeTabs — rendu', () => {
  it('?monde= sur le monde non publié → le monde publié porte aria-current (jamais « aucun actif »)', () => {
    // mode territoire, mais URL ?monde=especes (especes désactivé)
    render(<AdminMondeTabs appMode="territoire" activeMonde="especes" />)
    // Territoires (monde activé) doit être l'onglet actif effectif
    expect(screen.getByRole('link', { name: 'Territoires' })).toHaveAttribute('aria-current', 'page')
    // Espèces reste grisé (pas un lien)
    expect(screen.queryByRole('link', { name: 'Espèces' })).toBeNull()
  })

  it('dual : 2 liens, l’actif porte aria-current="page"', () => {
    render(<AdminMondeTabs appMode="dual" activeMonde="especes" />)
    const territoires = screen.getByRole('link', { name: 'Territoires' })
    const especes = screen.getByRole('link', { name: 'Espèces' })
    expect(territoires).toHaveAttribute('href', '?monde=territoires')
    expect(especes).toHaveAttribute('href', '?monde=especes')
    expect(especes).toHaveAttribute('aria-current', 'page')
    expect(territoires).not.toHaveAttribute('aria-current')
  })

  it('mono-monde : l’onglet du monde non publié est ABSENT, ni grisé ni inerte (backlog-admin-14a, AC3 ; INV-B retiré)', () => {
    const { container } = render(<AdminMondeTabs appMode="territoire" activeMonde="territoires" />)
    // Territoires reste un lien actif
    expect(screen.getByRole('link', { name: 'Territoires' })).toHaveAttribute('aria-current', 'page')
    // Espèces n'existe plus à l'écran : ni lien, ni texte, ni élément grisé
    expect(screen.queryByText('Espèces')).toBeNull()
    expect(container.querySelector('[aria-disabled]')).toBeNull()
    expect(screen.queryByText(/Inactif/)).toBeNull()
  })

  it('symétrique en mode espece : seul l’onglet Espèces est rendu', () => {
    render(<AdminMondeTabs appMode="espece" activeMonde="territoires" />)
    expect(screen.getByRole('link', { name: 'Espèces' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByText('Territoires')).toBeNull()
  })
})
