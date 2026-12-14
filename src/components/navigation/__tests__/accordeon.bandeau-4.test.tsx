// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-4-accordeon-sections` : le rendu de l'accordéon dans la section
 * (`GroupePage`), dans l'arbre (`ListeSommaire`) et dans le panneau (`SectionTOC`) : AC5, AC7 à
 * AC9, AC11, AC16 à AC18.
 */
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import { deriverDispositif, PRESENTATION_PAR_DEFAUT, type Bloc, type BlocSection } from '@/lib/layoutMonde'
import { entreesDuSommaire, segmentsDeLaSurface, type EntreeSommaire } from '@/lib/charts/composerAffichage'
import type { AccordeonPage } from '@/hooks/useAccordeonSections'
import type { Gabarit } from '@/hooks/useGabarit'
import { GroupePage, LIGNE_AUCUNE_STATISTIQUE, LIGNE_AUCUNE_STATISTIQUE_ACCORDEON, LIGNE_SECTION_VIDE, LignesAccordeon } from '../EnTeteSection'
import ListeSommaire from '../ListeSommaire'

let gabaritCourant: Gabarit | null = 'large'
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))

import SectionTOC from '../SectionTOC'

const SECTION: BlocSection = { type: 'section', id: 'sec-vivant01', titre: 'Ce qui vit ici', blocs: [] }
const LIBELLES = { titre: 'Ce qui vit ici', titreMasque: null, nomRangee: 'Ce qui vit ici', nomToutEffacer: 'Tout effacer : Ce qui vit ici' }

const BLOCS: Bloc[] = [
  { type: 'section', id: 'sec-vivant01', titre: 'Ce qui vit ici', blocs: [{ type: 'stat', cle: 'groupes' }] },
  { type: 'section', id: 'sec-temps001', titre: 'Au fil des années', blocs: [{ type: 'stat', cle: 'annuel' }] },
]
const CATALOGUE = ['groupes', 'annuel']
const entrees = (allumees: readonly string[]): readonly EntreeSommaire[] =>
  entreesDuSommaire(segmentsDeLaSurface<string>(BLOCS, new Set(CATALOGUE)), {
    allumees: new Set(allumees),
    pilotables: new Set(CATALOGUE),
    libelle: (k) => `Nom de ${k}`,
  })
const dispositifLateral = () =>
  deriverDispositif({ blocs: BLOCS, presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, disposition: 'lateral' } })

function accordeonFactice(surcharge: Partial<AccordeonPage> = {}): AccordeonPage {
  return {
    actif: true,
    interrupteur: true,
    uneALaFois: true,
    ouverte: 'sec-vivant01',
    ligneChangement: null,
    ligneImpression: null,
    doitMonter: () => true,
    estVisible: (id) => id === 'sec-vivant01',
    voisines: () => ({ precedente: null, suivante: null }),
    ouvrirParGeste: vi.fn(),
    basculerInterrupteur: vi.fn(),
    envelopperBascule: (b) => b,
    ...surcharge,
  }
}

let io: ReturnType<typeof mockIntersectionObserver> | null = null
beforeEach(() => {
  document.body.innerHTML = ''
  io = mockIntersectionObserver()
  gabaritCourant = 'large'
})
afterEach(() => {
  cleanup()
  io?.restaurer()
  io = null
})

