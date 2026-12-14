// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-5-contenant-bandeau` : le sommaire du bandeau latéral (AC9), le branchement
 * partagé de la liste (D5-6) et le bouton flottant retiré en `lateral` (AC10).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import { deriverDispositif, PRESENTATION_PAR_DEFAUT, type Bloc } from '@/lib/layoutMonde'
import { entreesDuSommaire, segmentsDeLaSurface, type EntreeSommaire } from '@/lib/charts/composerAffichage'
import type { AccordeonPage } from '@/hooks/useAccordeonSections'
import type { Gabarit } from '@/hooks/useGabarit'

let gabaritCourant: Gabarit | null = 'large'
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))

import SectionTOC from '../SectionTOC'
import SommaireDuBandeau from '../SommaireDuBandeau'
import ListeSommaire from '../ListeSommaire'
import { brancherAccordeon, couranteDuSommaire, sommaireRendu } from '../sommaireBranche'

const BLOCS: Bloc[] = [
  { type: 'section', id: 'sec-vivant01', titre: 'Ce qui vit ici', blocs: [{ type: 'stat', cle: 'groupes' }] },
  { type: 'section', id: 'sec-temps001', titre: 'Au fil des années', blocs: [{ type: 'stat', cle: 'annuel' }] },
]
const CATALOGUE = ['groupes', 'annuel']
const entrees = (allumees: readonly string[] = CATALOGUE): readonly EntreeSommaire[] =>
  entreesDuSommaire(segmentsDeLaSurface<string>(BLOCS, new Set(CATALOGUE)), {
    allumees: new Set(allumees),
    pilotables: new Set(CATALOGUE),
    libelle: (k) => `Nom de ${k}`,
  })
const dispositif = (disposition: 'classique' | 'lateral') =>
  deriverDispositif({ blocs: BLOCS, presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, disposition } })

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

describe('sommaireBranche (D5-6)', () => {
  it('sommaireRendu : au moins une section et une entrée', () => {
    expect(sommaireRendu(undefined)).toBe(false)
    expect(sommaireRendu({ dispositif: dispositif('lateral'), sections: [] })).toBe(false)
    expect(sommaireRendu({ dispositif: deriverDispositif({ blocs: [{ type: 'stat', cle: 'groupes' }] }), sections: entrees() })).toBe(false)
    expect(sommaireRendu({ dispositif: dispositif('lateral'), sections: entrees() })).toBe(true)
  })

  it('couranteDuSommaire : l’ouverte en accordéon actif, sinon l’observée', () => {
    expect(couranteDuSommaire(accordeonFactice(), 'sec-temps001')).toBe('sec-vivant01')
    expect(couranteDuSommaire(accordeonFactice({ actif: false }), 'sec-temps001')).toBe('sec-temps001')
    expect(couranteDuSommaire(undefined, null)).toBeNull()
  })

  it('brancherAccordeon : nœuds et interrupteur seulement quand la règle les donne', () => {
    const a = accordeonFactice()
    expect(brancherAccordeon(a, 'sec-vivant01')).toEqual({ accordeon: { ouverte: 'sec-vivant01' }, interrupteur: { uneALaFois: true, onBasculer: a.basculerInterrupteur } })
    expect(brancherAccordeon(accordeonFactice({ actif: false, interrupteur: false }), null)).toEqual({ accordeon: undefined, interrupteur: undefined })
    expect(brancherAccordeon(undefined, null)).toEqual({ accordeon: undefined, interrupteur: undefined })
  })
})

describe('le sommaire du bandeau latéral (AC9)', () => {
  it('la liste, ses pilules, sans description, l’interrupteur et les nœuds de l’accordéon', () => {
    const onBasculer = vi.fn()
    render(<SommaireDuBandeau sommaire={{ dispositif: dispositif('lateral'), sections: entrees(), onBasculer, accordeon: accordeonFactice() }} />)
    expect(screen.getAllByRole('navigation', { name: 'Sections de la page' })).toHaveLength(1)
    expect(screen.getByRole('switch', { name: /Une à la fois/ }).getAttribute('aria-checked')).toBe('true')
    const ouverte = screen.getAllByTestId('section-toc-entry').find((e) => e.getAttribute('data-section-id') === 'sec-vivant01')!
    expect(ouverte.getAttribute('aria-expanded')).toBe('true')
    expect(ouverte.getAttribute('aria-current')).toBe('true')
    // Pilules toujours en `lateral` (`reglagesSommaireLus`), aucune description.
    expect(screen.getAllByTestId('sommaire-pilule').length).toBeGreaterThan(0)
    fireEvent.click(screen.getAllByTestId('sommaire-pilule')[0])
    expect(onBasculer).toHaveBeenCalled()
  })

  it('choisir une entrée en accordéon actif ouvre la section, sans rien fermer', () => {
    const accordeon = accordeonFactice()
    render(<SommaireDuBandeau sommaire={{ dispositif: dispositif('lateral'), sections: entrees(), accordeon }} />)
    const suivante = screen.getAllByTestId('section-toc-entry').find((e) => e.getAttribute('data-section-id') === 'sec-temps001')!
    fireEvent.click(suivante)
    expect(accordeon.ouvrirParGeste).toHaveBeenCalledWith('sec-temps001')
  })

  it('hors accordéon (« Toutes ») : la page saute à la section et le focus va sur son en-tête', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    document.body.insertAdjacentHTML(
      'beforeend',
      '<section data-section="sec-temps001"><div data-section-entete="sec-temps001"><h2>Au fil des années</h2></div></section>',
    )
    render(<SommaireDuBandeau sommaire={{ dispositif: dispositif('lateral'), sections: entrees(), accordeon: accordeonFactice({ actif: false }) }} />)
    const entree = screen.getAllByTestId('section-toc-entry').find((e) => e.getAttribute('data-section-id') === 'sec-temps001')!
    fireEvent.click(entree)
    expect(scrollIntoView).toHaveBeenCalled()
    expect((document.activeElement as HTMLElement | null)?.getAttribute('data-section-entete')).toBe('sec-temps001')
  })

  it('sans section au monde : rien (l’encart Statistiques reste dans la page)', () => {
    const { container } = render(
      <SommaireDuBandeau sommaire={{ dispositif: deriverDispositif({ blocs: [{ type: 'stat', cle: 'groupes' }] }), sections: [] }} />,
    )
    expect(container.innerHTML).toBe('')
  })
})

