// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-1 (AC3, AC4) : l'écran Cartes face à un fond retiré du catalogue.
 *
 * Une config stockée peut encore porter `carto-light` (retiré le 2026-10-05). L'écran le dit,
 * ne le propose plus, et l'enregistrement suivant l'écarte. Preuve de RENDU avec le vrai hook de
 * brouillon et la vraie barre : seul `fetch` est simulé.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

vi.mock('@/components/admin/SandboxChargeProvider', () => ({
  useSandboxCharge: () => ({ enregistrer: vi.fn(), entrees: new Map(), sandbox: false }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/carte',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

const charge = vi.hoisted(() => ({ basemaps: undefined as unknown }))

vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: vi.fn(async () => ({ config: { basemaps: charge.basemaps }, updatedAt: {} })),
}))

import { CartesPageClient } from '../CartesPageClient'

const MESSAGE = /Ce fond n.est plus proposé\s*: il a été retiré du catalogue\./

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ updated_at: {} }) }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('backlog-carte-credits-1 : fonds retirés sur l’écran Cartes', () => {
  it('AC3 : signale le fond retiré, ne le propose plus, et l’enregistrement l’écarte', async () => {
    charge.basemaps = {
      predefined: ['basic-v2', 'carto-light'],
      dark_basemaps: ['satellite', 'carto-dark'],
      custom: [],
      api_keys: { ign: 'vieille-cle' },
      labels: { 'carto-light': 'Clair' },
      default: 'carto-light',
    }
    render(<CartesPageClient />)

    // Une notice par fond retiré, y compris celui qui ne traîne que dans `dark_basemaps`.
    const notices = await screen.findAllByText(MESSAGE)
    const textes = notices.map((n) => n.closest('[role="note"]')?.textContent ?? '').join('|')
    expect(textes).toContain('CartoDB Positron')
    expect(textes).toContain('CartoDB Dark Matter')
    // Le catalogue n'a plus d'interrupteur pour lui.
    expect(screen.queryByRole('switch', { name: /CartoDB/ })).toBeNull()

    // La modification est en attente : la barre est là sans geste de l'admin.
    const barre = await screen.findByTestId('save-bar')
    fireEvent.click(within(barre).getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const corps = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    const ecrit = JSON.stringify(corps)
    expect(ecrit).not.toContain('carto-light')
    expect(ecrit).not.toContain('carto-dark')
    expect(ecrit).not.toContain('vieille-cle')
    expect(ecrit).toContain('"default":"basic-v2"')

    await waitFor(() => expect(screen.queryAllByText(MESSAGE)).toHaveLength(0))
  })

  it('contrôle anti-tautologie : une config saine n’affiche rien et n’ouvre aucune modification', async () => {
    charge.basemaps = { predefined: ['basic-v2', 'ign'], dark_basemaps: ['satellite'], custom: [], api_keys: {}, labels: {}, default: 'basic-v2' }
    render(<CartesPageClient />)
    await screen.findByRole('switch', { name: 'Plan IGN' })
    expect(screen.queryByText(MESSAGE)).toBeNull()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('AC4 : le fond IGN coché ne demande plus de clé', async () => {
    charge.basemaps = { predefined: ['basic-v2', 'ign'], dark_basemaps: [], custom: [], api_keys: {}, labels: {}, default: 'basic-v2' }
    render(<CartesPageClient />)
    await screen.findByRole('switch', { name: 'Plan IGN' })
    expect(screen.queryByLabelText(/Clé API Plan IGN/)).toBeNull()
    // Contrôle : les fonds MapTiler ont leur champ de clé, unique depuis backlog-fonds-libres-10 (AC2).
    expect(screen.getByLabelText('Clé MapTiler')).toBeInTheDocument()
  })
})
