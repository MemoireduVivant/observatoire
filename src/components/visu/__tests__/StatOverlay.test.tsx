// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Calque de stat (story backlog-smartphone-8) : le composant `StatOverlay` (AC1, AC8), l'hôte
 * `StatCalqueHote` (P7-1, P7-3, P7-4) et le prédicat pur de fermeture (AC3).
 */
import React from 'react'
import { createPortal } from 'react-dom'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import StatOverlay from '../StatOverlay'
import { StatCalqueHote, useStatCalqueHote, type ContenuCalque } from '../StatCalqueHote'
import { relacheFermeLeCalque, SEUIL_DEFILEMENT_PX } from '../fermetureCalque'
import { isExcludedFromExportCapture } from '@/utils/exportCaptureFilter'

describe('relacheFermeLeCalque (P7-4)', () => {
  const A = { nom: 'A' }
  const B = { nom: 'B' }
  const ici = { x: 100, y: 100 }

  it('toucher bref dans une autre stat : ferme', () => {
    expect(relacheFermeLeCalque({ depart: ici, arrivee: ici, hoteTouche: B, hotePropre: A })).toBe(true)
  })
  it('toucher dans la même stat : reste ouvert', () => {
    expect(relacheFermeLeCalque({ depart: ici, arrivee: ici, hoteTouche: A, hotePropre: A })).toBe(false)
  })
  it('toucher le fond de page : reste ouvert', () => {
    expect(relacheFermeLeCalque({ depart: ici, arrivee: ici, hoteTouche: null, hotePropre: A })).toBe(false)
  })
  it('défilement (déplacement > 8 px) dans une autre stat : reste ouvert', () => {
    const arrivee = { x: 100, y: 100 + SEUIL_DEFILEMENT_PX + 1 }
    expect(relacheFermeLeCalque({ depart: ici, arrivee, hoteTouche: B, hotePropre: A })).toBe(false)
  })
  it('petit tremblement (≤ 8 px) dans une autre stat : ferme', () => {
    const arrivee = { x: 105, y: 106 }
    expect(relacheFermeLeCalque({ depart: ici, arrivee, hoteTouche: B, hotePropre: A })).toBe(true)
  })
})