describe('GroupePage en accordéon (AC5, AC9, AC11)', () => {
  const rendre = (accordeon: React.ComponentProps<typeof GroupePage>['accordeon'], vide: 'masquable' | 'toutEteint' = 'masquable') =>
    render(
      <GroupePage id="sec-vivant01" section={SECTION} libelles={LIBELLES} pilules={[]} onBasculer={() => {}} onToutEffacer={() => {}} vide={vide} accordeon={accordeon}>
        <div data-groupe-affiche="sec-vivant01"><div>carte</div></div>
      </GroupePage>,
    )

  it('une région visée par le sommaire, cachée fermée, jamais masquable', () => {
    const { container } = rendre({ visible: false, precedente: null, suivante: null, onOuvrir: () => {} })
    const region = container.querySelector('section')!
    expect(region.id).toBe('accordeon-sec-vivant01')
    expect(region.hidden).toBe(true)
    expect(region.hasAttribute('data-groupe-masquable')).toBe(false)
    expect(region.hasAttribute('data-accordeon-section')).toBe(true)
  })

  it('ouverte : visible, ligne d’état vide présente (cachée par CSS si la grille rend), Retirer les filtres', () => {
    const retirer = vi.fn()
    const { container } = rendre({ visible: true, precedente: null, suivante: null, onOuvrir: () => {}, onRetirerFiltres: retirer })
    expect(container.querySelector('section')!.hidden).toBe(false)
    expect(container.querySelector('[data-ligne-section-vide]')).not.toBeNull()
    expect(screen.getByText(LIGNE_SECTION_VIDE)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer les filtres' }))
    expect(retirer).toHaveBeenCalledTimes(1)
  })

  it('sans filtre actif : pas de bouton Retirer les filtres', () => {
    rendre({ visible: true, precedente: null, suivante: null, onOuvrir: () => {} })
    expect(screen.queryByRole('button', { name: 'Retirer les filtres' })).toBeNull()
  })

  it('toute éteinte : la ligne de la règle 9, pas celle du vide de données', () => {
    const { container } = rendre({ visible: true, precedente: null, suivante: null, onOuvrir: () => {} }, 'toutEteint')
    expect(screen.getByText(LIGNE_AUCUNE_STATISTIQUE_ACCORDEON)).toBeTruthy()
    expect(container.querySelector('[data-ligne-section-vide]')).toBeNull()
  })

  it('pied : Précédente et Suivante ouvrent la voisine, noms accessibles', () => {
    const ouvrir = vi.fn()
    rendre({ visible: true, precedente: { id: 'sec-avant001', titre: 'Avant', n: 2 }, suivante: { id: 'sec-apres001', titre: 'Saisons', n: 3 }, onOuvrir: ouvrir })
    fireEvent.click(screen.getByRole('button', { name: 'Section précédente : Avant' }))
    fireEvent.click(screen.getByRole('button', { name: 'Suivante : Saisons (3), 3 statistiques affichées' }))
    expect(ouvrir.mock.calls).toEqual([['sec-avant001'], ['sec-apres001']])
    expect(screen.getByRole('button', { name: /^Suivante : Saisons \(3\)/ })).toBeTruthy()
  })

  it('première section : pas de Précédente ; dernière : pas de Suivante ; seule : pas de pied', () => {
    const { container } = rendre({ visible: true, precedente: null, suivante: null, onOuvrir: () => {} })
    expect(container.querySelector('[data-pied-section]')).toBeNull()
  })

  it('AC16 : sans accordéon, rendu d’aujourd’hui (masquable, sans id, sans pied)', () => {
    const { container } = render(
      <GroupePage id="sec-vivant01" section={SECTION} libelles={LIBELLES} pilules={[]} onBasculer={() => {}} onToutEffacer={() => {}} vide="toutEteint" />,
    )
    const region = container.querySelector('section')!
    expect(region.id).toBe('')
    expect(region.hidden).toBe(false)
    expect(screen.getByText(LIGNE_AUCUNE_STATISTIQUE)).toBeTruthy()
    expect(container.querySelector('[data-pied-section], [data-ligne-section-vide]')).toBeNull()
  })
})

describe('LignesAccordeon (D4-11, D4-12)', () => {
  it('la ligne du changement est un statut ; celle de l’impression n’apparaît qu’à l’impression', () => {
    const { container } = render(<LignesAccordeon changement="La section « A » n'a rien à afficher ici : « B » est ouverte." impression="Section imprimée : B." />)
    expect(screen.getByRole('status').textContent).toContain('« B » est ouverte')
    expect(container.querySelector('[data-ligne-impression]')!.className).toContain('hidden print:block')
  })
  it('rien à dire : la région de statut existe, vide (une région montée avec son texte n’est pas annoncée)', () => {
    render(<LignesAccordeon changement={null} impression={null} />)
    expect(screen.getByRole('status').textContent).toBe('')
  })
})

describe('ListeSommaire, l’arbre de l’accordéon (AC7, AC8)', () => {
  it('nœuds aria-expanded et aria-controls ; une entrée à 0 s’ouvre', () => {
    const choisir = vi.fn()
    render(<ListeSommaire sections={entrees(['groupes'])} courante="sec-vivant01" description={false} onChoisir={choisir} idBase="t" accordeon={{ ouverte: 'sec-vivant01' }} />)
    const [vivant, temps] = screen.getAllByTestId('section-toc-entry')
    expect(vivant.getAttribute('aria-expanded')).toBe('true')
    expect(vivant.getAttribute('aria-controls')).toBe('accordeon-sec-vivant01')
    expect(temps.getAttribute('aria-expanded')).toBe('false')
    // Section jamais ouverte, pas montée : pas d'IDREF vers un nœud absent.
    expect(temps.hasAttribute('aria-controls')).toBe(false)
    expect(temps.hasAttribute('aria-disabled')).toBe(false)
    expect(temps.className).not.toContain('opacity-45')
    fireEvent.click(temps)
    expect(choisir).toHaveBeenCalledWith('sec-temps001', true)
  })

  it('l’interrupteur : un switch « Une à la fois »', () => {
    const basculer = vi.fn()
    render(<ListeSommaire sections={entrees([])} courante={null} description={false} onChoisir={() => {}} idBase="t" interrupteur={{ uneALaFois: true, onBasculer: basculer }} />)
    const interrupteur = screen.getByRole('switch', { name: 'Une à la fois' })
    expect(interrupteur.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(interrupteur)
    expect(basculer).toHaveBeenCalledTimes(1)
  })

  it('AC16 : sans accordéon, ni aria-expanded, ni interrupteur, l’entrée à 0 reste inerte', () => {
    render(<ListeSommaire sections={entrees([])} courante={null} description={false} onChoisir={() => {}} idBase="t" />)
    const [vivant] = screen.getAllByTestId('section-toc-entry')
    expect(vivant.hasAttribute('aria-expanded')).toBe(false)
    expect(vivant.getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByRole('switch')).toBeNull()
  })
})

describe('SectionTOC en accordéon (AC7, AC17, AC18)', () => {
  const ouvrirPanneau = () => fireEvent.click(screen.getByTestId('section-toc-trigger'))

  it('choisir une entrée ouvre sa section par l’accordéon et ferme le panneau', () => {
    const accordeon = accordeonFactice()
    render(<SectionTOC dispositif={dispositifLateral()} sections={entrees(['groupes'])} accordeon={accordeon} />)
    ouvrirPanneau()
    const temps = screen.getAllByTestId('section-toc-entry')[1]
    fireEvent.click(temps)
    expect(accordeon.ouvrirParGeste).toHaveBeenCalledWith('sec-temps001')
    expect(screen.queryByTestId('section-toc-panel')).toBeNull()
  })

  it('la section courante est la section ouverte, et l’interrupteur est en tête', () => {
    render(<SectionTOC dispositif={dispositifLateral()} sections={entrees(['groupes'])} accordeon={accordeonFactice({ ouverte: 'sec-temps001' })} />)
    expect(screen.getByTestId('section-toc-trigger').textContent).toContain('Au fil des années')
    ouvrirPanneau()
    const temps = screen.getAllByTestId('section-toc-entry')[1]
    expect(temps.getAttribute('aria-current')).toBe('true')
    expect(screen.getByRole('switch', { name: 'Une à la fois' })).toBeTruthy()
  })

  it('lateral : pilules toujours dans l’arbre, description jamais (D4-9)', () => {
    render(<SectionTOC dispositif={dispositifLateral()} sections={entrees(['groupes'])} onBasculer={() => {}} accordeon={accordeonFactice()} />)
    ouvrirPanneau()
    expect(screen.getAllByTestId('sommaire-pilule').length).toBeGreaterThan(0)
    expect(screen.queryByTestId('section-toc-description')).toBeNull()
  })

  it('AC17 : le panneau se ferme quand la fenêtre passe sous 1024 px, et le focus va au bouton du menu', async () => {
    const barre = document.createElement('div')
    barre.setAttribute('data-menu-page-barre', 'true')
    const menu = document.createElement('button')
    menu.setAttribute('aria-haspopup', 'dialog')
    barre.appendChild(menu)
    document.body.appendChild(barre)
    const { rerender } = render(<SectionTOC dispositif={dispositifLateral()} sections={entrees(['groupes'])} />)
    ouvrirPanneau()
    expect(screen.getByTestId('section-toc-panel')).toBeTruthy()
    gabaritCourant = 'moyen'
    act(() => rerender(<SectionTOC dispositif={dispositifLateral()} sections={entrees(['groupes', 'annuel'])} />))
    expect(screen.queryByTestId('section-toc-panel')).toBeNull()
    await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(undefined))) })
    expect(document.activeElement).toBe(menu)
  })

  it('AC17 : gabarit inconnu (premier rendu) : rien ne se ferme', () => {
    gabaritCourant = null
    render(<SectionTOC dispositif={dispositifLateral()} sections={entrees(['groupes'])} />)
    ouvrirPanneau()
    expect(screen.getByTestId('section-toc-panel')).toBeTruthy()
  })
})

