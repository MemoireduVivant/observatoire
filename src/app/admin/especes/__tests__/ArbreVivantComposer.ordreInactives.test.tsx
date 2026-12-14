// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-13` (partie B, AC5, AC6, AC8) : l'ordre d'une représentation
 * désactivée n'est écrit nulle part, donc l'écran ne propose pas de la déplacer. Le réducteur est
 * prouvé par `arbreComposerReducers.test.ts` ; ici, ce que l'écran en montre : boutons `disabled`
 * avec leur raison, poignée inerte, et le focus qui suit l'interrupteur d'une carte qui change de place.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { REPRESENTATIONS_REGISTRY } from '@/components/dashboards/representations/representationsRegistry'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

// `useSortable` réel, espionné : on lit l'option `disabled` que chaque carte lui passe.
const appelsSortable: { id: string; disabled?: boolean }[] = []
vi.mock('@dnd-kit/sortable', async () => {
  const actual = await vi.importActual<typeof import('@dnd-kit/sortable')>('@dnd-kit/sortable')
  return {
    ...actual,
    useSortable: (args: Parameters<typeof actual.useSortable>[0]) => {
      appelsSortable.push({ id: String(args.id), disabled: args.disabled as boolean | undefined })
      return actual.useSortable(args)
    },
  }
})

const save = vi.fn(async () => ({ updated_at: new Date('2026-10-31T10:00:00Z') }))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    saveMany: saveManyParSave(save),
    notify: vi.fn(),
    ouvrirPreview: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    dernierRefusSandbox: () => false,
  }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

import { PageEspecesPanel } from '../PageEspecesPanel'

const libelle = (id: keyof typeof REPRESENTATIONS_REGISTRY) => REPRESENTATIONS_REGISTRY[id].label

beforeEach(() => {
  save.mockClear()
  appelsSortable.length = 0
  loadAdminConfig.mockReset()
  // Grille : Arbre et Tableau actifs, les cinq autres inactifs à la suite.
  loadAdminConfig.mockResolvedValue({
    config: { representations_config: { available: ['tree', 'table', 'icicle'], default: 'tree' } },
    updatedAt: {},
  })
})

async function rendre() {
  render(<PageEspecesPanel />)
  await screen.findByTestId('arbre-composer')
}

describe('Monter et Descendre (AC5, AC6)', () => {
  it('une représentation désactivée : les deux boutons sont `disabled` et disent pourquoi', async () => {
    await rendre()
    for (const id of ['sunburst', 'galaxie', 'radial'] as const) {
      const monter = screen.getByRole('button', { name: `Monter « ${libelle(id)} » : activez d’abord cette vue` })
      const descendre = screen.getByRole('button', { name: `Descendre « ${libelle(id)} » : activez d’abord cette vue` })
      expect(monter).toBeDisabled()
      expect(descendre).toBeDisabled()
    }
  })

  it('« Descendre » de la dernière active est `disabled` ; « Monter » de la première aussi ; les autres non', async () => {
    await rendre()
    expect(screen.getByRole('button', { name: `Descendre « ${libelle('icicle')} » dans l’ordre` })).toBeDisabled()
    expect(screen.getByRole('button', { name: `Monter « ${libelle('tree')} » dans l’ordre` })).toBeDisabled()
    expect(screen.getByRole('button', { name: `Monter « ${libelle('icicle')} » dans l’ordre` })).toBeEnabled()
    expect(screen.getByRole('button', { name: `Descendre « ${libelle('tree')} » dans l’ordre` })).toBeEnabled()
  })

  it('aucune modification fantôme : aucun bouton actif ne déplace une inactive, la barre reste absente', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('button', { name: `Descendre « ${libelle('icicle')} » dans l’ordre` }))
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('la poignée d’une carte désactivée ne glisse pas (`useSortable({ disabled })`)', async () => {
    await rendre()
    const dernier = new Map(appelsSortable.map((a) => [a.id, a.disabled]))
    expect(dernier.get('tree')).toBe(false)
    expect(dernier.get('icicle')).toBe(false)
    expect(dernier.get('sunburst')).toBe(true)
    expect(dernier.get('radial')).toBe(true)
  })
})

describe('le focus suit l’interrupteur d’une carte qui change de place (AC8)', () => {
  const ordre = () => screen.getAllByTestId(/^composer-card-/).map((el) => el.dataset.testid!.replace('composer-card-', ''))

  it('désactiver la première carte : elle passe après les actives, le focus reste sur son interrupteur', async () => {
    await rendre()
    const interrupteur = screen.getByRole('switch', { name: `Désactiver « ${libelle('tree')} »` })
    act(() => interrupteur.focus())
    fireEvent.click(interrupteur)
    expect(ordre().slice(0, 3)).toEqual(['table', 'icicle', 'tree'])
    expect(document.activeElement).toBe(screen.getByRole('switch', { name: `Activer « ${libelle('tree')} »` }))
  })

  it('activer une carte du bas : elle devient la dernière active, le focus reste sur son interrupteur', async () => {
    await rendre()
    const interrupteur = screen.getByRole('switch', { name: `Activer « ${libelle('treemap')} »` })
    act(() => interrupteur.focus())
    fireEvent.click(interrupteur)
    expect(ordre().slice(0, 4)).toEqual(['tree', 'table', 'icicle', 'treemap'])
    expect(document.activeElement).toBe(screen.getByRole('switch', { name: `Désactiver « ${libelle('treemap')} »` }))
  })
})