describe('StatOverlay (AC1, AC8)', () => {
  function Ouvert(props: Partial<React.ComponentProps<typeof StatOverlay>>) {
    return (
      <div className="relative">
        <StatOverlay panneau="Infos" titreStat="Phénologie" etiquetteFermer="Fermer les infos" onFermer={vi.fn()} declencheur={null} {...props}>
          <p>Contenu</p>
          <button type="button">Action</button>
        </StatOverlay>
      </div>
    )
  }

  it('dialogue NON modal, nommé « {panneau} : {titre} », exclu du PNG', () => {
    render(<Ouvert />)
    const dlg = screen.getByRole('dialog', { name: 'Infos : Phénologie' })
    expect(dlg.hasAttribute('aria-modal')).toBe(false)
    expect(dlg.getAttribute('tabindex')).toBe('-1')
    expect(dlg.className).toContain('absolute')
    expect(dlg.className).toContain('inset-0')
    expect(isExcludedFromExportCapture(dlg)).toBe(true)
  })

  it('le corps défile seul, sans chaîner le défilement à la page', () => {
    render(<Ouvert />)
    const corps = screen.getByText('Contenu').parentElement!
    expect(corps.className).toContain('overflow-auto')
    expect(corps.className).toContain('overscroll-contain')
    expect(corps.className).toContain('min-h-0')
  })

  it('X de 44 px nommé par ce qu\'il ferme, qui appelle onFermer', () => {
    const onFermer = vi.fn()
    render(<Ouvert onFermer={onFermer} />)
    const x = screen.getByRole('button', { name: 'Fermer les infos' })
    expect(x.className).toContain('h-11')
    expect(x.className).toContain('w-11')
    fireEvent.click(x)
    expect(onFermer).toHaveBeenCalledTimes(1)
  })

  it('focus initial : le conteneur pour un contenu à lire', () => {
    render(<Ouvert />)
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
  })

  it('focus initial, menu ouvert AU CLAVIER : le premier contrôle du CORPS (jamais le X)', () => {
    const declencheur = document.createElement('button')
    document.body.appendChild(declencheur)
    declencheur.focus()
    // jsdom ignore la modalité : `:focus-visible` y est toujours faux. On simule celle du clavier.
    // Espion plutôt qu'affectation : depuis les types du DOM de TypeScript 6.0, `Element.matches`
    // a des surcharges en prédicat de type, qu'une fonction `(sel: string) => boolean` ne
    // satisfait plus ; `mockImplementation` vise la dernière, `(selectors: string) => boolean`.
    const matchesNatif = declencheur.matches.bind(declencheur)
    vi.spyOn(declencheur, 'matches').mockImplementation((sel) => sel === ':focus-visible' || matchesNatif(sel))
    render(<Ouvert focusInitial="premier-controle" declencheur={declencheur} />)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Action' }))
    declencheur.remove()
  })

  it('focus initial, menu ouvert au DOIGT (déclencheur sans focus) : le conteneur, sans anneau', () => {
    const declencheur = document.createElement('button')
    document.body.appendChild(declencheur)
    render(<Ouvert focusInitial="premier-controle" declencheur={declencheur} />)
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    declencheur.remove()
  })

  it('à la fermeture, le focus revient au déclencheur', () => {
    const declencheur = document.createElement('button')
    document.body.appendChild(declencheur)
    const { rerender } = render(<Ouvert declencheur={declencheur} />)
    rerender(<div />)
    expect(document.activeElement).toBe(declencheur)
    declencheur.remove()
  })

  it('le focus n\'est PAS repris si le visiteur l\'a déjà porté ailleurs', () => {
    const declencheur = document.createElement('button')
    const ailleurs = document.createElement('button')
    document.body.append(declencheur, ailleurs)
    const { rerender } = render(<Ouvert declencheur={declencheur} />)
    ailleurs.focus()
    rerender(<div />)
    expect(document.activeElement).toBe(ailleurs)
    declencheur.remove(); ailleurs.remove()
  })
})

/** Ouvreur minimal : un bouton qui bascule un contenu et le rend par portail dans la zone. */
function Ouvreur({ contenu }: { contenu: ContenuCalque }) {
  const hote = useStatCalqueHote()!
  return (
    <>
      <button type="button" onClick={(e) => hote.basculer(contenu, e.currentTarget)}>{`ouvrir-${contenu}`}</button>
      {hote.zone && hote.etat?.contenu === contenu && createPortal(
        <StatOverlay panneau={contenu} etiquetteFermer={`Fermer ${contenu}`} onFermer={hote.fermer} declencheur={hote.etat.declencheur}>
          <p>{`corps-${contenu}`}</p>
        </StatOverlay>,
        hote.zone,
      )}
    </>
  )
}

function DeuxStats() {
  return (
    <div>
      <StatCalqueHote data-testid="stat-a">
        <h3>Titre A</h3>
        <Ouvreur contenu="infos" />
        <Ouvreur contenu="actions" />
      </StatCalqueHote>
      <StatCalqueHote data-testid="stat-b">
        <button type="button">bouton-b</button>
      </StatCalqueHote>
      <p>fond de page</p>
    </div>
  )
}

function toucher(el: Element, depart = { x: 10, y: 10 }, arrivee = depart) {
  act(() => {
    fireEvent.pointerDown(el, { clientX: depart.x, clientY: depart.y, pointerType: 'touch' })
    fireEvent.pointerUp(el, { clientX: arrivee.x, clientY: arrivee.y, pointerType: 'touch' })
  })
}

