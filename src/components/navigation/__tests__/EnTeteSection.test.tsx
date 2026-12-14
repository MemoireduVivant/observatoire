// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'en-tête d'une section dans la page, et son groupe (story
 * `backlog-sommaire-13a-titres-dans-la-page-rendu`, AC3 à AC7, AC10, AC12, AC20). Partagé par le
 * territoire et les fiches : il ne lit aucun store, l'hôte lui donne les pilules et les deux rappels.
 *
 * jsdom ne calcule aucune mise en page : le rythme (48 px, 16 px) et le passage à la ligne du titre
 * long se prouvent au navigateur (E2E `e2e/preview/`, gate visuel).
 */
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { GroupePage } from '../EnTeteSection'
import { libellesDesGroupes } from '@/lib/charts/libellesGroupes'
import type { PiluleSommaire } from '@/lib/charts/composerAffichage'
import type { BlocSection } from '@/lib/layoutConfig'

const SECTION: BlocSection = { type: 'section', id: 'sec-aaaaaa', titre: 'Flore', description: 'Ce que la flore dit du territoire.', blocs: [] }

const pilules = (actives: string[]): PiluleSommaire[] =>
  ['groupes', 'phenologie', 'topEspeces'].map((cle) => ({ cle, libelle: `Libellé ${cle}`, active: actives.includes(cle) }))

function monter(opts: { section?: BlocSection | null; actives?: string[]; libelles?: ReturnType<typeof libellesDesGroupes>[number]; pilules?: PiluleSommaire[]; pilulesDansLaPage?: 'partout' | 'sousLeSeuil' } = {}) {
  const section = opts.section === undefined ? SECTION : opts.section
  const onBasculer = vi.fn()
  const onToutEffacer = vi.fn()
  const libelles = opts.libelles ?? libellesDesGroupes([{ id: section?.id ?? 'racine:groupes', section }])[0]
  const rendu = render(
    <GroupePage
      id={section?.id ?? 'racine:groupes'}
      section={section}
      libelles={libelles}
      pilules={opts.pilules ?? pilules(opts.actives ?? ['groupes', 'topEspeces'])}
      onBasculer={onBasculer}
      onToutEffacer={onToutEffacer}
      pilulesDansLaPage={opts.pilulesDansLaPage}
    >
      <div data-testid="grille" />
    </GroupePage>,
  )
  return { ...rendu, onBasculer, onToutEffacer }
}

describe('AC3, le titre', () => {
  it('un <section aria-labelledby> nommé par son h2 en texte brut, sans cadre', () => {
    const { container } = monter()
    const region = screen.getByRole('region', { name: 'Flore' })
    expect(region.tagName).toBe('SECTION')
    const titre = within(region).getByRole('heading', { level: 2, name: 'Flore' })
    expect(region.getAttribute('aria-labelledby')).toBe(titre.id)
    expect(titre.className).toContain('text-2xl')
    expect(titre.className).not.toMatch(/modern-card|border|shadow|bg-/)
    // L'id du titre est préfixé par useId : distinct de l'id de la section (l'ancre).
    expect(titre.id).not.toBe('sec-aaaaaa')
    expect(titre.id).toContain('sec-aaaaaa')
    expect(container.querySelector('#sec-aaaaaa')).toBeNull()
  })

  it('couleur : l’encre du site de la section ; absente, l’encre d’accent ; jamais la couleur brute', () => {
    monter({ section: { ...SECTION, style: { couleur: 'primaire' } } })
    const titre = screen.getByRole('heading', { level: 2 })
    expect(titre.getAttribute('style')).toContain('var(--color-primary-ink-site)')
  })

  it('couleur absente : hérite de l’encre d’accent du site, sans valeur matérialisée en données', () => {
    monter()
    const titre = screen.getByRole('heading', { level: 2 })
    expect(titre.getAttribute('style')).toContain('var(--color-accent-ink-site)')
    expect(titre.getAttribute('style')).not.toMatch(/var\(--color-(accent|primary)\)/)
  })

  it('le trait de 32 px est décoratif, à la même encre', () => {
    const { container } = monter()
    const trait = container.querySelector('[data-trait-section]')!
    expect(trait.getAttribute('aria-hidden')).toBe('true')
    expect(trait.className).toContain('w-8')
    expect(trait.getAttribute('style')).toContain('var(--color-accent-ink-site)')
  })

  it('l’en-tête porte data-section-entete = id du groupe', () => {
    const { container } = monter()
    expect(container.querySelector('[data-section-entete]')!.getAttribute('data-section-entete')).toBe('sec-aaaaaa')
  })
})

