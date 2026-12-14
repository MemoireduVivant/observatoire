// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-8` (D8-2, D8-4, AC5) : la grille compacte des chiffres clés du bandeau
 * latéral. jsdom ne lit ni les classes ni les requêtes de conteneur : la visibilité et la géométrie
 * sont prouvées en Playwright (`e2e/preview/tete-du-bandeau-bandeau-8.spec.ts`). Ici, le DOM, le nom
 * accessible et les gestes (patron `diffusionTerritoire.s7.test.tsx`).
 */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ChiffresCompacts, phraseChiffre, type EntreeChiffreCompact } from '../ChiffresCompacts'
import { chiffreCourt, dateCourte } from '@/utils/formatters'

const FINE = String.fromCharCode(0x202f)

const ENTREES: EntreeChiffreCompact[] = [
  { valeur: chiffreCourt(121), libelleCourt: 'Espèces', libelleComplet: 'Espèces' },
  { valeur: chiffreCourt(28), libelleCourt: 'Menacées', libelleComplet: 'Menacées', precision: '23% des espèces' },
  { valeur: chiffreCourt(12_380), libelleCourt: 'Obs.', libelleComplet: 'Observations', precision: '58 protégées' },
  { valeur: dateCourte(2026, 8), libelleCourt: 'Dernière obs.', libelleComplet: 'Dernière observation' },
]

const rendre = () => render(<ChiffresCompacts entrees={ENTREES} />)
const cellules = () => screen.getAllByRole('button')

describe('phraseChiffre (D8-4)', () => {
  it('compose « libellé complet : valeur exacte (précision) », sans précision vide', () => {
    expect(phraseChiffre(ENTREES[1])).toBe('Menacées : 28 (23% des espèces)')
    expect(phraseChiffre(ENTREES[2])).toBe(`Observations : 12${FINE}380 (58 protégées)`)
    expect(phraseChiffre(ENTREES[3])).toBe('Dernière observation : août 2026')
    expect(phraseChiffre({ ...ENTREES[0], precision: null })).toBe('Espèces : 121')
  })
})

describe('ChiffresCompacts : la grille (AC2)', () => {
  it('rend quatre cellules dans l’ordre, valeur courte puis libellé court, sans icône', () => {
    const { container } = rendre()
    const grille = container.querySelector('[data-kpi-compact]') as HTMLElement
    expect(grille).toBeTruthy()
    expect(grille.className).toContain('hidden')
    expect(grille.className).toContain('@max-md/bandeau:grid')
    expect(grille.className).toContain('grid-cols-2')
    expect(cellules()).toHaveLength(4)
    const textesVisibles = cellules().map((b) =>
      [...b.querySelectorAll('[aria-hidden="true"]')].map((n) => n.textContent).join(' '),
    )
    expect(textesVisibles).toEqual(['121 Espèces', '28 Menacées', `12,3${FINE}k Obs.`, '08/26 Dernière obs.'])
    expect(container.querySelector('svg')).toBeNull()
  })

  it('ne porte ni `cursor-default` ni `data-kpi-valeur` (marques des E2E existants)', () => {
    const { container } = rendre()
    expect(container.querySelector('.cursor-default')).toBeNull()
    expect(container.querySelector('[data-kpi-valeur]')).toBeNull()
  })
})

