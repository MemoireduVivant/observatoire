// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — `CardEspece` (Story 10-6 + restructure a11y prep-postepic10-1).
 *
 * Couvre : header pattern (vern→titre / vern absent→scientifique+group2),
 * KPI « communes » (C5, jamais « territoires »), clic corps → promotion (onSelect),
 * activation clavier (overlay <button> natif), icône fiche → /espece/[cd_ref]
 * (sibling de l'overlay → ne promeut pas), état sélectionné `bg-gradient-primary`,
 * badge LR (prep-postepic10-1), et structure a11y `nested-interactive` levée
 * (le lien fiche n'est PAS un descendant du bouton de sélection).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CardEspece, resolveEspeceHeader } from '../CardEspece'
import { formatNumberFull } from '@/utils/formatters'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

const faucon: EspeceCatalogue = {
  cd_ref: 2938,
  nom_valide: 'Falco peregrinus',
  nom_vern: 'Faucon pèlerin',
  group1_inpn: 'Oiseaux',
  group2_inpn: 'Oiseaux',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Falconiformes',
  famille: 'Falconidae',
  cd_ref_regne: 1,
  cd_ref_phylum: 2,
  cd_ref_classe: 3,
  cd_ref_ordre: 4,
  cd_ref_famille: 5,
  nb_obs: 4210,
  nb_communes: 38,
}

/** Espèce sans nom vernaculaire (insecte) → bascule du header pattern. */
const sansVern: EspeceCatalogue = {
  ...faucon,
  cd_ref: 60585,
  nom_valide: 'Aglais io',
  nom_vern: null,
  group2_inpn: 'Papillons',
  nb_obs: 12000,
  nb_communes: 5,
}

describe('resolveEspeceHeader (header pattern)', () => {
  it('vern présent → titre = vern, surtitre = scientifique', () => {
    expect(resolveEspeceHeader(faucon)).toEqual({
      titre: 'Faucon pèlerin',
      surtitre: 'Falco peregrinus',
      // D-N10 (série `backlog-noms-fr`) : le latin en surtitre, en italique.
      titreItalique: false,
      surtitreItalique: true,
    })
  })

  it('vern absent → titre = scientifique, surtitre = group2_inpn', () => {
    expect(resolveEspeceHeader(sansVern)).toEqual({
      titre: 'Aglais io',
      surtitre: 'Papillons',
      // Le latin en titre, en italique ; le groupe INPN en romain.
      titreItalique: true,
      surtitreItalique: false,
    })
  })
})

describe('CardEspece — rendu (AC1)', () => {
  it('vern présent : affiche vern en titre et scientifique en surtitre', () => {
    render(<CardEspece espece={faucon} onSelect={vi.fn()} />)
    expect(screen.getByText('Faucon pèlerin')).toBeInTheDocument()
    expect(screen.getByText('Falco peregrinus')).toBeInTheDocument()
  })

  it('vern absent : affiche scientifique en titre et group2_inpn en surtitre', () => {
    render(<CardEspece espece={sansVern} onSelect={vi.fn()} />)
    expect(screen.getByText('Aglais io')).toBeInTheDocument()
    expect(screen.getByText('Papillons')).toBeInTheDocument()
  })

  it('KPI : libellé abrégé « com. » (jamais « communes » / « territoires » / « terr. »)', () => {
    const { container } = render(<CardEspece espece={faucon} onSelect={vi.fn()} />)
    const text = container.textContent ?? ''
    expect(text).toContain('com.')
    expect(text).not.toContain('communes')
    expect(text).not.toMatch(/territoires|terr\./i)
  })

  it('KPI : valeurs obs + communes formatées (formatNumberFull)', () => {
    const { container } = render(<CardEspece espece={faucon} onSelect={vi.fn()} />)
    const text = container.textContent ?? ''
    expect(text).toContain(formatNumberFull(4210))
    expect(text).toContain(formatNumberFull(38))
  })

  it('lr_categorie absent/null → aucun badge LR (fallback gracieux)', () => {
    const { container } = render(<CardEspece espece={faucon} onSelect={vi.fn()} />)
    const text = container.textContent ?? ''
    // faucon n'a pas de lr_categorie → pas de pastille → aucun code UICN parasite.
    expect(text).not.toMatch(/\b(CR|EN|VU|NT|LC)\b/)
  })
})

describe('CardEspece — badge LR (prep-postepic10-1, AC3)', () => {
  it('lr_categorie menacée (VU) → pastille rendue avec le code', () => {
    const vulnerable: EspeceCatalogue = { ...faucon, lr_categorie: 'VU' }
    render(<CardEspece espece={vulnerable} onSelect={vi.fn()} />)
    expect(screen.getByText('VU')).toBeInTheDocument()
    // ⚠️ **UNE seule infobulle**, celle du lien qui porte la pastille (story
    // `backlog-statuts-s5`). Deux `title` imbriqués se disputeraient le survol, et c'est le plus
    // pauvre qui gagnerait au-dessus de la pastille : `getByTitle` (au singulier) est ce qui
    // rougit si la pastille reprend le sien.
    expect(screen.getByTitle(/Liste rouge/i)).toBeInTheDocument()
  })

  it('lr_categorie « NE » (non évalué) → pas de pastille (UX §5.3)', () => {
    const ne: EspeceCatalogue = { ...faucon, lr_categorie: 'NE' }
    render(<CardEspece espece={ne} onSelect={vi.fn()} />)
    expect(screen.queryByTitle(/Liste rouge/i)).toBeNull()
  })

  it('la pastille MÈNE au bloc statuts de la fiche, sans voler la sélection (S5, AC3)', () => {
    const vulnerable: EspeceCatalogue = {
      ...faucon,
      lr_categorie: 'VU',
      lr_portee: 'Nationale',
      lr_nb_statuts: 4,
    }
    const onSelect = vi.fn()
    render(<CardEspece espece={vulnerable} onSelect={onSelect} fromHref="/especes" />)
    const pilule = screen.getByText('VU').closest('a')
    expect(pilule?.getAttribute('href')).toBe('/espece/2938?from=%2Fespeces#statuts-espece')
    // Le marqueur compte les AUTRES lignes Liste rouge.
    expect(screen.getByText('+3')).toBeInTheDocument()
    // ⚠️ Trois contrôles SIBLINGS (sélection, pastille, icône fiche) : aucun n'est descendant
    // d'un autre, sinon la violation `nested-interactive` corrigée en prep-postepic10-1 renaît.
    const overlay = screen.getByRole('button', { name: /Sélectionner/i })
    expect(overlay.contains(pilule as Node)).toBe(false)
    expect(pilule?.contains(overlay)).toBe(false)
  })
})

describe('CardEspece — interactions (AC1, miroir Sidebar)', () => {
  it('clic sur le corps (overlay) → onSelect(espece) (promotion)', () => {
    const onSelect = vi.fn()
    render(<CardEspece espece={faucon} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: /Sélectionner Faucon pèlerin/i }))
    expect(onSelect).toHaveBeenCalledWith(faucon)
  })

  it('la sélection est portée par un <button> natif (activation clavier Enter/Espace native)', () => {
    render(<CardEspece espece={faucon} onSelect={vi.fn()} />)
    const btn = screen.getByRole('button', { name: /Sélectionner Faucon pèlerin/i })
    // Un vrai <button> garantit l'activation clavier (Enter/Espace) par le navigateur.
    expect(btn.tagName).toBe('BUTTON')
    expect(btn.getAttribute('type')).toBe('button')
  })

  it('icône fiche → /espece/[cd_ref] avec ?from, et NE promeut PAS (lien sibling)', () => {
    const onSelect = vi.fn()
    render(<CardEspece espece={faucon} onSelect={onSelect} fromHref="/especes" />)
    const link = screen.getByRole('link', { name: /Ouvrir la fiche de Faucon pèlerin/i })
    expect(link.getAttribute('href')).toBe('/espece/2938?from=%2Fespeces')
    fireEvent.click(link)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('état sélectionné → conteneur bg-gradient-primary text-(--color-on-degrade) + bouton aria-pressed', () => {
    const { container } = render(<CardEspece espece={faucon} selected onSelect={vi.fn()} />)
    // Le style sélectionné vit sur le conteneur (l'overlay <button> est transparent).
    const card = container.firstElementChild as HTMLElement
    expect(card.className).toContain('text-(--color-on-degrade)')
    // ⚠️ Le dégradé n'est PAS sur le conteneur (correctif 2026-07-21) : il est peint par
    // un calque interne CARRÉ, l'arrondi venant du seul `overflow-hidden` du conteneur.
    // Poser les deux ensemble arrondissait deux fois (fond + clip), chacun anticrénelé
    // ⇒ liseré clair dans l'arc des coins droits. Le test suit la structure réelle : le
    // calque doit exister ET rester sans `rounded-*`, sinon la frange revient.
    expect(card.className).toContain('overflow-hidden')
    expect(card.className).not.toContain('bg-gradient-primary')
    const layer = card.querySelector('.bg-gradient-primary') as HTMLElement | null
    expect(layer).not.toBeNull()
    expect(layer!.className).toContain('absolute')
    expect(layer!.className).not.toMatch(/\brounded-/)
    // Story B — le nom accessible bascule en « … — cliquer pour désélectionner » :
    // il porte le toggle SANS perdre le nom de l'espèce (`aria-label` écrase le nom
    // accessible, l'omettre ferait de l'état sélectionné le seul état muet).
    const btn = screen.getByRole('button', { name: /Faucon pèlerin — cliquer pour désélectionner/i })
    expect(btn.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: /^Sélectionner Faucon pèlerin$/i })).toBeNull()
  })

  it('story B — état sélectionné : SECOND CANAL non chromatique, hauteur inchangée', () => {
    const { container, rerender } = render(<CardEspece espece={faucon} onSelect={vi.fn()} />)
    expect(container.querySelector('[data-selected-marker]')).toBeNull()
    rerender(<CardEspece espece={faucon} selected onSelect={vi.fn()} />)
    const marker = container.querySelector('[data-selected-marker]')
    expect(marker).not.toBeNull()
    // En contraste forcé les FONDS Tailwind sont écrasés — une bordure reste peinte.
    expect(marker!.className).toContain('border-l-4')
    // Positionné en absolu ⇒ n'ajoute aucune hauteur à la card (AC-T2 story A).
    expect(marker!.className).toContain('absolute')
    expect(marker!.getAttribute('aria-hidden')).toBe('true')
  })

  it('le second canal est INVISIBLE en rendu normal, et peint UNIQUEMENT en contraste forcé', () => {
    const { container } = render(<CardEspece espece={faucon} selected onSelect={vi.fn()} />)
    const marker = container.querySelector('[data-selected-marker]') as HTMLElement
    // Grief visuel : un trait blanc opaque coupait le dégradé sur le bord gauche.
    expect(marker.className).not.toContain('border-white')
    expect(marker.className).toContain('border-transparent')
    // `transparent` est PRÉSERVÉ par le forced-colors mode (spec css-color-adjust) : sans
    // re-déclaration explicite sous le variant, le second canal disparaîtrait pour de bon.
    expect(marker.className).toContain('forced-colors:border-[CanvasText]')
  })

  it('a11y : le lien fiche n’est PAS un descendant du bouton de sélection (nested-interactive levée)', () => {
    render(<CardEspece espece={faucon} onSelect={vi.fn()} />)
    const btn = screen.getByRole('button', { name: /Sélectionner Faucon pèlerin/i })
    const link = screen.getByRole('link', { name: /Ouvrir la fiche de Faucon pèlerin/i })
    expect(btn.contains(link)).toBe(false)
  })
})

