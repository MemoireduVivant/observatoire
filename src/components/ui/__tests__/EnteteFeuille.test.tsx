// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'en-tête de feuille plein écran (story backlog-smartphone-2, T1 / AC1, D1, D3).
 *
 * Ce que jsdom ne voit pas (taille rendue, centre vertical, réserve `env()`) est prouvé par
 * l'E2E `e2e/mobile/entete-feuille-backlog-smartphone-2.spec.ts`. Ici : la structure, les noms
 * accessibles, l'ordre du DOM et les classes qui portent la cible de 44 px et la réserve haute.
 */
import React, { createRef } from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { List } from 'lucide-react'
import EnteteFeuille, { BoutonFermerFeuille } from '../EnteteFeuille'

afterEach(cleanup)

describe('EnteteFeuille · variante fermer (défaut)', () => {
  it('rend le titre en h2 à gauche et le X nommé par etiquetteFermer à droite', () => {
    const onFermer = vi.fn()
    const { container } = render(
      <EnteteFeuille titre="Sommaire" icone={List} etiquetteFermer="Fermer le sommaire" onFermer={onFermer} />,
    )
    const titre = screen.getByRole('heading', { level: 2, name: 'Sommaire' })
    const x = screen.getByRole('button', { name: 'Fermer le sommaire' })
    // Ordre du DOM : titre avant X (le X est à droite, et c'est l'ordre de lecture).
    expect(titre.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Cible de 44 × 44, fond `bg-black/5`, rond.
    expect(x.className).toMatch(/\bh-11\b/)
    expect(x.className).toMatch(/\bw-11\b/)
    expect(x.className).toMatch(/\brounded-full\b/)
    expect(x.className).toMatch(/\bbg-black\/5\b/)
    // Glyphe à la couleur d'encre du thème, décoratif.
    const glyphe = x.querySelector('svg')!
    expect(glyphe.getAttribute('stroke')).toBe('var(--color-accent-ink-site)')
    expect(glyphe.getAttribute('aria-hidden')).toBe('true')
    // Filet bas et réserve haute de zone sûre (D3).
    const rangee = container.firstElementChild as HTMLElement
    expect(rangee.className).toMatch(/\bborder-b\b/)
    expect(rangee.className).toContain('pt-[calc(0.75rem_+_env(safe-area-inset-top))]')
    fireEvent.click(x)
    expect(onFermer).toHaveBeenCalledTimes(1)
  })

  it('jamais un bouton nommé « Fermer » nu, jamais un « Retour »', () => {
    render(<EnteteFeuille titre="Filtres" etiquetteFermer="Fermer les filtres" onFermer={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Fermer' })).toBeNull()
    expect(screen.queryByRole('button', { name: /retour/i })).toBeNull()
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('pose testIdFermer sur le X', () => {
    render(
      <EnteteFeuille titre="Filtres" etiquetteFermer="Fermer les filtres" onFermer={() => {}} testIdFermer="filter-sheet-close" />,
    )
    expect(screen.getByTestId('filter-sheet-close')).toBe(screen.getByRole('button', { name: 'Fermer les filtres' }))
  })

  it('niveauTitre change le niveau du titre', () => {
    render(<EnteteFeuille titre="Espèces" niveauTitre={3} etiquetteFermer="Fermer" onFermer={() => {}} />)
    expect(screen.getByRole('heading', { level: 3, name: 'Espèces' })).toBeTruthy()
  })

  it('sousTitre rendu sous le titre, tronqué', () => {
    render(
      <EnteteFeuille titre="Partager" sousTitre="Marais de la Somme" etiquetteFermer="Fermer Partager" onFermer={() => {}} />,
    )
    const sous = screen.getByText('Marais de la Somme')
    expect(sous.className).toMatch(/\btruncate\b/)
    const titre = screen.getByRole('heading', { name: 'Partager' })
    expect(titre.compareDocumentPosition(sous) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('idTitre et idSousTitre nomment une feuille par son en-tête (backlog-smartphone-3, D3)', () => {
    render(
      <div role="dialog" aria-labelledby="t s">
        <EnteteFeuille titre="Partager" sousTitre="Amiens" idTitre="t" idSousTitre="s" etiquetteFermer="Fermer le partage" onFermer={() => {}} />
      </div>,
    )
    expect(screen.getByRole('dialog', { name: 'Partager Amiens' })).toBeTruthy()
    // Sans ids, aucun attribut `id` vide n'est posé.
    const { container } = render(<EnteteFeuille titre="X" sousTitre="Y" etiquetteFermer="Fermer" onFermer={() => {}} />)
    expect(container.querySelectorAll('[id]')).toHaveLength(0)
  })

  it('le titre est tronqué dans un parent min-w-0 (jamais deux lignes, jamais sous le X)', () => {
    render(<EnteteFeuille titre="Un titre très long" etiquetteFermer="Fermer" onFermer={() => {}} />)
    const texte = screen.getByText('Un titre très long')
    expect(texte.className).toMatch(/\btruncate\b/)
    expect(screen.getByRole('heading').className).toMatch(/\bmin-w-0\b/)
  })

  it('sans refTitre, le titre n’est pas focalisable', () => {
    render(<EnteteFeuille titre="Sommaire" etiquetteFermer="Fermer le sommaire" onFermer={() => {}} />)
    expect(screen.getByRole('heading').hasAttribute('tabindex')).toBe(false)
  })

  it('refTitre rend le titre focalisable par programme, hors tabulation', () => {
    const ref = createRef<HTMLHeadingElement>()
    render(<EnteteFeuille titre="Espèces" etiquetteFermer="Fermer" onFermer={() => {}} refTitre={ref} />)
    const titre = screen.getByRole('heading', { name: 'Espèces' })
    expect(ref.current).toBe(titre)
    expect(titre.getAttribute('tabindex')).toBe('-1')
    expect(titre.className).toContain('focus-visible:outline-2')
    ref.current!.focus()
    expect(document.activeElement).toBe(titre)
  })
})

describe('EnteteFeuille · surtitre et sous-titre en nœud (story backlog-bandeau-3, AC9)', () => {
  it('le surtitre est une ligne au-dessus du titre, hors du titre', () => {
    render(<EnteteFeuille surtitre="Commune" titre="Amiens" etiquetteFermer="Fermer le menu" onFermer={() => {}} />)
    const titre = screen.getByRole('heading', { level: 2, name: 'Amiens' })
    const surtitre = screen.getByText('Commune')
    expect(surtitre.tagName).toBe('P')
    expect(surtitre.className).toContain('data-label-unified')
    expect(surtitre.compareDocumentPosition(titre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(titre).not.toHaveTextContent('Commune')
  })

  it('le sous-titre accepte un nœud (chiffres courts doublés de leur forme exacte)', () => {
    render(
      <EnteteFeuille
        titre="Amiens"
        sousTitre={<><span aria-hidden="true">47 k</span><span className="sr-only">47 003</span></>}
        etiquetteFermer="Fermer le menu"
        onFermer={() => {}}
      />,
    )
    expect(screen.getByText('47 k').closest('p')).toHaveTextContent('47 k47 003')
  })

  it('sans surtitre ni sous-titre : le titre seul, comme avant', () => {
    const { container } = render(<EnteteFeuille titre="Sommaire" etiquetteFermer="Fermer le sommaire" onFermer={() => {}} />)
    expect(container.querySelectorAll('p')).toHaveLength(0)
  })
})

describe('EnteteFeuille · variante retour', () => {
  it('bouton « Retour » au texte visible, avant le titre, 44 px de haut, et aucun X', () => {
    const onRetour = vi.fn()
    render(<EnteteFeuille variante="retour" titre="Lien" onRetour={onRetour} />)
    const retour = screen.getByRole('button', { name: 'Retour' })
    // Texte visible, pas d'aria-label qui le contredirait.
    expect(retour.hasAttribute('aria-label')).toBe(false)
    expect(retour.textContent).toContain('Retour')
    expect(retour.className).toMatch(/\bmin-h-11\b/)
    const titre = screen.getByRole('heading', { level: 2, name: 'Lien' })
    expect(retour.compareDocumentPosition(titre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /fermer/i })).toBeNull()
    fireEvent.click(retour)
    expect(onRetour).toHaveBeenCalledTimes(1)
  })
})

describe('BoutonFermerFeuille', () => {
  it('le X du modèle, seul : 44 px, rond, nommé, testid posé', () => {
    const onClick = vi.fn()
    render(<BoutonFermerFeuille etiquette="Fermer le menu" onClick={onClick} testId="menu-close" />)
    const x = screen.getByRole('button', { name: 'Fermer le menu' })
    expect(x.getAttribute('data-testid')).toBe('menu-close')
    expect(x.className).toMatch(/\bh-11\b/)
    expect(x.className).toMatch(/\bw-11\b/)
    expect(x.querySelector('svg')!.getAttribute('stroke')).toBe('var(--color-accent-ink-site)')
    fireEvent.click(x)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

// Story `backlog-visites-5-v1-pnr` : une visite guidée qui trouve sa cible derrière une feuille
// ouverte désigne le contrôle qui la ferme. Il le reconnaît à ce marqueur, posé ici une fois pour
// toutes les feuilles plein écran (`src/lib/visites/cible.ts`).
describe('EnteteFeuille · contrôle de fermeture marqué pour les visites guidées', () => {
  it('le X porte `data-tour-fermer`', () => {
    render(<BoutonFermerFeuille etiquette="Fermer le menu" onClick={() => {}} />)
    expect(screen.getByRole('button', { name: 'Fermer le menu' }).hasAttribute('data-tour-fermer')).toBe(true)
  })

  it('le « Retour » porte `data-tour-fermer`', () => {
    render(<EnteteFeuille variante="retour" titre="Groupes" onRetour={() => {}} />)
    expect(screen.getByRole('button', { name: 'Retour' }).hasAttribute('data-tour-fermer')).toBe(true)
  })
})