describe('ChiffresCompacts : nom accessible et infobulle (AC5)', () => {
  it('chaque cellule est un bouton nommé par la phrase ; la forme courte est `aria-hidden`', () => {
    rendre()
    expect(screen.getByRole('button', { name: 'Menacées : 28 (23% des espèces)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dernière observation : août 2026' })).toBeTruthy()
    for (const b of cellules()) {
      expect(b.getAttribute('type')).toBe('button')
      expect(b.className).toContain('cursor-help')
      expect(b.querySelectorAll('[aria-hidden="true"]')).toHaveLength(2)
      expect(b.getAttribute('aria-describedby')).toBeNull()
      expect(b.getAttribute('aria-expanded')).toBe('false')
    }
  })

  it('souris : le survol ouvre, la sortie ferme ; le clic souris n’épingle pas', () => {
    rendre()
    const bouton = cellules()[1]
    const cellule = bouton.parentElement as HTMLElement
    fireEvent.pointerEnter(cellule, { pointerType: 'mouse' })
    expect(screen.getByRole('tooltip').textContent).toBe('Menacées : 28 (23% des espèces)')
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
    fireEvent.pointerDown(bouton, { pointerType: 'mouse' })
    fireEvent.click(bouton)
    expect(screen.getByRole('tooltip')).toBeTruthy()
    fireEvent.pointerLeave(cellule, { pointerType: 'mouse' })
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
  })

  it('doigt : le survol simulé n’ouvre rien, le toucher ouvre, un second toucher ferme', () => {
    rendre()
    const bouton = cellules()[0]
    const cellule = bouton.parentElement as HTMLElement
    fireEvent.pointerEnter(cellule, { pointerType: 'touch' })
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.pointerDown(bouton, { pointerType: 'touch' })
    fireEvent.click(bouton)
    expect(screen.getByRole('tooltip').textContent).toBe('Espèces : 121')
    fireEvent.pointerLeave(cellule, { pointerType: 'touch' })
    expect(screen.getByRole('tooltip')).toBeTruthy()
    fireEvent.pointerDown(bouton, { pointerType: 'touch' })
    fireEvent.click(bouton)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('clavier : Entrée et Espace basculent (clic sans pointeur), Échap ferme, la perte de focus ferme', () => {
    rendre()
    const bouton = cellules()[3]
    // Entrée ou Espace sur un `<button>` natif déclenchent `click` sans `pointerdown`.
    fireEvent.click(bouton)
    expect(screen.getByRole('tooltip').textContent).toBe('Dernière observation : août 2026')
    fireEvent.click(bouton)
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.click(bouton)
    fireEvent.keyDown(bouton, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.click(bouton)
    fireEvent.blur(bouton)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('Échap ferme une bulle ouverte au survol, même sans le focus (WCAG 1.4.13)', () => {
    rendre()
    fireEvent.pointerEnter(cellules()[2].parentElement as HTMLElement, { pointerType: 'mouse' })
    expect(screen.getByRole('tooltip')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('une seule bulle à la fois : le survol d’une autre cellule remplace la bulle épinglée', () => {
    rendre()
    fireEvent.click(cellules()[0])
    fireEvent.pointerEnter(cellules()[1].parentElement as HTMLElement, { pointerType: 'mouse' })
    expect(screen.getAllByRole('tooltip')).toHaveLength(1)
    expect(screen.getByRole('tooltip').textContent).toBe('Menacées : 28 (23% des espèces)')
    expect(cellules()[0].getAttribute('aria-expanded')).toBe('false')
  })

  it('la bulle est peinte avec la couleur d’accentuation, la même phrase, et rien ne la vise par `aria-describedby`', () => {
    const { container } = rendre()
    fireEvent.pointerEnter(cellules()[1].parentElement as HTMLElement, { pointerType: 'mouse' })
    const bulle = within(screen.getByRole('tooltip')).getByText('Menacées : 28 (23% des espèces)')
    expect(bulle.className).toContain('bg-(--color-accent)')
    expect(bulle.className).toContain('text-(--color-on-accent)')
    expect(bulle.className).not.toMatch(/bg-gray-|bg-black|#[0-9a-f]{3,6}/i)
    expect(container.querySelector('[aria-describedby]')).toBeNull()
  })

  it('la bulle s’ancre à la grille (pleine largeur), jamais à la cellule', () => {
    const { container } = rendre()
    fireEvent.pointerEnter(cellules()[3].parentElement as HTMLElement, { pointerType: 'mouse' })
    const grille = container.querySelector('[data-kpi-compact]') as HTMLElement
    const tooltip = screen.getByRole('tooltip')
    expect(grille.className).toContain('relative')
    expect(tooltip.className).toMatch(/\babsolute\b/)
    expect(tooltip.className).toMatch(/\binset-x-0\b/)
    // La cellule, elle, n'est pas positionnée : la bulle se pose sur la grille.
    expect((cellules()[3].parentElement as HTMLElement).className).not.toMatch(/\b(relative|absolute)\b/)
  })
})
