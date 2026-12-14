// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-cliquables-2 (AC3) : le bouton « Fermer les informations » du panneau des tables
 * ferme par son propre `onClick`. Avant, il n'avait aucun handler et fermait par remontée vers le
 * clic plein cadre du panneau : retirer ce clic de confort l'aurait rendu muet, au clavier compris.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { PanneauInfosTable } from '../CartesTablesTerritoire'

function rendre() {
  const cibles: (EventTarget | null)[] = []
  const onFermer = vi.fn((e?: { currentTarget: EventTarget | null }) => { cibles.push(e?.currentTarget ?? null) })
  render(
    <PanneauInfosTable titre="Liste des espèces" TitreTable="h4" onFermer={onFermer} methode={<p>Méthode X</p>} interet="Intérêt Y" />,
  )
  return { onFermer, cibles }
}

describe('PanneauInfosTable : la croix ferme seule', () => {
  it('le premier appel de `onFermer` vient de la croix elle-même, pas d’une remontée', () => {
    const { onFermer, cibles } = rendre()
    const croix = screen.getByRole('button', { name: 'Fermer les informations' })
    fireEvent.click(croix)
    expect(onFermer).toHaveBeenCalled()
    expect(cibles[0]).toBe(croix)
  })

  it('le clic plein cadre reste un geste de confort à la souris', () => {
    const { onFermer } = rendre()
    fireEvent.click(screen.getByText('Intérêt Y'))
    expect(onFermer).toHaveBeenCalledTimes(1)
  })
})