describe('AC8 : l’interrupteur aux jetons du sommaire', () => {
  const CSS = readFileSync(join(__dirname, '..', '..', '..', 'styles', 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ')
  it('ses trois classes existent et lisent les jetons du sommaire ; aucune autre couleur sur le bouton', () => {
    render(<ListeSommaire sections={entrees([])} courante={null} description={false} onChoisir={() => {}} idBase="t" interrupteur={{ uneALaFois: true, onBasculer: () => {} }} />)
    const interrupteur = screen.getByRole('switch')
    const classes = [interrupteur, ...interrupteur.querySelectorAll('*')].flatMap((el) => (el.getAttribute('class') ?? '').split(/\s+/))
    for (const [classe, jeton] of [['sommaire-interrupteur', '--color-toc-text'], ['sommaire-interrupteur-piste', '--color-toc-accent'], ['sommaire-interrupteur-pouce', '--color-toc-accent']]) {
      expect(classes).toContain(classe)
      const corps = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim() === `.${classe}`).map((m) => m[2]).join('\n')
      expect(corps, `.${classe}`).toContain(`var(${jeton})`)
    }
    const couleurs = classes.filter((c) => /^(?:bg|text|border|ring|fill|stroke|shadow)-(?!sm$|xs$|left$)/.test(c.split(':').pop()!))
    expect(couleurs).toEqual([])
  })
})
