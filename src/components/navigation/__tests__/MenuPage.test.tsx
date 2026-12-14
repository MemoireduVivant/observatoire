// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le menu de la page sous 1024 px (story backlog-bandeau-3) : la barre, son bouton et sa ligne, le
 * dialogue, sa fermeture, le sommaire partagé avec `SectionTOC`, et les compteurs au format court.
 *
 * ⛔ jsdom ne calcule aucune mise en page : `lg:hidden`, la barre collante et l'absence de
 * défilement horizontal se prouvent en E2E (`e2e/preview/menu-page-bandeau-3.spec.ts`).
 */
import React, { useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within, waitFor, act } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import { installerFauxCloseWatcher } from '@/test/fauxCloseWatcher'
import { deriverDispositif, PRESENTATION_PAR_DEFAUT, type Bloc, type ReglagesSommaire } from '@/lib/layoutMonde'
import { entreesDuSommaire, segmentsDeLaSurface, type EntreeSommaire } from '@/lib/charts/composerAffichage'
import FilterSheetFooter from '@/components/filters/FilterSheetFooter'
import { EcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import type { Gabarit } from '@/hooks/useGabarit'

let gabarit: Gabarit | null = 'petit'
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => gabarit }))

import MenuPage, { CompteursMenu, nomDeclencheurMenu, type MenuPageProps } from '../MenuPage'

const BLOCS: Bloc[] = [
  { type: 'stat', cle: 'kpiCards' },
  {
    type: 'section',
    id: 'sec-vivant01',
    titre: 'Ce qui vit ici',
    description: 'Les groupes observés.',
    blocs: [
      { type: 'stat', cle: 'groupes' },
      { type: 'stat', cle: 'phenologie' },
    ],
  },
  { type: 'section', id: 'sec-temps001', titre: 'Au fil des années', blocs: [{ type: 'stat', cle: 'annuel' }] },
]
const CATALOGUE = ['kpiCards', 'groupes', 'phenologie', 'annuel']

const dispositif = (sommaire: Partial<ReglagesSommaire> = {}, blocs: Bloc[] = BLOCS) =>
  deriverDispositif({ blocs, presentation: { sommaire: { ...PRESENTATION_PAR_DEFAUT.territoire.sommaire, ...sommaire } } })

const entrees = (allumees: readonly string[]): readonly EntreeSommaire[] =>
  entreesDuSommaire(segmentsDeLaSurface<string>(BLOCS, new Set(CATALOGUE)), {
    allumees: new Set(allumees),
    pilotables: new Set(CATALOGUE),
    libelle: (k) => `Nom de ${k}`,
  })

function Menu(props: Partial<MenuPageProps>) {
  return (
    <MenuPage
      type="Commune"
      nom="Amiens"
      nbFiltres={0}
      pied={(fermer) => <FilterSheetFooter variante="menu" nbObs={47003} onClose={fermer} />}
      {...props}
    />
  )
}

let io: ReturnType<typeof mockIntersectionObserver> | null = null
beforeEach(() => {
  document.body.innerHTML = ''
  gabarit = 'petit'
  io = mockIntersectionObserver()
})
afterEach(() => {
  cleanup()
  io?.restaurer()
  io = null
})

const declencheur = () => screen.getByTestId('menu-page-trigger')
const ouvrir = () => fireEvent.click(declencheur())
const menu = () => screen.getByTestId('menu-page')

