// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Bandeau de l'étiquette tactile (story backlog-smartphone-10, T3, AC4 à AC7, AC10, AN3).
 *
 * jsdom n'a ni mise en page ni zone sûre : la position réelle (bas du viewport, largeur, z-index
 * au-dessus du plein écran) est mesurée par l'E2E. Ici, le contrat : portail, contenu, sorties.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'

let chemin = '/territoire/com/80021'
vi.mock('next/navigation', () => ({ usePathname: () => chemin }))

import BandeauEtiquette, { VAR_HAUTEUR_BANDEAU } from '../BandeauEtiquette'
import { useEtiquetteTactileStore, type Etiquette } from '@/store/etiquetteTactileStore'
import { ATTR_RACINE_ETIQUETTE } from '@/hooks/useEtiquetteTactile'
import { ATTR_ACTION_ETIQUETTE, ATTR_ETIQUETTE_OUVERTE } from '@/lib/responsive/etiquetteTactile'

function etiquette(partiel: Partial<Etiquette> = {}): Etiquette {
  return {
    cle: 'g|Insectes',
    instance: 'g',
    valeur: 'Insectes',
    contenu: { color: '#ff0000', label: 'Insectes', value: 1234, unit: 'observation(s)' },
    action: { label: 'Filtrer sur Insectes', run: vi.fn() },
    voirFiltres: null,
    ancre: { x: 100, y: 100 },
    ...partiel,
  }
}

const ouvrir = (e: Etiquette) => act(() => useEtiquetteTactileStore.getState().ouvrir(e))
const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const bandeau = () => screen.queryByRole('dialog', { name: /^Étiquette : / })

/** Un toucher complet (pointerdown puis pointerup) à `(x, y)` → `(x2, y2)` sur `cible`. */
function toucher(cible: Element, depart: [number, number], arrivee: [number, number] = depart) {
  fireEvent.pointerDown(cible, { pointerId: 1, pointerType: 'touch', clientX: depart[0], clientY: depart[1] })
  fireEvent.pointerUp(cible, { pointerId: 1, pointerType: 'touch', clientX: arrivee[0], clientY: arrivee[1] })
}