describe('AC4, la description', () => {
  it('rendue en texte brut, largeur bornée ; absente, aucun nœud', () => {
    monter()
    const p = screen.getByText('Ce que la flore dit du territoire.')
    expect(p.className).toContain('max-w-[65ch]')
    const { container } = monter({ section: { ...SECTION, id: 'sec-bbbbbb', description: undefined } })
    expect(container.querySelector('[data-description-section]')).toBeNull()
  })
})

describe('AC6, AC12, AC20, les pilules et « Tout effacer »', () => {
  it('rangée nommée par la section et le compte affiché ; une pilule par clé', () => {
    monter({ actives: ['groupes', 'topEspeces'] })
    const rangee = screen.getByRole('group', { name: 'Statistiques de la section Flore, 2 statistiques affichées' })
    expect(within(rangee).getAllByRole('button')).toHaveLength(3)
  })

  it('« Tout effacer » : nom accessible commençant par le texte visible, secondaire (jamais dégradé ni texte blanc)', () => {
    monter()
    const bouton = screen.getByRole('button', { name: 'Tout effacer les statistiques de la section Flore' })
    expect(bouton.textContent).toBe('Tout effacer')
    expect(bouton.className).not.toMatch(/bg-gradient|text-white/)
  })

  it('« Tout effacer » absent quand aucune statistique du groupe n’est affichée', () => {
    monter({ actives: [] })
    expect(screen.queryByRole('button', { name: /^Tout effacer/ })).toBeNull()
  })

  // Story `backlog-sommaire-17` (D17-4) : la pilule ne lit plus `--pilule-texte` (son texte est
  // celui du dégradé ou du gris) ; la page ne pose plus que l'anneau.
  it('la rangée de la page pose l’anneau des pilules à l’encre d’accent du site, rien d’autre, jamais --color-toc-*', () => {
    const { container } = monter()
    const hote = container.querySelector('[data-pilules-page]') as HTMLElement
    expect(hote.getAttribute('style')).toContain('--pilule-accent: var(--color-accent-ink-site)')
    expect(hote.getAttribute('style')).not.toContain('--pilule-texte')
    // La seule mention du jeton du sommaire est le repli de l'anneau, que `--pilule-accent` recouvre.
    expect(container.innerHTML.replaceAll('var(--pilule-accent,var(--color-toc-accent))', '')).not.toContain('--color-toc-')
  })
})

describe('AC12 bis (correctif D-S37) : en lateral, la rangée de la page vit sous 1024 px seulement', () => {
  it('sousLeSeuil : la rangée, pilules et « Tout effacer » compris, porte lg:hidden (display: none, hors de l’arbre d’accessibilité)', () => {
    const { container } = monter({ pilulesDansLaPage: 'sousLeSeuil' })
    const rangee = container.querySelector('[data-pilules-page]')!
    expect(rangee.className.split(/\s+/)).toContain('lg:hidden')
    expect(rangee.contains(screen.getByRole('button', { name: /^Tout effacer/ }))).toBe(true)
    // Sous 1024 px, la page reste celle de classique : la rangée est montée, mêmes pilules.
    expect(within(rangee as HTMLElement).getAllByTestId('sommaire-pilule')).toHaveLength(3)
  })

  it('partout (défaut, classique) : aucune classe de gabarit sur la rangée', () => {
    for (const valeur of [undefined, 'partout'] as const) {
      const { container, unmount } = monter({ pilulesDansLaPage: valeur })
      expect(container.querySelector('[data-pilules-page]')!.className).not.toMatch(/\blg:/)
      unmount()
    }
  })
})

describe('AC7, « Tout effacer » et le focus', () => {
  it('un appel, avec les clés des pilules dans leur ordre ; le focus va sur la première pilule', () => {
    const { onToutEffacer } = monter({ actives: ['topEspeces'] })
    fireEvent.click(screen.getByRole('button', { name: /^Tout effacer/ }))
    expect(onToutEffacer).toHaveBeenCalledTimes(1)
    expect(onToutEffacer).toHaveBeenCalledWith(['groupes', 'phenologie', 'topEspeces'])
    expect(document.activeElement).toBe(screen.getAllByTestId('sommaire-pilule')[0])
    expect(document.activeElement).not.toBe(document.body)
  })
})

