// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `TerritoireSelector` (story `backlog-territoires-5-registre-admin-chevron`, AC5, D5-8) : le
 * libellé du type actif vient de la liste résolue du store ; un type de la base montre son libellé
 * du registre, jamais son identifiant.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { resolveTypesTerritoire } from '@/lib/typesTerritoire'

let etat: Record<string, unknown> = {}
vi.mock('../../store/useAppStore', () => ({ useAppStore: () => etat }))

import TerritoireSelector from '../TerritoireSelector'

const M5 = {
  id_type: 'm5', code_source: 'M5', libelle: 'Mailles 5×5 km', libelle_singulier: 'Maille 5×5 km',
  famille: 'grille' as const, construit: true, a_des_observations: true, zones_servies: 2000,
}

beforeEach(() => {
  etat = { activeTerritoireType: 'com', typesTerritoire: null }
})

describe('TerritoireSelector', () => {
  it('store non initialisé : le libellé du code pour un historique', () => {
    render(<TerritoireSelector isOpen={false} onToggle={vi.fn()} canSelect />)
    expect(screen.getByRole('button').textContent).toContain('Communes')
  })

  it('type de la base actif : le libellé du registre, jamais l’identifiant', () => {
    etat = { activeTerritoireType: 'm5', typesTerritoire: resolveTypesTerritoire({ registre: [M5], accueilHistoriques: null, stocke: [] }) }
    render(<TerritoireSelector isOpen={false} onToggle={vi.fn()} canSelect={false} />)
    expect(screen.getByText('Mailles 5×5 km')).toBeDefined()
    expect(document.body.textContent).not.toMatch(/\bm5\b/)
  })

  it('type inconnu : un repli neutre, jamais l’identifiant', () => {
    etat = { activeTerritoireType: 'xyz', typesTerritoire: null }
    render(<TerritoireSelector isOpen onToggle={vi.fn()} canSelect listboxId="lb" />)
    const bouton = screen.getByRole('button')
    expect(bouton.textContent).toContain('Territoires')
    expect(bouton.getAttribute('aria-controls')).toBe('lb')
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
  })
})
