// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests de rendu `<CapsuleSavoir>` — **v2** accordéon (story backlog-capsule-savoir-v2,
 * AC5/AC6). Couvre : accordéon bloc (1er ouvert, reste replié), toggle (`aria-expanded`),
 * en-têtes = vrais `button` (clavier Entrée/Espace natif), étiquette « Chez les
 * {vernaculaire} » pour un fait hérité (jamais le code scientifique « Aves »), liste
 * vide / null → rend `null`, overlay 1-fait sous `prefers-reduced-motion: reduce` (muet).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('@/hooks/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: vi.fn(() => false),
}))

import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { CapsuleSavoir } from '../CapsuleSavoir'
import type { FaitServi } from '@/lib/taxonFacts'

const mockReduced = vi.mocked(usePrefersReducedMotion)

beforeEach(() => {
  mockReduced.mockReset()
  mockReduced.mockReturnValue(false)
})

const propre: FaitServi = {
  titre: 'Le semeur oublieux',
  texte: 'L’écureuil enterre des centaines de glands puis oublie où il les a cachés.',
  source: 'wikipedia_fr',
  source_url: 'https://fr.wikipedia.org/wiki/x',
  served_cd_ref: 9999,
  served_rang: 'espece',
  served_nom: 'Sciurus vulgaris',
  served_nom_vern: 'Écureuil roux',
  herite: false,
}

const herite: FaitServi = {
  titre: 'Des dinosaures de poche',
  texte: 'L’oiseau qui pépie à la fenêtre est un dinosaure vivant.',
  source: 'wikipedia_fr',
  source_url: 'https://fr.wikipedia.org/wiki/y',
  served_cd_ref: 185961,
  served_rang: 'classe',
  served_nom: 'Aves',
  served_nom_vern: 'Oiseaux',
  herite: true,
}