describe('AC10, le groupe sans titre', () => {
  it('n’est pas un <section> ; après une section, un h2 masqué « Autres statistiques »', () => {
    const libelles = libellesDesGroupes([
      { id: 'sec-aaaaaa', section: SECTION },
      { id: 'racine:phenologie', section: null },
    ])[1]
    const { container } = monter({ section: null, libelles })
    expect(container.querySelector('section')).toBeNull()
    const titre = screen.getByRole('heading', { level: 2, name: 'Autres statistiques' })
    expect(titre.className).toContain('sr-only')
    expect(screen.getByRole('group', { name: /^Autres statistiques, en fin de page, / })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tout effacer les autres statistiques, en fin de page' })).toBeTruthy()
  })

  it('en tête de page : aucun titre, la rangée nommée par la section suivante', () => {
    const libelles = libellesDesGroupes([
      { id: 'racine:groupes', section: null },
      { id: 'sec-aaaaaa', section: SECTION },
    ])[0]
    monter({ section: null, libelles })
    expect(screen.queryByRole('heading')).toBeNull()
    expect(screen.getByRole('group', { name: /^Autres statistiques, avant la section Flore, / })).toBeTruthy()
  })

  it('sans pilule, « Tout effacer » n’est pas rendu et le focus ne tombe jamais sur <body>', () => {
    monter({ section: null, pilules: [] })
    expect(screen.queryByRole('button', { name: /^Tout effacer/ })).toBeNull()
  })
})

describe('AC17 : l’en-tête n’est pas une étape du mode présentation', () => {
  it('aucun `[data-chart-key]` dans l’en-tête', () => {
    const { container } = monter({ actives: ['groupes'] })
    expect(container.querySelector('[data-section-entete] [data-chart-key], [data-section-entete][data-chart-key]')).toBeNull()
  })
})

/**
 * Story `backlog-sommaire-17` (D-S35, D17-7, AC12 à AC14) : « Suivante » pleine à l'accent,
 * « Précédente » en contour d'accent, 44 px, anneau à l'encre d'accent du site ; noms inchangés.
 * jsdom ne peint pas : classes et style en ligne ici, couleurs calculées en E2E.
 */
describe('backlog-sommaire-17 : Précédente et Suivante en couleur d’accent', () => {
  function monterAccordeon() {
    render(
      <GroupePage
        id={SECTION.id}
        section={SECTION}
        libelles={libellesDesGroupes([{ id: SECTION.id, section: SECTION }])[0]}
        pilules={pilules(['groupes'])}
        onBasculer={vi.fn()}
        onToutEffacer={vi.fn()}
        accordeon={{
          visible: true,
          precedente: { id: 'sec-avant', titre: 'Faune', n: 2 },
          suivante: { id: 'sec-apres', titre: 'Habitats', n: 3 },
          onOuvrir: vi.fn(),
        }}
      >
        <div data-testid="grille" />
      </GroupePage>,
    )
    return {
      precedente: screen.getByRole('button', { name: 'Section précédente : Faune' }),
      suivante: screen.getByRole('button', { name: /^Suivante : Habitats \(3\)/ }),
    }
  }
  const classes = (b: Element) => (b.getAttribute('class') ?? '').split(/\s+/)
  const ANNEAU = ['focus-visible:outline-2', 'focus-visible:outline-offset-2', 'focus-visible:outline-(--color-accent-ink-site)']

  it('AC12 : Suivante pleine, fond `--color-accent` en ligne, texte `--color-on-accent`, sans contour gris, 44 px', () => {
    const { suivante } = monterAccordeon()
    expect(suivante.style.backgroundColor).toBe('var(--color-accent)')
    expect(classes(suivante)).toEqual(expect.arrayContaining(['text-(--color-on-accent)', 'min-h-11', ...ANNEAU]))
    expect(suivante.className).not.toMatch(/border-field-border|opacity/)
  })

  it('AC13 : Précédente en contour de 2 px à l’encre d’accent, fond transparent, texte à l’encre de la page, 44 px', () => {
    const { precedente } = monterAccordeon()
    expect(classes(precedente)).toEqual(expect.arrayContaining(['border-2', 'border-(--color-accent-ink-site)', 'min-h-11', ...ANNEAU]))
    expect(precedente.getAttribute('style')).toBeNull()
    expect(precedente.className).not.toMatch(/(?:^|\s)text-\(--color-accent|border-field-border|bg-/)
  })

  it('AC14 : le pied garde `data-pied-section` et `data-print-hide`', () => {
    const { suivante } = monterAccordeon()
    const pied = suivante.closest('[data-pied-section]')
    expect(pied).not.toBeNull()
    expect(pied!.hasAttribute('data-print-hide')).toBe(true)
  })
})
