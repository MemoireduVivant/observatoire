// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Pied de page de la mise en page racine : rendu sur toute instance, même sans texte du tenant,
 * pour porter le lien « Code source ». Le texte du tenant, quand il existe, vient d'abord.
 */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import Footer from '@/components/Footer'

const LIEN = 'https://github.com/memoireduvivant/observatoire/tree/v0.2.0'

describe('Footer', () => {
  it('sans texte du tenant, le pied est rendu avec le lien seul', () => {
    const { container } = render(<Footer text="" lienCodeSource={LIEN} />)
    const pieds = container.querySelectorAll('footer')
    expect(pieds).toHaveLength(1)
    expect(pieds[0].textContent).toBe('Code source')
  })

  it('le lien ouvre l’adresse reçue dans un nouvel onglet, sans transmettre l’origine', () => {
    render(<Footer text="" lienCodeSource={LIEN} />)
    const lien = screen.getByRole('link', { name: 'Code source (nouvel onglet)' })
    expect(lien.getAttribute('href')).toBe(LIEN)
    expect(lien.getAttribute('target')).toBe('_blank')
    expect(lien.getAttribute('rel')).toBe('noopener noreferrer')
    expect(lien.className).toMatch(/\bunderline\b/)
  })

  it('avec un texte du tenant, le texte reste tel quel et le lien vient après, sur sa ligne', () => {
    const { container } = render(<Footer text="© 2026 Observatoire Exemple" lienCodeSource={LIEN} />)
    const pied = container.querySelector('footer')!
    expect(pied.textContent).toBe('© 2026 Observatoire Exemple' + 'Code source')
    const ligneDuLien = screen.getByRole('link').parentElement!
    expect(ligneDuLien.tagName).toBe('P')
    expect(ligneDuLien.textContent).toBe('Code source')
    expect(pied.firstChild?.textContent).toBe('© 2026 Observatoire Exemple')
  })

  it('un texte fait d’espaces n’ajoute pas de ligne vide', () => {
    const { container } = render(<Footer text="   " lienCodeSource={LIEN} />)
    expect(container.querySelector('footer')!.textContent).toBe('Code source')
  })

  it.each([[undefined], [null]])('un texte absent de la base (%j) rend le lien seul, sans lever', (text) => {
    const { container } = render(<Footer text={text} lienCodeSource={LIEN} />)
    expect(container.querySelector('footer')!.textContent).toBe('Code source')
  })
})
