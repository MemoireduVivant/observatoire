// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-09 (AC2, AC10) : `AdminPage`, l'en-tête et la largeur communs à toutes les
 * pages de l'admin.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AdminPage } from '../AdminPage'

/** Nom lucide d'une icône rendue (`lucide-layers`), lu sur la classe de son `<svg>`. */
function nomIcone(svg: Element | null): string | undefined {
  return svg ? [...svg.classList].find((c) => c.startsWith('lucide-')) : undefined
}

describe('AdminPage', () => {
  it('rend un seul h1, avec le titre', () => {
    render(
      <AdminPage titre="Territoires" description="Ce que vos visiteurs voient : le sélecteur." href="/admin/territoires">
        <p>contenu</p>
      </AdminPage>,
    )
    const titres = screen.getAllByRole('heading', { level: 1 })
    expect(titres).toHaveLength(1)
    expect(titres[0]).toHaveTextContent('Territoires')
  })

  it("lit l'icône du h1 dans le registre de navigation, celle du menu", () => {
    const { container } = render(
      <AdminPage titre="Territoires" description="Phrase." href="/admin/territoires">
        <p>contenu</p>
      </AdminPage>,
    )
    const h1 = container.querySelector('h1')
    expect(nomIcone(h1?.querySelector('svg') ?? null)).toBe('lucide-layers')
  })

  it('affiche la phrase de description sous le titre, puis le contenu', () => {
    render(
      <AdminPage titre="Couleurs" description="Ce que vos visiteurs voient : les couleurs." href="/admin/couleurs">
        <p>le contenu de la page</p>
      </AdminPage>,
    )
    expect(screen.getByText('Ce que vos visiteurs voient : les couleurs.')).toBeInTheDocument()
    expect(screen.getByText('le contenu de la page')).toBeInTheDocument()
  })

  it('pose une seule largeur, max-w-5xl, sans aucune grille', () => {
    const { container } = render(
      <AdminPage titre="Carte" description="Phrase." href="/admin/carte">
        <p>contenu</p>
      </AdminPage>,
    )
    const racine = container.firstElementChild as HTMLElement
    expect(racine.className).toContain('max-w-5xl')
    expect(container.innerHTML).not.toMatch(/\bgrid\b|grid-cols/)
  })

  it("n'accepte ni largeur ni grille : une prop parasite n'atteint pas le rendu", () => {
    // Les props sont typées sans `className` ; on force ici le passage pour prouver que le
    // composant ne la relaie pas (une page ne peut pas se rendre une grille par ce biais).
    const parasite = { className: 'max-w-3xl grid xl:grid-cols-2' } as unknown as Record<string, never>
    const { container } = render(
      <AdminPage titre="Carte" description="Phrase." href="/admin/carte" {...parasite}>
        <p>contenu</p>
      </AdminPage>,
    )
    expect(container.innerHTML).not.toContain('max-w-3xl')
    expect(container.innerHTML).not.toContain('grid-cols')
  })
})
