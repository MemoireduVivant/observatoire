// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-8 : l'entonnoir OBÉIT AU GESTE (R-1, D8-4, AC5, AC6, AC7).
 *
 * Doigt : calque Filtres dans la stat ; souris : survol inchangé, le clic ne fait rien de neuf ;
 * clavier : popover épinglé, Échap le referme. Sans hôte : le doigt épingle (jamais un mort).
 */
import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { FilterCountBadgeView, type FilterDetail } from '../FilterCountBadge'
import { StatCalqueHote } from '../visu/StatCalqueHote'

const DETAILS: FilterDetail[] = [
  { filterKey: 'geographic', label: 'Lieu', display: 'Abbeville' },
  { filterKey: 'annee', label: 'Période', display: 'Depuis 2000' },
]
const PASTILLE = 'button[aria-label^="Filtres actifs"]'

function toucher(el: Element, pointerType: 'touch' | 'mouse' | 'pen' = 'touch') {
  act(() => {
    fireEvent.pointerDown(el, { pointerType })
    fireEvent.click(el)
  })
}

function DansUneStat({ onRemove = vi.fn(), details = DETAILS }: { onRemove?: (k: string) => void; details?: FilterDetail[] }) {
  return (
    <StatCalqueHote data-testid="hote">
      <h3>Phénologie</h3>
      <FilterCountBadgeView details={details} onRemove={onRemove} onClearAll={vi.fn()} />
    </StatCalqueHote>
  )
}

describe('la pastille est un vrai bouton (D8-4)', () => {
  it('button nommé « Filtres actifs : n », aria-expanded faux au repos, cible groupée 24 px', () => {
    const { container } = render(<DansUneStat />)
    const p = container.querySelector(PASTILLE) as HTMLButtonElement
    expect(p.tagName).toBe('BUTTON')
    expect(p.getAttribute('aria-label')).toBe('Filtres actifs : 2')
    expect(p.textContent).toContain('2')
    expect(p.getAttribute('aria-expanded')).toBe('false')
    expect(p.className).toContain('min-w-6')
    expect(p.className).toContain('min-h-6')
  })
})