describe('<CapsuleSavoir mode="bloc"> accordéon', () => {
  it('section « Le saviez-vous » rendue + 1er item OUVERT, le reste REPLIÉ', () => {
    render(<CapsuleSavoir mode="bloc" faits={[propre, herite]} />)
    expect(screen.getByRole('region', { name: 'Le saviez-vous' })).toBeInTheDocument()

    // Les deux en-têtes (boutons) sont présents…
    const btn0 = screen.getByRole('button', { name: /semeur oublieux/i })
    const btn1 = screen.getByRole('button', { name: /dinosaures de poche/i })
    expect(btn0).toHaveAttribute('aria-expanded', 'true')
    expect(btn1).toHaveAttribute('aria-expanded', 'false')

    // … mais seul le panneau du 1er fait est ouvert (les panneaux repliés ont `hidden`
    // → exclus de l'arbre a11y, donc introuvables par getByRole).
    expect(screen.getByRole('region', { name: /semeur oublieux/i })).toBeVisible()
    expect(screen.queryByRole('region', { name: /dinosaures de poche/i })).toBeNull()
  })

  it('toggle : cliquer un en-tête replié l’ouvre (aria-expanded + panneau visible)', () => {
    render(<CapsuleSavoir mode="bloc" faits={[propre, herite]} />)
    const btn1 = screen.getByRole('button', { name: /dinosaures de poche/i })
    fireEvent.click(btn1)
    expect(btn1).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('region', { name: /dinosaures de poche/i })).toBeVisible()

    // Re-cliquer referme.
    fireEvent.click(btn1)
    expect(btn1).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('region', { name: /dinosaures de poche/i })).toBeNull()
  })

  it('en-têtes = vrais <button> (clavier Entrée/Espace natif)', () => {
    render(<CapsuleSavoir mode="bloc" faits={[propre]} />)
    expect(screen.getByRole('button', { name: /semeur oublieux/i }).tagName).toBe('BUTTON')
  })

  it('fait hérité → étiquette « Chez les {vernaculaire} », JAMAIS le code scientifique', () => {
    render(<CapsuleSavoir mode="bloc" faits={[herite]} />)
    expect(screen.getByText(/chez les oiseaux/i)).toBeInTheDocument()
    expect(screen.queryByText(/aves/i)).toBeNull()
  })

  it('backlog-noms-fr : famille absente du fichier (served_nom_vern null) → « Chez les Succineidae », une fois', () => {
    const famille: FaitServi = { ...herite, served_rang: 'famille', served_nom: 'Succineidae', served_nom_vern: null }
    const { container } = render(<CapsuleSavoir mode="bloc" faits={[famille]} />)
    expect(screen.getByText('Chez les Succineidae')).toBeInTheDocument()
    expect((container.textContent?.match(/Succineidae/g) ?? []).length).toBe(1)
  })

  it('fait propre → aucune étiquette de groupe', () => {
    render(<CapsuleSavoir mode="bloc" faits={[propre]} />)
    expect(screen.queryByText(/chez les/i)).toBeNull()
  })

  it('titre d’item en couleur d’ACCENT (story v3-s1, §7 — décision utilisateur)', () => {
    // `toHaveStyle` lit le style CALCULÉ. Depuis jsdom 31, il résout les variables CSS comme un
    // navigateur : une variable non définie retombe sur la couleur héritée (noir), là où jsdom 27
    // rendait le texte `var(...)` tel quel (mesuré le 2026-11-26). On définit donc le jeton sur la
    // racine avec une valeur témoin : le titre ne la prend que si lui, ou un de ses ancêtres dans
    // le composant, est peint par ce jeton (jsdom 27 propageait déjà la couleur d'un parent : même
    // portée qu'avant, vérifié le 2026-11-26).
    const racine = document.documentElement
    const avant = racine.style.getPropertyValue('--color-accent-ink-site')
    racine.style.setProperty('--color-accent-ink-site', 'rgb(1, 2, 3)')
    try {
      render(<CapsuleSavoir mode="bloc" faits={[propre]} />)
      const titre = screen.getByText('Le semeur oublieux')
      expect(titre).toHaveAttribute('data-capsule-titre')
      expect(titre).toHaveStyle({ color: 'rgb(1, 2, 3)' })
    } finally {
      if (avant) racine.style.setProperty('--color-accent-ink-site', avant)
      else racine.style.removeProperty('--color-accent-ink-site')
    }
  })

  it('panneau ouvert → attribution CC-BY-SA discrète (lien Wikipédia)', () => {
    render(<CapsuleSavoir mode="bloc" faits={[propre]} />)
    expect(screen.getByRole('link', { name: /wikip[eé]dia/i })).toHaveAttribute(
      'href',
      'https://fr.wikipedia.org/wiki/x',
    )
  })

  it('panneau ouvert sous reduce → aucune classe d’animation (muet)', () => {
    mockReduced.mockReturnValue(true)
    render(<CapsuleSavoir mode="bloc" faits={[propre]} />)
    const panel = screen.getByRole('region', { name: /semeur oublieux/i })
    expect(panel.className).not.toContain('fade-in-up')
  })
})

describe('<CapsuleSavoir> liste vide / null', () => {
  it('faits null → rend null (aucune coquille vide)', () => {
    const { container } = render(<CapsuleSavoir mode="bloc" faits={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('faits [] → rend null', () => {
    const { container } = render(<CapsuleSavoir mode="bloc" faits={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('<CapsuleSavoir mode="overlay"> (1 fait, le 1er)', () => {
  it('sous reduce → muet (aucune transition), contenu présent', () => {
    mockReduced.mockReturnValue(true)
    render(<CapsuleSavoir mode="overlay" faits={[propre, herite]} />)
    const aside = screen.getByRole('complementary', { name: 'Le saviez-vous' })
    expect(aside).toHaveAttribute('data-reduced-motion', 'true')
    expect(aside.className).not.toContain('transition-opacity')
    expect(aside.className).toContain('opacity-100')
    // Overlay = uniquement le 1er fait.
    expect(screen.getByText('Le semeur oublieux')).toBeInTheDocument()
    expect(screen.queryByText('Des dinosaures de poche')).toBeNull()
  })

  it('sans reduce → transition d’apparition (fondu)', () => {
    mockReduced.mockReturnValue(false)
    render(<CapsuleSavoir mode="overlay" faits={[propre]} />)
    const aside = screen.getByRole('complementary', { name: 'Le saviez-vous' })
    expect(aside.className).toContain('transition-opacity')
  })
})
