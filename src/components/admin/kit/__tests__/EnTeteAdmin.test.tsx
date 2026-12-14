// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-14a (AC1, AC2) : `EnTeteAdmin`, le fil d'Ariane « Groupe › Page » au-dessus du
 * h1, et l'icône du h1 lue au registre de navigation.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EnTeteAdmin } from '../EnTeteAdmin'
import { AdminPage } from '../AdminPage'

const fil = () => screen.queryByRole('navigation', { name: /fil d.ariane/i })

describe('EnTeteAdmin — fil d’Ariane', () => {
  it('« Territoires › Graphiques » au-dessus du h1, la page courante marquée', () => {
    render(<EnTeteAdmin titre="Graphiques" href="/admin/territoires/graphiques" />)
    const etapes = fil()!.querySelectorAll('li')
    expect([...etapes].map((li) => li.textContent?.replace('›', '').trim())).toEqual(['Territoires', 'Graphiques'])
    expect(etapes[1]).toHaveAttribute('aria-current', 'page')
    // Le séparateur est décoratif : le lecteur d'écran lit la liste, pas le chevron.
    expect(fil()!.querySelector('[aria-hidden="true"]')?.textContent).toBe('›')
    // Le fil précède le h1 dans le document.
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(fil()!.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('les deux « Graphiques » se distinguent par leur fil', () => {
    const { unmount } = render(<EnTeteAdmin titre="Graphiques" href="/admin/especes/graphiques" />)
    expect(fil()!.textContent).toContain('Espèces')
    unmount()
    render(<EnTeteAdmin titre="Graphiques" href="/admin/territoires/graphiques" />)
    expect(fil()!.textContent).toContain('Territoires')
  })

  it('l’Accueil (hors groupe) n’a pas de fil', () => {
    render(<EnTeteAdmin titre="Accueil" href="/admin" />)
    expect(fil()).toBeNull()
  })

  it('Sécurité (groupe d’une page du même nom) ne répète pas « Sécurité › Sécurité »', () => {
    render(<EnTeteAdmin titre="Sécurité" href="/admin/securite" />)
    expect(fil()).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sécurité')
  })

  it('`AdminPage` rend le même fil (les pages migrées au kit l’ont d’office)', () => {
    render(
      <AdminPage titre="Page Espèces" href="/admin/especes" description="Phrase.">
        <p>contenu</p>
      </AdminPage>,
    )
    expect(fil()!.textContent).toBe('Espèces›Page Espèces')
  })
})