describe('BandeauEtiquette', () => {
  beforeEach(() => {
    chemin = '/territoire/com/80021'
    useEtiquetteTactileStore.setState({ ouverte: null })
  })
  afterEach(() => document.documentElement.style.removeProperty(VAR_HAUTEUR_BANDEAU))

  it('fermé : rien d\'autre que la région live, vide', () => {
    render(<BandeauEtiquette />)
    expect(bandeau()).toBeNull()
    expect(document.querySelector('[aria-live="polite"]')!.textContent).toBe('')
  })

  it('AC7, ouvert : portail enfant de <body>, non modal, exclu des captures, focus non déplacé', () => {
    const { container } = render(<div><button type="button">avant</button><BandeauEtiquette /></div>)
    const avant = screen.getByRole('button', { name: 'avant' })
    avant.focus()
    ouvrir(etiquette())
    const d = bandeau()!
    expect(container.contains(d)).toBe(false)
    const racine = d.closest('[data-bandeau-etiquette]')!
    expect(racine.parentElement).toBe(document.body)
    expect(d).not.toHaveAttribute('aria-modal')
    expect(racine).toHaveAttribute('data-export-exclude')
    expect(racine).toHaveAttribute('data-no-focus-lock')
    expect(racine.className).toContain('z-10000')
    expect(document.activeElement).toBe(avant)
  })

  it('AC8 : l\'infobulle du graphique y est rendue, pastille de la couleur de l\'élément, sans pied « Cliquez »', () => {
    render(<BandeauEtiquette />)
    ouvrir(etiquette())
    const d = bandeau()!
    expect(d.textContent).toContain('Insectes')
    expect(d.textContent).not.toContain('Cliquez')
    const pastille = d.querySelector('span.rounded-full') as HTMLElement
    expect(pastille.style.backgroundColor).toBe('rgb(255, 0, 0)')
  })

  it('aria-live annonce libellé et valeur', () => {
    render(<BandeauEtiquette />)
    ouvrir(etiquette())
    expect(document.querySelector('[aria-live="polite"]')!.textContent).toBe('Insectes : 1\u202f234 observation(s)')
  })

  it('AC2 : le bouton ferme le bandeau puis rejoue le geste une fois', () => {
    const run = vi.fn(() => expect(ouverte()).toBeNull())
    render(<BandeauEtiquette />)
    ouvrir(etiquette({ action: { label: 'Filtrer sur Insectes', run } }))
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer sur Insectes' }))
    expect(run).toHaveBeenCalledTimes(1)
    expect(bandeau()).toBeNull()
  })

  it('story 11, étiquette de lecture : ni bouton d\'action, ni « Déjà filtré », seulement ×', () => {
    render(<BandeauEtiquette />)
    ouvrir(etiquette({ action: null, voirFiltres: null, lecture: true }))
    const d = bandeau()!
    expect(d.textContent).not.toContain('Déjà filtré')
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([expect.stringMatching(/^Fermer l'étiquette/)])
  })

  it('AC4, déjà filtré sans entonnoir : mention et coche, aucun bouton d\'action', () => {
    render(<BandeauEtiquette />)
    ouvrir(etiquette({ action: null }))
    const d = bandeau()!
    expect(d.textContent).toContain('Déjà filtré')
    expect(d.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    const boutons = Array.from(d.querySelectorAll('button')).map((b) => b.getAttribute('aria-label') ?? b.textContent)
    expect(boutons).toEqual(["Fermer l'étiquette Insectes"])
  })

  it('AC4, déjà filtré avec entonnoir : « Voir les filtres » ferme le bandeau et l\'appelle une fois', () => {
    const voir = vi.fn()
    render(<BandeauEtiquette />)
    ouvrir(etiquette({ action: null, voirFiltres: voir }))
    fireEvent.click(screen.getByRole('button', { name: 'Voir les filtres' }))
    expect(voir).toHaveBeenCalledTimes(1)
    expect(bandeau()).toBeNull()
  })

  it('AC6 : × ferme ; cible 44 × 44', () => {
    render(<BandeauEtiquette />)
    ouvrir(etiquette())
    const x = screen.getByRole('button', { name: "Fermer l'étiquette Insectes" })
    expect(x.className).toContain('min-w-11')
    expect(x.className).toContain('min-h-11')
    fireEvent.click(x)
    expect(bandeau()).toBeNull()
  })

  it('AC6 : Échap ferme le bandeau, et lui seul (l\'écouteur du plein écran ne la reçoit pas)', () => {
    const pleinEcran = vi.fn()
    document.addEventListener('keydown', pleinEcran)
    render(<BandeauEtiquette />)
    ouvrir(etiquette())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(bandeau()).toBeNull()
    expect(pleinEcran).not.toHaveBeenCalled()
    // Fermé, Échap revient au plein écran.
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(pleinEcran).toHaveBeenCalledTimes(1)
    document.removeEventListener('keydown', pleinEcran)
  })

  it('AC6, changement de route : fermé', () => {
    const { rerender } = render(<BandeauEtiquette />)
    ouvrir(etiquette())
    chemin = '/espece/61153'
    rerender(<BandeauEtiquette />)
    expect(bandeau()).toBeNull()
  })

  it('AC5 : toucher ailleurs ferme ; un défilement (> 8 px) ne ferme rien ; le bandeau et un graphique à étiquette ne ferment rien', () => {
    render(
      <div>
        <p data-testid="ailleurs">texte</p>
        <div {...{ [ATTR_RACINE_ETIQUETTE]: '' }} data-testid="graphique" />
        <BandeauEtiquette />
      </div>,
    )
    ouvrir(etiquette())
    toucher(screen.getByTestId('ailleurs'), [10, 10], [10, 40])
    expect(bandeau()).not.toBeNull()
    toucher(bandeau()!, [10, 10])
    expect(bandeau()).not.toBeNull()
    toucher(screen.getByTestId('graphique'), [10, 10])
    expect(bandeau()).not.toBeNull()
    toucher(screen.getByTestId('ailleurs'), [10, 10], [14, 13])
    expect(bandeau()).toBeNull()
  })

  it('AC10 / P3-4c, toucher dans la bande basse : bandeau en haut ; sinon en bas, hauteur publiée pour le Toaster', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      height: 150, width: 358, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect)
    const hauteurEcran = window.innerHeight
    render(<BandeauEtiquette />)
    ouvrir(etiquette({ ancre: { x: 50, y: 100 } }))
    let racine = bandeau()!.closest('[data-bandeau-etiquette]')!
    expect(racine).toHaveAttribute('data-position', 'bas')
    expect(document.documentElement.style.getPropertyValue(VAR_HAUTEUR_BANDEAU)).toBe('150px')

    ouvrir(etiquette({ cle: 'g|Oiseaux', valeur: 'Oiseaux', ancre: { x: 50, y: hauteurEcran - 60 } }))
    racine = bandeau()!.closest('[data-bandeau-etiquette]')!
    expect(racine).toHaveAttribute('data-position', 'haut')
    expect(document.documentElement.style.getPropertyValue(VAR_HAUTEUR_BANDEAU)).toBe('')

    act(() => useEtiquetteTactileStore.getState().fermer())
    expect(document.documentElement.style.getPropertyValue(VAR_HAUTEUR_BANDEAU)).toBe('')
    rect.mockRestore()
  })
})

// Story `backlog-visites-11-telephone-bandeau` (D11-2) : le bandeau publie un fait neutre, sans rien
// savoir de qui le lit (la feuille d'une visite guidée s'y replie).
describe('BandeauEtiquette, le fait publié', () => {
  const racine = document.documentElement
  beforeEach(() => {
    chemin = '/territoire/com/80021'
    useEtiquetteTactileStore.setState({ ouverte: null })
  })
  afterEach(() => {
    racine.style.removeProperty(VAR_HAUTEUR_BANDEAU)
    racine.removeAttribute(ATTR_ETIQUETTE_OUVERTE)
  })

  it('ouvert : la position du bandeau sur <html> ; fermé : plus rien', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      height: 150, width: 358, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect)
    render(<BandeauEtiquette />)
    expect(racine).not.toHaveAttribute(ATTR_ETIQUETTE_OUVERTE)
    ouvrir(etiquette({ ancre: { x: 50, y: 100 } }))
    expect(racine).toHaveAttribute(ATTR_ETIQUETTE_OUVERTE, 'bas')
    ouvrir(etiquette({ cle: 'g|Oiseaux', valeur: 'Oiseaux', ancre: { x: 50, y: window.innerHeight - 60 } }))
    expect(racine).toHaveAttribute(ATTR_ETIQUETTE_OUVERTE, 'haut')
    act(() => useEtiquetteTactileStore.getState().fermer())
    expect(racine).not.toHaveAttribute(ATTR_ETIQUETTE_OUVERTE)
    rect.mockRestore()
  })

  it('le bouton qui rejoue le geste porte son marqueur ; « Voir les filtres » et × ne le portent pas', () => {
    render(<BandeauEtiquette />)
    ouvrir(etiquette())
    expect(screen.getByRole('button', { name: 'Filtrer sur Insectes' })).toHaveAttribute(ATTR_ACTION_ETIQUETTE)
    expect(document.querySelectorAll(`[${ATTR_ACTION_ETIQUETTE}]`)).toHaveLength(1)
    ouvrir(etiquette({ cle: 'g|Oiseaux', action: null, voirFiltres: vi.fn() }))
    expect(document.querySelectorAll(`[${ATTR_ACTION_ETIQUETTE}]`)).toHaveLength(0)
  })

  it('changement de route, démontage : aucun fait résiduel', () => {
    const { rerender, unmount } = render(<BandeauEtiquette />)
    ouvrir(etiquette())
    chemin = '/espece/61153'
    rerender(<BandeauEtiquette />)
    expect(racine).not.toHaveAttribute(ATTR_ETIQUETTE_OUVERTE)
    ouvrir(etiquette())
    expect(racine).toHaveAttribute(ATTR_ETIQUETTE_OUVERTE)
    unmount()
    expect(racine).not.toHaveAttribute(ATTR_ETIQUETTE_OUVERTE)
    expect(racine.style.getPropertyValue(VAR_HAUTEUR_BANDEAU)).toBe('')
  })
})

