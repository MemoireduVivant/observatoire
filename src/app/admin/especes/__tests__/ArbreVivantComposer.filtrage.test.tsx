// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-10` (AC4). **La section « Arbre filtré » de `/admin/arbre-vivant`.**
 * Écran auth-gaté, sans E2E possible (serveur Playwright sans base) : ces tests sont la seule preuve
 * de rendu. Modèle : `ArbreVivantComposer.minZoom.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within, act } from '@testing-library/react'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

const save = vi.fn(async () => ({ updated_at: new Date('2026-10-01T10:00:00Z') }))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    // Story backlog-admin-13c : la barre de la page enregistre par un lot (simulé par des `save`).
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

// Story backlog-admin-13c : le composeur vit dans le brouillon de la page, qui le rend avec sa barre.
import { PageEspecesPanel } from '../PageEspecesPanel'
import { FILTRAGE_CHOICES } from '@/lib/especes/arbreFiltre'

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue({ config: {}, updatedAt: {} })
})

async function renderComposer() {
  render(<PageEspecesPanel />)
  await screen.findByTestId('arbre-composer')
}

/**
 * Story backlog-admin-13c : la barre n'existe qu'après une modification. Pour lire ce qu'un
 * enregistrement poste SANS toucher au réglage observé, on désactive une autre vue.
 */
async function toucherUneAutreVue() {
  await act(async () => {
    fireEvent.click(within(screen.getByTestId('composer-card-table')).getByRole('switch'))
  })
}

const radios = () => within(screen.getByRole('radiogroup', { name: 'Arbre filtré' })).getAllByRole('radio')
const coches = () => radios().filter((r) => r.getAttribute('aria-checked') === 'true')

async function enregistrer(): Promise<Record<string, unknown>> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
  })
  return save.mock.calls.at(-1)![1] as Record<string, unknown>
}

describe('AC4 : la section « Arbre filtré »', () => {
  it('⭐ un radiogroup, une option par choix, automatique coché par défaut', async () => {
    await renderComposer()
    expect(screen.getByRole('heading', { name: 'Arbre filtré' })).toBeInTheDocument()
    expect(radios()).toHaveLength(FILTRAGE_CHOICES.length)
    expect(coches()).toHaveLength(1)
    expect(coches()[0]).toHaveAccessibleName(/^Automatique/)
  })

  it('une valeur stockée est cochée ; une valeur hors liste s’affiche comme le défaut', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', filtrage: 'retirer' } },
      updatedAt: {},
    })
    await renderComposer()
    expect(coches()[0]).toHaveAccessibleName(/^Toujours retirer/)
  })

  it('hors liste en base ⇒ automatique coché', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', filtrage: 'masquer' } },
      updatedAt: {},
    })
    await renderComposer()
    expect(coches()[0]).toHaveAccessibleName(/^Automatique/)
  })

  it('les flèches déplacent le choix ET le focus', async () => {
    await renderComposer()
    const depart = coches()[0]
    depart.focus()
    fireEvent.keyDown(depart, { key: 'ArrowDown' })
    expect(coches()[0]).toHaveAccessibleName(/^Toujours griser/)
    expect(document.activeElement).toBe(coches()[0])
    fireEvent.keyDown(coches()[0], { key: 'ArrowUp' })
    fireEvent.keyDown(coches()[0], { key: 'ArrowUp' })
    expect(coches()[0]).toHaveAccessibleName(/^Toujours retirer/)
  })

  it('aucun tiret cadratin dans les textes de la section', async () => {
    await renderComposer()
    expect(screen.getByTestId('filtrage-section').textContent).not.toMatch(/—/)
  })
})

describe('AC4 : ce que l’écran ENREGISTRE', () => {
  it('⭐ choisir « Toujours griser » ⇒ `filtrage: griser` dans le POST', async () => {
    await renderComposer()
    fireEvent.click(screen.getByRole('radio', { name: /^Toujours griser/ }))
    expect((await enregistrer()).filtrage).toBe('griser')
  })

  it('⭐ revenir à automatique RETIRE la clé du POST', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', filtrage: 'griser' } },
      updatedAt: {},
    })
    await renderComposer()
    fireEvent.click(screen.getByRole('radio', { name: /^Automatique/ }))
    expect(await enregistrer()).not.toHaveProperty('filtrage')
  })

  it('instance vierge ⇒ aucune clé `filtrage` dans le POST', async () => {
    await renderComposer()
    await toucherUneAutreVue()
    expect(await enregistrer()).not.toHaveProperty('filtrage')
  })
})
