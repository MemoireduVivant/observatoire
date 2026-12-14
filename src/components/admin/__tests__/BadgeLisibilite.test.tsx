// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-21 (AC1, AC2) : le badge de lisibilité d'une couleur de la page Couleurs.
 * Verdict en texte et en icône (jamais par la seule couleur), ratio mesuré sur le fond des cards,
 * seuil selon le rôle de la couleur, mention d'encre pour l'accent et le primaire.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BadgeLisibilite, MENTION_ENCRE, SEUIL_PAR_ROLE } from '../BadgeLisibilite'
import { SURFACE_PAR_DEFAUT, SURFACE_SITE_PUBLIC, mesurerLisibilite } from '@/lib/themeResolve'

const badge = () => screen.getByTestId('badge-lisibilite')

describe('BadgeLisibilite : valeur hors format', () => {
  it.each(['red', '#12345678', 'rgb(0,0,0)', ''])('se tait sur %j au lieu de mesurer un noir présumé', (v) => {
    render(<BadgeLisibilite id="b" couleur={v} role="texte" />)
    expect(screen.queryByTestId('badge-lisibilite')).toBeNull()
  })
})

describe('BadgeLisibilite : seuils par rôle (AC1)', () => {
  it('texte : 4,5:1 ; composant d’interface et icône : 3:1', () => {
    expect(SEUIL_PAR_ROLE).toEqual({ texte: 4.5, composant: 3 })
  })

  it('mesure contre le fond des cards de l’admin, #f7f7f6', () => {
    expect(SURFACE_PAR_DEFAUT).toBe('#f7f7f6')
    // #808080 : 3,68:1 sur #f7f7f6, mais 3,95:1 sur blanc. Le badge montre le premier.
    render(<BadgeLisibilite id="b" couleur="#808080" role="composant" />)
    expect(mesurerLisibilite('#808080', '#f7f7f6').ratio).toBeCloseTo(3.68, 2)
    expect(badge().textContent).toContain('3,6:1')
  })

  it('une même couleur entre 3:1 et 4,5:1 est lisible en composant, peu lisible en texte', () => {
    const { unmount } = render(<BadgeLisibilite id="b" couleur="#808080" role="composant" />)
    expect(badge().textContent).toBe('Lisible · 3,6:1')
    expect(badge().getAttribute('data-lisible')).toBe('true')
    unmount()
    render(<BadgeLisibilite id="b" couleur="#808080" role="texte" />)
    expect(badge().textContent).toBe('Peu lisible sur fond clair · 3,6:1')
    expect(badge().getAttribute('data-lisible')).toBe('false')
  })

  it('au seuil exact, le verdict est « Lisible »', () => {
    // #a46225 : 4,501:1, l'encre par défaut de l'accent (story 08).
    render(<BadgeLisibilite id="b" couleur="#a46225" role="texte" />)
    expect(badge().textContent).toBe('Lisible · 4,5:1')
  })
})

describe('BadgeLisibilite : texte (AC2)', () => {
  it('« Lisible · 8,6:1 », virgule décimale', () => {
    render(<BadgeLisibilite id="b" couleur="#2d5016" role="texte" mentionEncre />)
    expect(badge().textContent).toBe('Lisible · 8,6:1')
  })

  it('« Peu lisible sur fond clair · 1,2:1 », puis la mention d’encre quand elle est demandée', () => {
    render(<BadgeLisibilite id="b" couleur="#cde8c0" role="texte" mentionEncre />)
    expect(badge().textContent).toBe(`Peu lisible sur fond clair · 1,2:1 ${MENTION_ENCRE}`)
    expect(MENTION_ENCRE).toBe('L’administration utilisera une teinte plus foncée.')
  })

  it('jamais de mention d’encre sans la demande (icônes, chargement, bordure des champs)', () => {
    render(<BadgeLisibilite id="b" couleur="#fee685" role="composant" />)
    expect(badge().textContent).toBe('Peu lisible sur fond clair · 1,1:1')
  })

  it('jamais de mention d’encre quand la couleur est lisible', () => {
    render(<BadgeLisibilite id="b" couleur="#2d5016" role="texte" mentionEncre />)
    expect(badge().textContent).not.toContain(MENTION_ENCRE)
  })

  it('ratio tronqué, jamais arrondi vers le haut (4,46 ne s’affiche pas « 4,5:1 »)', () => {
    // #a76528 : 4,39:1, l'accent par défaut.
    render(<BadgeLisibilite id="b" couleur="#a76528" role="texte" mentionEncre />)
    expect(badge().textContent).toContain('4,3:1')
    expect(badge().textContent).toContain('Peu lisible')
  })
})

