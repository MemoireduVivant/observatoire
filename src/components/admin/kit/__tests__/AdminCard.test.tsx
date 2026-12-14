// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-09 (AC3) : `AdminCard`, la carte commune de l'admin.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Layers } from 'lucide-react'
import { AdminCard } from '../AdminCard'
import { stripComments } from '@/test/stripComments'

describe('AdminCard', () => {
  it('reprend les classes du patron majoritaire `modern-card p-6`', () => {
    const { container } = render(
      <AdminCard titre="Types de territoire" icone={Layers}>
        <p>contenu</p>
      </AdminCard>,
    )
    const carte = container.firstElementChild as HTMLElement
    expect(carte.className).toContain('modern-card')
    expect(carte.className).toContain('p-6')
    expect(carte.className).toContain('space-y-4')
  })

  it('rend un h2 avec le titre et son icône', () => {
    const { container } = render(
      <AdminCard titre="Types de territoire" icone={Layers}>
        <p>contenu</p>
      </AdminCard>,
    )
    const h2 = screen.getByRole('heading', { level: 2 })
    expect(h2).toHaveTextContent('Types de territoire')
    expect(h2.querySelector('svg.lucide-layers')).not.toBeNull()
    expect(container.querySelectorAll('h2')).toHaveLength(1)
  })

  it("place « Modifié le » dans l'en-tête, juste sous le titre", () => {
    render(
      <AdminCard titre="Types de territoire" icone={Layers} modifieLe="02/10/2026 à 14:35" description="Aide.">
        <p>contenu</p>
      </AdminCard>,
    )
    const h2 = screen.getByRole('heading', { level: 2 })
    const date = screen.getByText('Modifié le 02/10/2026 à 14:35')
    // Même en-tête que le titre, et immédiatement après lui : toujours au même endroit.
    expect(date.parentElement).toBe(h2.parentElement)
    expect(h2.nextElementSibling).toBe(date)
  })

  it('ne rend pas de date quand `modifieLe` est null ou absent', () => {
    const { rerender } = render(
      <AdminCard titre="Types de territoire" icone={Layers} modifieLe={null}>
        <p>contenu</p>
      </AdminCard>,
    )
    expect(screen.queryByText(/Modifié le/)).toBeNull()
    rerender(
      <AdminCard titre="Types de territoire" icone={Layers}>
        <p>contenu</p>
      </AdminCard>,
    )
    expect(screen.queryByText(/Modifié le/)).toBeNull()
  })

  it("rend la description dans l'en-tête et le contenu après lui", () => {
    render(
      <AdminCard titre="Types de territoire" icone={Layers} description="Activer ou désactiver les types.">
        <p>le contenu</p>
      </AdminCard>,
    )
    const h2 = screen.getByRole('heading', { level: 2 })
    const description = screen.getByText('Activer ou désactiver les types.')
    expect(h2.parentElement?.contains(description)).toBe(true)
    expect(h2.parentElement?.contains(screen.getByText('le contenu'))).toBe(false)
  })
})

describe('AdminCard repliable (story backlog-admin-14b, AC14)', () => {
  const carte = (props: { modifiee?: boolean } = {}) =>
    render(
      <AdminCard titre="Filtres" icone={Layers} description="Aide de la carte." repliable {...props}>
        <p>le contenu</p>
      </AdminCard>,
    )

  it('ouverte au départ : un bouton dans le titre, `aria-expanded` vrai, `aria-controls` vers le contenu', () => {
    carte()
    const bouton = screen.getByRole('button', { name: /Filtres/ })
    expect(screen.getByRole('heading', { level: 2 })).toContainElement(bouton)
    expect(bouton).toHaveAttribute('aria-expanded', 'true')
    const zone = document.getElementById(bouton.getAttribute('aria-controls') ?? '')
    expect(zone).not.toBeNull()
    expect(zone).toContainElement(screen.getByText('le contenu'))
    expect(zone).toBeVisible()
  })

  it('un clic replie et masque le contenu, un second le déplie', () => {
    carte()
    const bouton = screen.getByRole('button', { name: /Filtres/ })
    fireEvent.click(bouton)
    expect(bouton).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('le contenu')).not.toBeVisible()
    fireEvent.click(bouton)
    expect(bouton).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('le contenu')).toBeVisible()
  })

  it('repliée et modifiée : l’en-tête le signale ; dépliée, la marque s’efface', () => {
    carte({ modifiee: true })
    const bouton = screen.getByRole('button', { name: /Filtres/ })
    expect(screen.queryByText('Modifiée, non enregistrée')).toBeNull()
    fireEvent.click(bouton)
    const marque = screen.getByText('Modifiée, non enregistrée')
    expect(marque).toBeVisible()
    // La marque est dans l'en-tête, pas dans le contenu masqué, et nomme le bouton.
    expect(bouton).toHaveAccessibleName(/Modifiée, non enregistrée/)
  })

  it('repliée sans modification : aucune marque', () => {
    carte({ modifiee: false })
    fireEvent.click(screen.getByRole('button', { name: /Filtres/ }))
    expect(screen.queryByText('Modifiée, non enregistrée')).toBeNull()
  })

  it('sans `repliable` : aucun bouton, la carte d’origine', () => {
    render(
      <AdminCard titre="Filtres" icone={Layers}>
        <p>le contenu</p>
      </AdminCard>,
    )
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('AdminCard reste rendable par une page serveur (story backlog-admin-14b)', () => {
  it('⛔ pas de `use client` : Sécurité et l’accueil de l’admin lui passent une icône-fonction', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const source = readFileSync(join(__dirname, '..', 'AdminCard.tsx'), 'utf-8')
    expect(source).not.toMatch(/^\s*['"]use client['"]/m)
    // Témoin : la partie cliente vit bien à part.
    expect(stripComments(readFileSync(join(__dirname, '..', 'AdminCardRepliable.tsx'), 'utf-8')).trimStart()).toMatch(/^'use client'/)
  })
})