describe('CardEspece — mention « anciennement » (backlog-recherche-anciens-noms, AC2 + AC9)', () => {
  it('sans ancienNom, le rendu est identique à avant (aucune mention, même balisage)', () => {
    const { container: avant } = render(<CardEspece espece={faucon} onSelect={() => {}} />)
    const { container: apres } = render(<CardEspece espece={faucon} onSelect={() => {}} ancienNom={undefined} />)
    expect(apres.innerHTML).toBe(avant.innerHTML)
    expect(avant.textContent).not.toMatch(/anciennement/)
  })

  it('avec ancienNom : texte réel « anciennement », nom en italique', () => {
    const { container } = render(<CardEspece espece={faucon} onSelect={() => {}} ancienNom="Falco communis" />)
    const mention = container.querySelector('[data-ancien-nom]')
    expect(mention?.textContent).toBe('anciennement Falco communis')
    expect(mention?.querySelector('i')?.textContent).toBe('Falco communis')
    expect(mention?.getAttribute('aria-hidden')).toBeNull()
    expect(mention?.className).not.toMatch(/opacity/) // contraste AA : pas d'opacité sur la mention
  })

  it('le nom accessible du bouton de sélection porte la mention (lue avec la card)', () => {
    render(<CardEspece espece={faucon} onSelect={() => {}} ancienNom="Falco communis" />)
    expect(screen.getByRole('button', { name: 'Sélectionner Faucon pèlerin, anciennement Falco communis' })).toBeTruthy()
  })

  it('sélectionnée : la mention reste lisible (blanc, sans opacité)', () => {
    const { container } = render(<CardEspece espece={faucon} selected onSelect={() => {}} ancienNom="Falco communis" />)
    const mention = container.querySelector('[data-ancien-nom]')
    expect(mention?.className).not.toMatch(/opacity|text-gray/)
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : le titre est le nom français de l'espèce
 * (`nomFrancaisEspece`, D-N4), jamais la liste `nom_vern` brute ; le latin d'une espèce en italique.
 */
describe('CardEspece — noms français (backlog-noms-fr)', () => {
  const citron: EspeceCatalogue = {
    ...faucon,
    cd_ref: 54383,
    nom_valide: 'Gonepteryx rhamni',
    nom_vern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)',
    group2_inpn: 'Papillons',
  }

  it('« Citron » en titre, *Gonepteryx rhamni* en surtitre italique, jamais la liste brute', () => {
    expect(resolveEspeceHeader(citron)).toEqual({
      titre: 'Citron', surtitre: 'Gonepteryx rhamni', titreItalique: false, surtitreItalique: true,
    })
    render(<CardEspece espece={citron} onSelect={vi.fn()} />)
    expect(screen.getByText('Citron')).not.toHaveClass('italic')
    expect(screen.getByText('Gonepteryx rhamni')).toHaveClass('italic')
    expect(document.body.textContent).not.toMatch(/Limon|\(Le\)/)
    expect(screen.getByRole('link', { name: /Ouvrir la fiche de Citron$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sélectionner Citron' })).toBeInTheDocument()
  })

  it('espèce sans nom français : le latin seul en titre, une fois, en italique ; le groupe en romain', () => {
    render(<CardEspece espece={sansVern} onSelect={vi.fn()} />)
    const titres = screen.getAllByText('Aglais io')
    expect(titres).toHaveLength(1)
    expect(titres[0]).toHaveClass('italic')
    expect(screen.getByText('Papillons')).not.toHaveClass('italic')
  })

  it('sélectionnée : le latin reste en italique (la nature du nom, pas l’état)', () => {
    render(<CardEspece espece={citron} selected onSelect={vi.fn()} />)
    expect(screen.getByText('Gonepteryx rhamni')).toHaveClass('italic')
  })
})
