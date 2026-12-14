// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13c : « Général › Textes et messages » passe au kit et à la barre.
 *
 * Une clé (`editorial`) pour deux cartes : chacune porte sa date (« Modifié le », plus « Dernière
 * sauvegarde : »), le lot porte la version lue. Le brouillon compare la VALEUR postée : la case
 * « même contenu » cochée puis décochée ne compte rien.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

const saveMany = vi.fn(
  async (changes: ChangementAdmin[]): Promise<ResultatLot | null> => ({
    updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-05T12:05:00.000Z'])),
    versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
  }),
)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify: vi.fn(),
    ouvrirPreview: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    dernierRefusSandbox: () => false,
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/textes',
  useRouter: () => ({ push: vi.fn() }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

vi.mock('@/lib/appMode', () => ({ getAppMode: vi.fn(async () => 'dual') }))
vi.mock('@/lib/sandboxAdmin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sandboxAdmin')>()),
  isSandboxAdminEnabled: () => false,
}))

import TextesPage from '../page'

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue({
    config: { editorial: { footer: 'Pied', legal: '', welcome: 'Bienvenue' } },
    updatedAt: { editorial: '01/10/2026 à 09:00' },
    versions: { editorial: 'v-editorial' },
  })
})

async function rendre() {
  const vue = render(await TextesPage())
  await screen.findByDisplayValue('Bienvenue')
  await act(async () => {})
  return vue
}

const carte = (titre: string) => screen.getByRole('heading', { name: titre }).closest('.modern-card') as HTMLElement

describe('Textes et messages : structure (AC6, AC4)', () => {
  it('un seul h1, `max-w-5xl`, un seul padding ; deux cartes datées, plus de « Dernière sauvegarde »', async () => {
    const { container } = await rendre()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Textes et messages')
    expect(container.querySelector('.max-w-5xl')).not.toBeNull()
    expect(container.querySelector('.max-w-4xl')).toBeNull()
    for (const titre of ['Pop’ups d’accueil', 'Textes éditoriaux']) {
      expect(within(carte(titre)).getByText('Modifié le 01/10/2026 à 09:00')).toBeDefined()
    }
    expect(screen.queryByText(/Dernière sauvegarde/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Enregistr/ })).toBeNull()
  })
})

describe('Textes et messages : le lot (AC2, AC3)', () => {
  it('le pied de page modifié part en UN lot, avec la version de `editorial`', async () => {
    await rendre()
    fireEvent.change(screen.getByLabelText(/Texte du pied de page/), { target: { value: 'Nouveau pied' } })
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    const [entree] = saveMany.mock.calls[0][0]
    expect(entree.key).toBe('editorial')
    expect(entree.version).toBe('v-editorial')
    expect(entree.data).toMatchObject({ footer: 'Nouveau pied', welcome: 'Bienvenue' })
    await waitFor(() => expect(within(carte('Textes éditoriaux')).getByText('Modifié le 05/10/2026 à 14:05')).toBeDefined())
  })

  it('contenu commun : décocher puis recocher « même contenu » ne compte aucune modification', async () => {
    // Décocher SÉPARE (la pop'up Espèces démarre avec une copie, AC3) : c'est une modification.
    // Recocher revient à UNE entrée à deux surfaces, la valeur de la base : plus aucune, même si la
    // copie de la pop'up Espèces reste dans l'état de l'écran (elle n'entre pas dans la valeur).
    loadAdminConfig.mockResolvedValue({
      config: {
        editorial: {
          footer: 'Pied',
          legal: '',
          welcome: 'Bienvenue',
          popups: [{ surfaces: ['territoire', 'espece'], enabled: true, content: 'Bienvenue' }],
        },
      },
      updatedAt: {},
      versions: { editorial: 'v-editorial' },
    })
    await rendre()
    const meme = screen.getByRole('checkbox', { name: /même contenu pour les deux/i })
    expect(meme).toBeChecked()
    fireEvent.click(meme)
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
    fireEvent.click(meme)
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})