/**
 * Monté dans le layout RACINE : un premier rendu client différent du rendu serveur fait échouer
 * l'hydratation de TOUTES les pages (React #418), et React jette le HTML serveur pour tout
 * reconstruire côté client (écran vide tant que ce rendu n'a pas abouti, constaté sur
 * `/admin/change-password` d'une instance neuve). Le serveur ne rend rien : le premier rendu
 * client non plus, le portail vient après.
 */
describe('BandeauEtiquette, hydratation', () => {
  beforeEach(() => useEtiquetteTactileStore.setState({ ouverte: null }))

  it('le rendu serveur est vide', () => {
    expect(renderToString(<BandeauEtiquette />)).toBe('')
  })

  it('hydrate le HTML serveur sans écart, puis monte la région live', async () => {
    const conteneur = document.createElement('div')
    conteneur.innerHTML = '<p>page</p>'
    document.body.appendChild(conteneur)
    const ecarts = vi.fn()
    let racine: ReturnType<typeof hydrateRoot> | undefined
    await act(async () => {
      racine = hydrateRoot(conteneur, <><p>page</p><BandeauEtiquette /></>, { onRecoverableError: ecarts })
    })
    expect(ecarts).not.toHaveBeenCalled()
    expect(document.querySelector('[aria-live="polite"]')).not.toBeNull()
    act(() => racine!.unmount())
    conteneur.remove()
  })
})
