// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-13` (partie C) : réordonner au clavier dans une
 * `SortableToggleList`. dnd-kit RÉEL ici (aucun mock) : en jsdom les rectangles sont nuls et le
 * glisser au clavier ne bouge pas, donc ce fichier prouve ce qui se lit sans géométrie (consignes
 * et annonces en français, AC18) et le bornage à la section sur un contexte construit à la main
 * (AC17). Le geste complet, Espace, flèches, Espace, est prouvé dans un vrai navigateur (S16).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import type { KeyboardCoordinateGetter } from '@dnd-kit/core'
import {
  SortableToggleList,
  CONSIGNES_REORDONNER,
  accessibiliteGlisser,
  coordonneesDansLaSection,
  type SortableItem,
} from '../SortableToggleList'

const ITEMS: SortableItem[] = [
  { key: 'regne', label: 'Règne', enabled: true, order: 0 },
  { key: 'raccourci_eee', label: 'Raccourci « Exotiques envahissantes »', enabled: true, order: 1 },
  { key: 'mois', label: 'Mois', enabled: false, order: 2 },
]

describe('consignes liées à la poignée (AC18)', () => {
  it('chaque poignée « Réordonner X » est décrite par les consignes françaises, aucun texte anglais de dnd-kit', () => {
    render(<SortableToggleList items={ITEMS} onChange={vi.fn()} />)
    for (const item of ITEMS) {
      const poignee = screen.getByRole('button', { name: `Réordonner ${item.label}` })
      expect(poignee).toHaveAccessibleDescription(CONSIGNES_REORDONNER)
    }
    expect(document.body.textContent).not.toMatch(/To pick up a draggable item|press the space bar/i)
  })

  it('en mode sections aussi', () => {
    const sections = { labels: { default: 'Par défaut', avance: 'Avancés' }, avanceEmptyHint: 'Glissez ici.', defaultEmptyWarning: 'Vide.' }
    render(<SortableToggleList items={ITEMS.map((i, n) => ({ ...i, section: n === 2 ? 'avance' : 'default' }))} onChange={vi.fn()} sections={sections} />)
    expect(screen.getByRole('button', { name: 'Réordonner Mois' })).toHaveAccessibleDescription(CONSIGNES_REORDONNER)
    expect(document.body.textContent).not.toMatch(/To pick up a draggable item/i)
  })
})

describe('annonces (AC18) : le libellé, jamais la clé technique', () => {
  const { announcements } = accessibiliteGlisser(ITEMS)
  const actif = { id: 'raccourci_eee' } as never
  const survole = { id: 'regne', data: { current: { sortable: { index: 0, items: ['regne', 'raccourci_eee', 'mois'] } } } } as never

  it.each([
    ['saisie', announcements.onDragStart({ active: actif }), 'La ligne « Raccourci « Exotiques envahissantes » » est saisie.'],
    ['survol', announcements.onDragOver({ active: actif, over: survole }), 'La ligne « Raccourci « Exotiques envahissantes » » est en position 1 sur 3.'],
    ['dépôt', announcements.onDragEnd({ active: actif, over: survole }), 'La ligne « Raccourci « Exotiques envahissantes » » est posée en position 1 sur 3.'],
    ['annulation', announcements.onDragCancel({ active: actif, over: null }), 'Déplacement annulé, la ligne « Raccourci « Exotiques envahissantes » » revient à sa place.'],
  ])('%s', (_cas, annonce, attendu) => {
    expect(annonce).toBe(attendu)
    expect(annonce).not.toContain('raccourci_eee')
    expect(annonce).not.toContain('—')
  })

  it('hors de toute position : la phrase le dit sans chiffre', () => {
    expect(announcements.onDragOver({ active: actif, over: null })).toBe('La ligne « Raccourci « Exotiques envahissantes » » est hors de la liste.')
    expect(announcements.onDragEnd({ active: actif, over: null })).toBe('La ligne « Raccourci « Exotiques envahissantes » » revient à sa place.')
  })
})

describe('mode sections : les flèches restent dans la section (AC17)', () => {
  /** Le conteneur de dnd-kit est une sous-classe de `Map` ; le getter la recopie par son constructeur. */
  class Conteneurs extends Map<string, unknown> {
    getEnabled() {
      return [...this.values()]
    }
    override get(id: string) {
      return id != null ? super.get(id) : undefined
    }
  }
  const rect = (top: number) => ({ top, left: 0, width: 200, height: 40, bottom: top + 40, right: 200 })
  const ligne = (id: string, containerId: string, index: number) => ({
    id,
    key: id,
    disabled: false,
    data: { current: { sortable: { containerId, index, items: [] } } },
    node: { current: document.createElement('div') },
    rect: { current: null },
  })
  // Section par défaut : a (0), b (40) ; section avancée : c (120).
  const lignes = [ligne('a', 'section-default', 0), ligne('b', 'section-default', 1), ligne('c', 'section-avance', 0)]
  const contexte = (actif: string) => {
    const conteneur = lignes.find((l) => l.id === actif)!
    return {
      active: { id: actif, data: conteneur.data, rect: { current: { initial: null, translated: null } } },
      collisionRect: rect(actif === 'a' ? 0 : actif === 'b' ? 40 : 120),
      droppableRects: new Map([['a', rect(0)], ['b', rect(40)], ['c', rect(120)]]),
      droppableContainers: new Conteneurs(lignes.map((l) => [l.id, l])),
      over: { id: actif },
      scrollableAncestors: [],
    }
  }
  const fleche = (code: string) => new KeyboardEvent('keydown', { code })
  const appeler = (getter: KeyboardCoordinateGetter, actif: string, code: string) =>
    getter(fleche(code), { active: actif, currentCoordinates: { x: 0, y: 0 }, context: contexte(actif) } as never)

  it('contre-épreuve : sans bornage, Flèche bas depuis la dernière ligne de la section part dans l’autre', () => {
    expect(appeler(sortableKeyboardCoordinates, 'b', 'ArrowDown')).toEqual({ x: 0, y: 120 })
  })

  it('borné : Flèche bas depuis la dernière ligne de la section ne bouge pas', () => {
    expect(appeler(coordonneesDansLaSection, 'b', 'ArrowDown')).toBeUndefined()
  })

  it('borné : Flèche haut depuis la première ligne de la section avancée ne remonte pas dans l’autre', () => {
    expect(appeler(coordonneesDansLaSection, 'c', 'ArrowUp')).toBeUndefined()
  })

  it('borné : dans la section, la flèche déplace toujours d’un cran', () => {
    expect(appeler(coordonneesDansLaSection, 'a', 'ArrowDown')).toEqual({ x: 0, y: 40 })
  })
})