describe('la barre (AC2 à AC5)', () => {
  it('est rendue d’emblée, masquée à partir de 1024 px par le CSS seul', () => {
    render(<Menu />)
    const barre = screen.getByTestId('menu-page-barre')
    expect(barre.hasAttribute('data-menu-page-barre')).toBe(true)
    expect(barre.className.split(/\s+/)).toEqual(expect.arrayContaining(['lg:hidden', 'sticky']))
    // Aucun dialogue tant que le bouton n'est pas touché.
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('le bouton : nom accessible avec le nombre de filtres, badge masqué aux lecteurs d’écran, aria-controls seulement ouvert', () => {
    render(<Menu nbFiltres={3} />)
    expect(declencheur().getAttribute('aria-label')).toBe('Menu de la page, 3 filtres actifs')
    expect(declencheur()).toHaveTextContent('Menu')
    expect(screen.getByTestId('menu-page-trigger-count').getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByTestId('menu-page-trigger-count')).toHaveTextContent('3')
    expect(declencheur().getAttribute('aria-haspopup')).toBe('dialog')
    expect(declencheur().getAttribute('aria-expanded')).toBe('false')
    expect(declencheur().hasAttribute('aria-controls')).toBe(false)
    ouvrir()
    expect(declencheur().getAttribute('aria-expanded')).toBe('true')
    expect(declencheur().getAttribute('aria-controls')).toBe(menu().id)
  })

  it('le nom accessible : rien, un, plusieurs', () => {
    expect(nomDeclencheurMenu(0)).toBe('Menu de la page')
    expect(nomDeclencheurMenu(1)).toBe('Menu de la page, 1 filtre actif')
    expect(nomDeclencheurMenu(2)).toBe('Menu de la page, 2 filtres actifs')
  })

  it('sans filtre actif : ni badge, ni ligne', () => {
    render(<Menu nbFiltres={0} onEffacer={() => {}} />)
    expect(screen.queryByTestId('menu-page-trigger-count')).toBeNull()
    expect(screen.queryByTestId('menu-page-ligne')).toBeNull()
  })

  it('la ligne « N filtres actifs · Effacer » : le premier ouvre le menu, le second efface et l’annonce', () => {
    const onEffacer = vi.fn()
    render(<Menu nbFiltres={1} onEffacer={onEffacer} />)
    const ligne = screen.getByTestId('menu-page-ligne')
    expect(ligne.hasAttribute('data-menu-page-ligne')).toBe(true)
    fireEvent.click(screen.getByTestId('menu-page-effacer'))
    expect(onEffacer).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('menu-page-barre').querySelector('[aria-live="polite"]')).toHaveTextContent('Filtres effacés')
    fireEvent.click(within(ligne).getByRole('button', { name: '1 filtre actif' }))
    expect(menu()).toBeTruthy()
  })

  it('sans `onEffacer` (vue verrouillée, ou seule l’année par défaut) : la ligne dit le nombre, sans « Effacer »', () => {
    render(<Menu nbFiltres={2} />)
    expect(screen.getByTestId('menu-page-ligne')).toHaveTextContent('2 filtres actifs')
    expect(screen.queryByTestId('menu-page-effacer')).toBeNull()
  })

  it('le rappel du type et du nom : jamais un titre, visible une fois la tête de page sortie de l’écran', () => {
    const tete = document.createElement('div')
    tete.setAttribute('data-tete-fiche', '')
    document.body.appendChild(tete)
    render(<Menu />)
    const rappel = screen.getByTestId('menu-page-rappel')
    expect(rappel.tagName).toBe('P')
    expect(rappel).toHaveTextContent('Commune Amiens')
    expect(rappel.className).toContain('invisible')
    act(() => io!.emettre([{ cible: tete, visible: false }]))
    expect(screen.getByTestId('menu-page-rappel').className).not.toContain('invisible')
  })
})

describe('le dialogue (AC6, AC9)', () => {
  it('contrat de modale : portail, nommé par son titre, surtitre, compteurs, un seul défileur', () => {
    render(
      <div className="modern-card">
        <Menu compteurs={<CompteursMenu compteurs={[{ n: 1106, singulier: 'espèce', pluriel: 'espèces' }, { n: 47003, singulier: 'observation', pluriel: 'observations' }]} />} />
      </div>,
    )
    ouvrir()
    const d = screen.getByRole('dialog', { name: 'Amiens' })
    expect(d).toBe(menu())
    expect(d.getAttribute('aria-modal')).toBe('true')
    expect(d.parentElement?.closest('.modern-card')).toBeNull()
    expect(d.className).toMatch(/\bfixed inset-0\b/)
    expect(d).toHaveTextContent('Commune')
    const enTete = within(d).getByRole('heading', { level: 2, name: 'Amiens' })
    const visible = [...enTete.parentElement!.querySelectorAll('p [aria-hidden="true"]')].map((e) => e.textContent).join('')
    // U+202F (espace fine insécable) écrite échappée, jamais un caractère invisible collé.
    expect(visible).toBe('1\u202f106 espèces · 47\u202fk observations')
    expect(within(d).getAllByTestId('menu-page-defilement')).toHaveLength(1)
    expect(within(d).getByTestId('menu-page-defilement').className).toContain('overscroll-contain')
  })

  it('les blocs et le pied ne sont montés que menu ouvert', () => {
    const Sonde = vi.fn(() => <p>bloc des filtres</p>)
    render(<Menu blocs={<Sonde />} />)
    expect(Sonde).not.toHaveBeenCalled()
    ouvrir()
    expect(Sonde).toHaveBeenCalled()
    expect(within(menu()).getByText('bloc des filtres')).toBeTruthy()
    expect(within(menu()).getByTestId('filter-sheet-close-footer')).toHaveTextContent('Voir 47 003 observations')
  })

  it('le X ferme, rend le focus au bouton et annonce le nombre de filtres', async () => {
    render(<Menu nbFiltres={2} />)
    declencheur().focus()
    ouvrir()
    fireEvent.click(screen.getByTestId('menu-page-close'))
    expect(screen.queryByTestId('menu-page')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(declencheur()))
    expect(screen.getByTestId('menu-page-barre').querySelector('[aria-live="polite"]')).toHaveTextContent('Menu fermé, 2 filtres actifs')
  })

  it('le pied « Voir N observations » ferme le menu', () => {
    render(<Menu />)
    ouvrir()
    fireEvent.click(screen.getByTestId('filter-sheet-close-footer'))
    expect(screen.queryByTestId('menu-page')).toBeNull()
  })

  it('Escape de repli (sans CloseWatcher) : ferme d’abord l’écran suivant ouvert, puis le menu', () => {
    function AvecEcran() {
      const [ecran, setEcran] = useState(false)
      return (
        <Menu
          blocs={
            <>
              <button type="button" onClick={() => setEcran(true)}>Modifier les filtres</button>
              {ecran && (
                <EcranSuivant titre="Filtres" onRetour={() => setEcran(false)} testId="ecran-filtres">
                  corps
                </EcranSuivant>
              )}
            </>
          }
        />
      )
    }
    render(<AvecEcran />)
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier les filtres' }))
    expect(screen.getByTestId('ecran-filtres')).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('ecran-filtres')).toBeNull()
    expect(menu()).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('menu-page')).toBeNull()
  })

  it('retour d’Android : un CloseWatcher ferme le menu, et l’écouteur clavier se tait', () => {
    const faux = installerFauxCloseWatcher()
    try {
      render(<Menu />)
      ouvrir()
      expect(faux.vivants.filter((w) => !w.detruit)).toHaveLength(1)
      act(() => faux.demanderFermeture())
      expect(screen.queryByTestId('menu-page')).toBeNull()
    } finally {
      faux.desinstaller()
    }
  })

  it('la fenêtre passe à 1024 px ou plus : le menu se ferme (D3-13)', () => {
    const { rerender } = render(<Menu />)
    ouvrir()
    expect(menu()).toBeTruthy()
    gabarit = 'large'
    rerender(<Menu nbFiltres={0} />)
    expect(screen.queryByTestId('menu-page')).toBeNull()
  })

  it('n’écrit ni l’URL ni l’historique (D3-2)', () => {
    const avant = window.location.href
    const push = vi.spyOn(window.history, 'pushState')
    const replace = vi.spyOn(window.history, 'replaceState')
    render(<Menu nbFiltres={1} onEffacer={() => {}} />)
    ouvrir()
    fireEvent.click(screen.getByTestId('menu-page-close'))
    expect(push).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
    expect(window.location.href).toBe(avant)
    push.mockRestore()
    replace.mockRestore()
  })
})