describe('au doigt : le calque Filtres (AC5)', () => {
  for (const pointerType of ['touch', 'pen'] as const) {
    it(`${pointerType} : ouvre le calque DANS la stat, sans popover en même temps`, () => {
      const { container } = render(<DansUneStat />)
      const p = container.querySelector(PASTILLE)!
      toucher(p, pointerType)
      const dlg = screen.getByRole('dialog', { name: 'Filtres' })
      expect(screen.getByTestId('hote').contains(dlg)).toBe(true)
      expect(p.getAttribute('aria-expanded')).toBe('true')
      expect(p.getAttribute('aria-controls')).toBe(dlg.id)
      // Une seule liste : aucun popover (donc aucun ✕ homonyme) pendant le calque.
      expect(container.querySelector('.w-\\[280px\\]')).toBeNull()
      expect(screen.getAllByRole('button', { name: 'Supprimer le filtre Lieu' })).toHaveLength(1)
    })
  }

  it('lignes « {filtre} : {valeur} », ✕ de 44 px, « Tout effacer » présent', () => {
    const { container } = render(<DansUneStat />)
    toucher(container.querySelector(PASTILLE)!)
    const dlg = screen.getByRole('dialog')
    expect(dlg.textContent).toContain('Lieu : Abbeville')
    const croix = screen.getByRole('button', { name: 'Supprimer le filtre Lieu' })
    expect(croix.className).toContain('h-11')
    expect(croix.className).toContain('w-11')
    expect(screen.getByRole('button', { name: 'Effacer tous les filtres de la page' })).toBeInTheDocument()
  })

  it('au doigt, le focus va au conteneur du calque : ni le X, ni une croix cerclée', () => {
    const { container } = render(<DansUneStat />)
    toucher(container.querySelector(PASTILLE)!)
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
  })

  it('un second toucher sur la pastille ferme', () => {
    const { container } = render(<DansUneStat />)
    const p = container.querySelector(PASTILLE)!
    toucher(p)
    toucher(p)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(p.getAttribute('aria-expanded')).toBe('false')
  })

  it('retirer un filtre depuis le calque appelle le même onRemove', () => {
    const onRemove = vi.fn()
    const { container } = render(<DansUneStat onRemove={onRemove} />)
    toucher(container.querySelector(PASTILLE)!)
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le filtre Période' }))
    expect(onRemove).toHaveBeenCalledWith('annee')
  })

  it('le dernier filtre retiré ferme le calque et retire le plancher de l\'hôte', () => {
    function Controle() {
      const [d, setD] = useState<FilterDetail[]>([DETAILS[0]])
      return <DansUneStat details={d} onRemove={() => setD([])} />
    }
    const { container } = render(<Controle />)
    toucher(container.querySelector(PASTILLE)!)
    expect(screen.getByTestId('hote').hasAttribute('data-overlay-open')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le filtre Lieu' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('hote').hasAttribute('data-overlay-open')).toBe(false)
  })
})

describe('à la souris : rien de neuf (AC6, R-1)', () => {
  it('le clic souris n\'ouvre aucun calque et n\'épingle rien ; le survol reste armé', () => {
    const { container } = render(<DansUneStat />)
    const p = container.querySelector(PASTILLE)!
    toucher(p, 'mouse')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(p.getAttribute('aria-expanded')).toBe('false')
    const popover = container.querySelector('.w-\\[280px\\]')!.parentElement!
    expect(popover.className).toContain('group-hover/badge:opacity-100')
    expect(popover.className).toContain('opacity-0')
  })

  it('après un toucher, le survol n\'est réarmé que par une vraie souris', () => {
    const { container } = render(<DansUneStat />)
    const p = container.querySelector(PASTILLE)!
    toucher(p)
    toucher(p) // referme le calque
    const popover = () => container.querySelector('.w-\\[280px\\]')!.parentElement!
    expect(popover().className).not.toContain('group-hover/badge:opacity-100')
    fireEvent.pointerEnter(p, { pointerType: 'mouse' })
    expect(popover().className).toContain('group-hover/badge:opacity-100')
  })
})

describe('au clavier : popover épinglé (AC6, D8-4)', () => {
  it('Entrée (clic sans pointerdown) épingle, Échap referme et rend le focus à la pastille', () => {
    const { container } = render(<DansUneStat />)
    const p = container.querySelector(PASTILLE) as HTMLButtonElement
    p.focus()
    fireEvent.click(p)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(p.getAttribute('aria-expanded')).toBe('true')
    const popover = container.querySelector('.w-\\[280px\\]')!.parentElement!
    expect(popover.className).toContain('opacity-100')
    expect(popover.className).toContain('pointer-events-auto')
    expect(popover.className).not.toContain('opacity-0')
    fireEvent.keyDown(p, { key: 'Escape' })
    expect(p.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(p)
  })
})

describe('sans hôte de calque : jamais un entonnoir mort (AC7)', () => {
  it('le doigt épingle le popover', () => {
    const { container } = render(<FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} />)
    const p = container.querySelector(PASTILLE)!
    toucher(p)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(p.getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelector('.w-\\[280px\\]')!.parentElement!.className).toContain('opacity-100')
  })
})

describe('deux entonnoirs dans une même stat (carte de fiche : FicheChipBadge vide + slot)', () => {
  it('l\'entonnoir vide ne referme pas le calque ouvert par l\'autre', () => {
    render(
      <StatCalqueHote data-testid="hote">
        <FilterCountBadgeView details={[]} onRemove={vi.fn()} />
        <FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} />
      </StatCalqueHote>,
    )
    toucher(document.querySelector(PASTILLE)!)
    expect(screen.getByRole('dialog', { name: 'Filtres' })).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })
})

/**
 * Story backlog-smartphone-10 (F4, AC4) : « Voir les filtres » d'une étiquette tactile joint la
 * pastille par le DOM de la stat et lui demande d'ouvrir ses filtres.
 */
describe('smartphone-10 · la pastille répond à « Voir les filtres »', () => {
  it('dans une stat hôte : ouvre le calque Filtres (jamais une fermeture, même redemandé)', async () => {
    const { ouvreurEntonnoirDeLaStat } = await import('../visu/entonnoirDeLaStat')
    const { container } = render(<DansUneStat />)
    const h3 = container.querySelector('h3')!
    const voir = ouvreurEntonnoirDeLaStat(h3)
    expect(voir).toBeTypeOf('function')
    act(() => voir!())
    const dlg = screen.getByRole('dialog', { name: 'Filtres' })
    expect(screen.getByTestId('hote').contains(dlg)).toBe(true)
    expect(container.querySelector(PASTILLE)!.getAttribute('aria-expanded')).toBe('true')
    act(() => voir!())
    expect(screen.getByRole('dialog', { name: 'Filtres' })).toBeInTheDocument()
  })

  it('sans filtre actif, ou hors de toute stat : aucun ouvreur (jamais un bouton mort)', async () => {
    const { ouvreurEntonnoirDeLaStat } = await import('../visu/entonnoirDeLaStat')
    const { container } = render(<DansUneStat details={[]} />)
    expect(ouvreurEntonnoirDeLaStat(container.querySelector('h3'))).toBeNull()
    expect(ouvreurEntonnoirDeLaStat(document.body)).toBeNull()
  })

  it('sans hôte de calque : la demande épingle le popover', async () => {
    const { EVT_OUVRIR_FILTRES_STAT } = await import('../visu/entonnoirDeLaStat')
    const { container } = render(<FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} />)
    const p = container.querySelector(PASTILLE)!
    act(() => { p.dispatchEvent(new CustomEvent(EVT_OUVRIR_FILTRES_STAT)) })
    expect(p.getAttribute('aria-expanded')).toBe('true')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
