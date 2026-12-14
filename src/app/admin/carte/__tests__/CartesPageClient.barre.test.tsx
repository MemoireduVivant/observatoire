// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13c : « Général › Cartes » passe au kit et à la barre d'enregistrement.
 *
 * Trois clés (`basemaps`, `layers_config` pour la composition du panneau, `map_constraints`), trois
 * boutons et trois toasts auparavant : un brouillon, un lot, chaque entrée avec la version lue. Le
 * « Modifié le » d'en-tête ne suivait que `basemaps` (trompeur) : chaque carte porte désormais la
 * date de la clé qu'elle écrit.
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
  usePathname: () => '/admin/carte',
  useRouter: () => ({ push: vi.fn() }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

vi.mock('@/lib/sandboxAdmin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sandboxAdmin')>()),
  isSandboxAdminEnabled: () => false,
}))

import CartePage from '../page'

const VERSIONS = { basemaps: 'v-fonds', layers_config: 'v-couches', map_constraints: 'v-contraintes' }

function charge(config: Record<string, unknown> = {}, updatedAt: Record<string, string> = {}) {
  return { config, updatedAt, versions: VERSIONS }
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(charge())
})

async function rendre() {
  const vue = render(<CartePage />)
  await screen.findByRole('heading', { name: 'Contraintes de navigation' })
  await act(async () => {})
  return vue
}

const carte = (titre: string) => screen.getByRole('heading', { name: titre }).closest('.modern-card') as HTMLElement
const enregistrer = () =>
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))

describe('Cartes : structure (AC6)', () => {
  it('un seul h1, `max-w-5xl`, la phrase-contrat, aucune grille de page, aucun « Modifié le » d’en-tête', async () => {
    const { container } = await rendre()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Cartes')
    expect(container.querySelector('.max-w-5xl')).not.toBeNull()
    expect(container.querySelector('[class*="xl:grid-cols-2"]')).toBeNull()
    expect(screen.getByText(/^Ce que vos visiteurs voient : /)).toBeDefined()
  })

  it('AC5 : chaque carte porte la date de SA clé, `map_constraints` compris', async () => {
    loadAdminConfig.mockResolvedValue(
      charge({}, {
        basemaps: '01/10/2026 à 09:00',
        layers_config: '02/10/2026 à 10:00',
        map_constraints: '03/10/2026 à 11:00',
      }),
    )
    await rendre()
    for (const titre of ['Fonds de plan prédéfinis', 'Fond par défaut', 'Fonds personnalisés']) {
      expect(within(carte(titre)).getByText('Modifié le 01/10/2026 à 09:00')).toBeDefined()
    }
    expect(within(carte('Panneau « Couches »')).getByText('Modifié le 02/10/2026 à 10:00')).toBeDefined()
    // L'ancien en-tête affichait la date de `basemaps` pour toute la page, contraintes comprises.
    expect(within(carte('Contraintes de navigation')).getByText('Modifié le 03/10/2026 à 11:00')).toBeDefined()
    expect(screen.getAllByText(/Modifié le/)).toHaveLength(5)
  })

  it('aucun bouton d’enregistrement local, ni barre avant une modification', async () => {
    await rendre()
    expect(screen.queryByRole('button', { name: /^Enregistrer/ })).toBeNull()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

describe('Cartes : un seul lot, avec les versions (AC2, AC3, AC9)', () => {
  it('trois cartes modifiées partent en UN `saveMany`, chaque entrée avec sa version', async () => {
    loadAdminConfig.mockResolvedValue(charge({ layers_config: { ramps: { allowed: ['viridis'] } } }))
    await rendre()
    fireEvent.click(screen.getByRole('switch', { name: 'Plan IGN' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Bâtiments 3D allumés/ }))
    fireEvent.click(screen.getByRole('switch', { name: 'Limiter la zone de navigation' }))
    enregistrer()

    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    const lot = saveMany.mock.calls[0][0]
    const entree = (cle: string) => lot.find((c) => c.key === cle)!
    expect(lot.map((c) => c.key).sort()).toEqual(['basemaps', 'layers_config', 'map_constraints'])
    expect(entree('basemaps').version).toBe('v-fonds')
    expect(entree('layers_config').version).toBe('v-couches')
    expect(entree('map_constraints').version).toBe('v-contraintes')
    // `layers_config` : les rampes de l'autre page préservées, la composition entière et résolue.
    expect(entree('layers_config').data).toMatchObject({
      ramps: { allowed: ['viridis'] },
      enabled: true,
      defaults: { buildings3d: true, terrain3d: false },
    })
    expect(entree('map_constraints').data).toMatchObject({ max_bounds_enabled: false, max_zoom: 18 })
  })

  it('après le succès, la carte écrite prend la date du lot, les autres gardent la leur', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('switch', { name: 'Limiter la zone de navigation' }))
    enregistrer()
    await waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
    expect(within(carte('Contraintes de navigation')).getByText('Modifié le 05/10/2026 à 14:05')).toBeDefined()
    expect(within(carte('Fond par défaut')).queryByText(/Modifié le/)).toBeNull()
  })

  it('un aller-retour sur la composition ne compte aucune modification', async () => {
    await rendre()
    const choro = within(screen.getByRole('group', { name: /Blocs exposés/ })).getByRole('checkbox', { name: /^Choroplèthe/ })
    fireEvent.click(choro)
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
    fireEvent.click(choro)
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('« Ajouter » pose un fond personnalisé au brouillon, « Enregistrer » l’écrit', async () => {
    await rendre()
    fireEvent.change(screen.getByLabelText('Nom du fond à ajouter'), { target: { value: 'Mon WMS' } })
    fireEvent.change(screen.getByLabelText('URL XYZ du fond à ajouter'), { target: { value: 'https://t/{z}/{x}/{y}.png' } })
    // Story backlog-carte-credits-2 (AC6) : sans mention, « Ajouter » reste inactif.
    fireEvent.change(screen.getByLabelText('Mention 1 du fond à ajouter'), { target: { value: '© Mon WMS' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    enregistrer()
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    const basemaps = saveMany.mock.calls[0][0].find((c) => c.key === 'basemaps')!.data as { custom: { name: string }[] }
    expect(basemaps.custom.map((c) => c.name)).toEqual(['Mon WMS'])
  })
})