describe('le sommaire du menu (AC13, AC14)', () => {
  it('sans section : pas de bloc « Sommaire »', () => {
    const sansSection = dispositif({}, [{ type: 'stat', cle: 'groupes' }])
    render(<Menu sommaire={{ dispositif: sansSection, sections: [] }} />)
    ouvrir()
    expect(within(menu()).queryByRole('navigation')).toBeNull()
  })

  it('la liste du panneau, à l’identique : ordre, pastille, entrée grisée, un seul nav « Sections de la page »', () => {
    render(<Menu sommaire={{ dispositif: dispositif(), sections: entrees(['groupes']) }} />)
    ouvrir()
    const nav = within(menu()).getByRole('navigation', { name: 'Sections de la page' })
    const ids = within(nav).getAllByTestId('section-toc-entry').map((e) => e.getAttribute('data-section-id'))
    expect(ids).toEqual(['sec-vivant01', 'sec-temps001'])
    expect(document.querySelectorAll('nav[aria-label="Sections de la page"]')).toHaveLength(1)
    const grisee = within(nav).getAllByTestId('section-toc-entry')[1]
    expect(grisee.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(grisee)
    expect(menu()).toBeTruthy()
  })

  it('descriptions et pilules selon `presentation.sommaire`, comme le panneau', () => {
    const onBasculer = vi.fn()
    render(<Menu sommaire={{ dispositif: dispositif({ description: true, pilules: false }), sections: entrees(['groupes']), onBasculer }} />)
    ouvrir()
    expect(within(menu()).getByTestId('section-toc-description')).toHaveTextContent('Les groupes observés.')
    expect(within(menu()).queryAllByRole('group')).toHaveLength(0)
    cleanup()
    render(<Menu sommaire={{ dispositif: dispositif({ description: false, pilules: true }), sections: entrees(['groupes']), onBasculer }} />)
    ouvrir()
    expect(within(menu()).queryByTestId('section-toc-description')).toBeNull()
    expect(within(menu()).getAllByRole('group').length).toBeGreaterThan(0)
  })

  it('choisir une section : le menu se ferme, le focus va sur l’en-tête de la section, pas sur le bouton', async () => {
    const enTete = document.createElement('div')
    enTete.setAttribute('data-section-entete', 'sec-vivant01')
    document.body.appendChild(enTete)
    render(<Menu sommaire={{ dispositif: dispositif(), sections: entrees(['groupes']) }} />)
    ouvrir()
    fireEvent.click(within(menu()).getAllByTestId('section-toc-entry')[0])
    expect(screen.queryByTestId('menu-page')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(enTete))
    expect(enTete.getAttribute('tabindex')).toBe('-1')
  })
})

describe('les compteurs au format court (AC9)', () => {
  it('forme courte visible, forme exacte pour les lecteurs d’écran, 0 et 1 au singulier', () => {
    const { container } = render(
      <p>
        <CompteursMenu
          compteurs={[
            { n: 1, singulier: 'espèce', pluriel: 'espèces' },
            { n: 1280000, singulier: 'observation', pluriel: 'observations' },
          ]}
        />
      </p>,
    )
    const visible = [...container.querySelectorAll('[aria-hidden="true"]')].map((e) => e.textContent).join('')
    expect(visible).toBe('1 espèce · 1,2\u202fM observations')
    const lu = [...container.querySelectorAll('.sr-only')].map((e) => e.textContent).join(' ')
    expect(lu).toBe('1 espèce, 1\u202f280\u202f000 observations')
  })
})
