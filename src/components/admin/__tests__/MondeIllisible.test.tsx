// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-14a` (AC10, AC11), revue de code : le focus de la confirmation en ligne
 * de « Retirer les réglages inconnus ». Le câblage au lot est prouvé par
 * `StatistiquesPanel.layout.test.tsx`.
 *
 * Le bouton qui ouvre la confirmation est démonté pendant qu'elle est ouverte : le focus ne peut
 * y revenir qu'après le rendu qui le remonte, sinon il tombe sur `<body>`.
 */
import { useState } from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MondeIllisible } from '../MondeIllisible'

function Bandeau() {
  const [retraitEnAttente, setRetrait] = useState(false)
  return (
    <MondeIllisible
      monde="territoire"
      inconnus={{ enClair: ['un bloc de type « carrousel » hors section'], nonNommes: 0, chemins: ['mondes.territoire.blocs[1]'] }}
      ligneIllisible={false}
      retraitEnAttente={retraitEnAttente}
      sansBlocsLisibles={false}
      onRetirer={() => setRetrait(true)}
    />
  )
}

const ouvrir = () => fireEvent.click(screen.getByRole('button', { name: 'Retirer les réglages inconnus' }))

describe('MondeIllisible : le focus de la confirmation', () => {
  it('« Garder » rend le focus au bouton qui a ouvert la confirmation', () => {
    render(<Bandeau />)
    ouvrir()
    expect(document.activeElement?.textContent).toBe('Garder')
    fireEvent.click(screen.getByRole('button', { name: 'Garder' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Retirer les réglages inconnus' }))
  })

  it('Échap rend le focus au bouton, comme « Garder »', () => {
    render(<Bandeau />)
    ouvrir()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Retirer les réglages inconnus' }))
  })

  it('« Retirer » : le bouton disparaît avec le geste, le focus va sur le bandeau qui l’annonce, jamais sur la page', () => {
    render(<Bandeau />)
    ouvrir()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retirer les réglages inconnus' }))
    expect(screen.queryByRole('button', { name: 'Retirer les réglages inconnus' })).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.textContent).toContain('Les réglages inconnus seront retirés au prochain enregistrement.')
  })
})