describe('le « Tout effacer » de section dans l’arbre du bandeau latéral (correctif D-S37, AC12 bis)', () => {
  const noeud = (id: string) => screen.getAllByTestId('section-toc-entry').find((e) => e.getAttribute('data-section-id') === id)!.closest('li')!

  it('présent seulement pour une section qui a une pilule active, nom distinct, jamais dans un bouton', () => {
    render(<SommaireDuBandeau sommaire={{ dispositif: dispositif('lateral'), sections: entrees(['groupes']), onBasculer: vi.fn(), accordeon: accordeonFactice() }} onToutEffacer={vi.fn()} />)
    const boutons = screen.getAllByRole('button', { name: /^Tout effacer/ })
    expect(boutons).toHaveLength(1)
    expect(boutons[0].getAttribute('aria-label')).toBe('Tout effacer les statistiques de la section Ce qui vit ici')
    expect(noeud('sec-vivant01').contains(boutons[0])).toBe(true)
    expect(boutons[0].parentElement!.closest('button')).toBeNull()
    expect(boutons[0].textContent).toBe('Tout effacer')
  })

  it('deux sections actives : deux liens, deux noms distincts', () => {
    render(<SommaireDuBandeau sommaire={{ dispositif: dispositif('lateral'), sections: entrees(), onBasculer: vi.fn() }} onToutEffacer={vi.fn()} />)
    const noms = screen.getAllByRole('button', { name: /^Tout effacer/ }).map((b) => b.getAttribute('aria-label'))
    expect(noms).toEqual(['Tout effacer les statistiques de la section Ce qui vit ici', 'Tout effacer les statistiques de la section Au fil des années'])
  })

  it('le rappel reçoit les clés de la section, puis le focus va sur sa première pilule', () => {
    const onToutEffacer = vi.fn()
    render(<SommaireDuBandeau sommaire={{ dispositif: dispositif('lateral'), sections: entrees(), onBasculer: vi.fn() }} onToutEffacer={onToutEffacer} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer les statistiques de la section Au fil des années' }))
    expect(onToutEffacer).toHaveBeenCalledTimes(1)
    expect(onToutEffacer).toHaveBeenCalledWith(['annuel'])
    const premiere = noeud('sec-temps001').querySelector('[data-testid="sommaire-pilule"]')
    expect(document.activeElement).toBe(premiere)
  })

  it('aucune pilule active, ou aucune pilule (?lock=1) : pas de lien', () => {
    render(<SommaireDuBandeau sommaire={{ dispositif: dispositif('lateral'), sections: entrees([]), onBasculer: vi.fn() }} onToutEffacer={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /^Tout effacer/ })).toBeNull()
    cleanup()
    const verrouillees = entreesDuSommaire(segmentsDeLaSurface<string>(BLOCS, new Set(CATALOGUE)), { allumees: new Set(CATALOGUE), pilotables: new Set(), libelle: (k) => k })
    render(<SommaireDuBandeau sommaire={{ dispositif: dispositif('lateral'), sections: verrouillees, onBasculer: vi.fn() }} onToutEffacer={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /^Tout effacer/ })).toBeNull()
  })

  it('la liste sans le rappel (panneau, menu) : aucun lien, structure de l’entrée inchangée', () => {
    render(<ListeSommaire sections={entrees()} courante={null} description={false} onBasculer={vi.fn()} onChoisir={vi.fn()} idBase="t" />)
    expect(screen.queryByRole('button', { name: /^Tout effacer/ })).toBeNull()
    expect(noeud('sec-vivant01').firstElementChild!.getAttribute('data-testid')).toBe('section-toc-entry')
  })
})

describe('le bouton flottant retiré en lateral (AC10, D5-7)', () => {
  it('boutonFlottant faux : ni bouton, ni réserve, ni data-sommaire-flottant ; l’observateur reste', () => {
    render(<SectionTOC dispositif={dispositif('lateral')} sections={entrees()} boutonFlottant={false} />)
    expect(document.querySelector('[data-testid="section-toc-trigger"]')).toBeNull()
    expect(document.querySelector('[data-sommaire-reserve]')).toBeNull()
    expect(document.querySelector('[data-sommaire-flottant]')).toBeNull()
    expect(io!.instances.length).toBe(1)
  })

  it('défaut (classique) : bouton et réserve inchangés', () => {
    render(<SectionTOC dispositif={dispositif('classique')} sections={entrees()} />)
    expect(document.querySelector('[data-testid="section-toc-trigger"]')).not.toBeNull()
    expect(document.querySelector('[data-sommaire-reserve]')).not.toBeNull()
  })
})