describe('StatCalqueHote (P7-1, P7-3, P7-4)', () => {
  it('un seul calque par stat : ouvrir Actions remplace Infos', () => {
    render(<DeuxStats />)
    const a = screen.getByTestId('stat-a')
    fireEvent.click(screen.getByText('ouvrir-infos'))
    fireEvent.click(screen.getByText('ouvrir-actions'))
    const dlgs = a.querySelectorAll('[role="dialog"]')
    expect(dlgs).toHaveLength(1)
    expect(screen.getByText('corps-actions')).toBeInTheDocument()
    expect(screen.queryByText('corps-infos')).toBeNull()
  })

  it('re-toucher le bouton d\'origine ferme ; X ferme', () => {
    render(<DeuxStats />)
    fireEvent.click(screen.getByText('ouvrir-infos'))
    fireEvent.click(screen.getByText('ouvrir-infos'))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByText('ouvrir-infos'))
    fireEvent.click(screen.getByRole('button', { name: 'Fermer infos' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Échap ferme', () => {
    render(<DeuxStats />)
    fireEvent.click(screen.getByText('ouvrir-infos'))
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }) })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('plancher posé à l\'ouverture seulement (data-overlay-open + min-h-60)', () => {
    render(<DeuxStats />)
    const a = screen.getByTestId('stat-a')
    expect(a.hasAttribute('data-overlay-open')).toBe(false)
    expect(a.className).toContain('data-overlay-open:min-h-60')
    fireEvent.click(screen.getByText('ouvrir-infos'))
    expect(a.hasAttribute('data-overlay-open')).toBe(true)
    fireEvent.click(screen.getByText('ouvrir-infos'))
    expect(a.hasAttribute('data-overlay-open')).toBe(false)
  })

  it('toucher la même stat (son titre) ou le fond de page : reste ouvert', () => {
    render(<DeuxStats />)
    fireEvent.click(screen.getByText('ouvrir-infos'))
    toucher(screen.getByText('Titre A'))
    toucher(screen.getByText('fond de page'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('toucher bref dans une autre stat : ferme, sans annuler le geste', () => {
    render(<DeuxStats />)
    fireEvent.click(screen.getByText('ouvrir-infos'))
    const b = screen.getByText('bouton-b')
    let annule = true
    act(() => {
      fireEvent.pointerDown(b, { clientX: 5, clientY: 5, pointerType: 'touch' })
      annule = !fireEvent.pointerUp(b, { clientX: 5, clientY: 5, pointerType: 'touch' })
    })
    expect(annule).toBe(false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('défiler en partant d\'une autre stat : reste ouvert', () => {
    render(<DeuxStats />)
    fireEvent.click(screen.getByText('ouvrir-infos'))
    toucher(screen.getByText('bouton-b'), { x: 10, y: 10 }, { x: 10, y: 80 })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('StatOverlay : déclencheur dans la zone (P7-4, re-toucher possible)', () => {
  function rect(top: number, bottom: number) {
    return { top, bottom, left: 0, right: 300, width: 300, height: bottom - top, x: 0, y: top, toJSON: () => ({}) } as DOMRect
  }

  it('se pose SOUS le déclencheur quand celui-ci vit dans la zone', () => {
    const zone = document.createElement('div')
    const declencheur = document.createElement('button')
    zone.appendChild(declencheur)
    document.body.appendChild(zone)
    Object.defineProperty(zone, 'clientHeight', { value: 240 })
    zone.getBoundingClientRect = () => rect(100, 340)
    declencheur.getBoundingClientRect = () => rect(112, 136)
    // Par portail, comme en production : un `render({ container })` viderait la zone.
    render(createPortal(
      <StatOverlay panneau="Filtres" etiquetteFermer="Fermer les filtres" onFermer={vi.fn()} declencheur={declencheur}>
        <p>x</p>
      </StatOverlay>,
      zone,
    ))
    // 136 − 100 + 8 = 44 px : la pastille reste au-dessus, touchable.
    expect(screen.getByRole('dialog').style.top).toBe('44px')
    zone.remove()
  })

  it('déclencheur hors de la zone (en-tête de carte) : couvre toute la zone', () => {
    const zone = document.createElement('div')
    const declencheur = document.createElement('button')
    document.body.append(declencheur, zone)
    render(createPortal(
      <StatOverlay panneau="Infos" etiquetteFermer="Fermer les infos" onFermer={vi.fn()} declencheur={declencheur}>
        <p>x</p>
      </StatOverlay>,
      zone,
    ))
    expect(screen.getByRole('dialog').style.top).toBe('')
    zone.remove(); declencheur.remove()
  })
})