describe('BadgeLisibilite : accessibilité (AC1, AC2)', () => {
  it('porte l’id que le champ cite dans `aria-describedby`', () => {
    render(
      <>
        <input aria-label="Couleur" aria-describedby="badge-accent" />
        <BadgeLisibilite id="badge-accent" couleur="#2d5016" role="texte" />
      </>,
    )
    expect(badge().id).toBe('badge-accent')
    expect(screen.getByRole('textbox', { name: 'Couleur' }).getAttribute('aria-describedby')).toBe('badge-accent')
  })

  it('jamais annoncé : ni `aria-live`, ni `role="status"` (un sélecteur glissé l’annoncerait à chaque pas)', () => {
    render(<BadgeLisibilite id="b" couleur="#cde8c0" role="texte" mentionEncre />)
    expect(badge().hasAttribute('aria-live')).toBe(false)
    expect(badge().getAttribute('role')).toBeNull()
  })

  it('le verdict ne passe pas par la couleur seule : une icône propre à chaque verdict, décorative', () => {
    const { unmount } = render(<BadgeLisibilite id="b" couleur="#2d5016" role="texte" />)
    const iconeLisible = badge().querySelector('svg')
    expect(iconeLisible?.getAttribute('aria-hidden')).toBe('true')
    const classeLisible = iconeLisible?.getAttribute('class')
    unmount()
    render(<BadgeLisibilite id="b" couleur="#cde8c0" role="texte" />)
    const iconePeuLisible = badge().querySelector('svg')
    expect(iconePeuLisible?.getAttribute('aria-hidden')).toBe('true')
    expect(iconePeuLisible?.getAttribute('class')).not.toBe(classeLisible)
  })

  it('teintes produit (jetons de la story 11), jamais la couleur mesurée', () => {
    const { unmount } = render(<BadgeLisibilite id="b" couleur="#2d5016" role="texte" />)
    expect(badge().className).toContain('text-(--admin-success)')
    unmount()
    render(<BadgeLisibilite id="b" couleur="#cde8c0" role="texte" />)
    expect(badge().className).toContain('text-(--admin-warning)')
    expect(badge().getAttribute('style')).toBeNull()
  })
})

describe('BadgeLisibilite : fond de la mesure (story backlog-admin-34, AC6)', () => {
  it('sans `fond`, la mesure reste celle des cards de l’admin', () => {
    const { unmount } = render(<BadgeLisibilite id="b" couleur="#6a7282" role="texte" />)
    expect(badge().textContent).toBe('Lisible · 4,5:1')
    unmount()
    render(<BadgeLisibilite id="b" couleur="#6a7282" role="texte" fond={SURFACE_PAR_DEFAUT} />)
    expect(badge().textContent).toBe('Lisible · 4,5:1')
  })

  it('avec le fond du site public, le gris 500 passe sous le seuil', () => {
    expect(mesurerLisibilite('#6a7282', SURFACE_SITE_PUBLIC).ratio).toBeCloseTo(4.39, 2)
    render(<BadgeLisibilite id="b" couleur="#6a7282" role="texte" fond={SURFACE_SITE_PUBLIC} />)
    expect(badge().textContent).toBe('Peu lisible sur fond clair · 4,3:1')
  })
})

describe('BadgeLisibilite : libellé d’échec et conseil (story backlog-admin-29, AC8)', () => {
  it('le libellé d’échec nomme le fond, le conseil suit le ratio', () => {
    render(
      <BadgeLisibilite
        id="b"
        couleur="#ffffff"
        role="texte"
        fond="#cd853f"
        libelleEchec="Peu lisible sur la couleur d’accentuation"
        conseil="Pour garder un texte blanc lisible, foncez un peu la couleur d’accentuation."
      />,
    )
    expect(badge().getAttribute('data-lisible')).toBe('false')
    expect(badge().textContent).toBe(
      'Peu lisible sur la couleur d’accentuation · 2,9:1. Pour garder un texte blanc lisible, foncez un peu la couleur d’accentuation.',
    )
  })

  it('lisible : ni le libellé d’échec ni le conseil', () => {
    render(<BadgeLisibilite id="b" couleur="#1a1a1a" role="texte" fond="#cd853f" libelleEchec="X" conseil="Y" />)
    expect(badge().textContent).toBe('Lisible · 5,8:1')
  })
})
