// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-4` (AC3, D4-7) : sur l'écran Couleurs, les aperçus de l'arbre lisent
 * le BROUILLON, sans enregistrer. Les mocks sont ceux de `CouleursPageClient.test.tsx`, plus le
 * chargeur du catalogue.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'
import { HERPETO } from './fixtures/catalogueHerpeto'

const saveMany = vi.fn(
  async (changes: ChangementAdmin[]): Promise<ResultatLot | null> => ({
    updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-27T12:05:00.000Z'])),
    versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
  }),
)
const ouvrirPreview = vi.fn(async () => true)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    toast: { visible: false, message: '', isError: false },
    dernierRefusSandbox: () => false,
    ouvrirPreview,
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/couleurs',
  useRouter: () => ({ push: vi.fn() }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))
vi.mock('@/components/admin/RampPicker', () => ({ RampPicker: () => <div /> }))
vi.mock('@/lib/sandboxAdmin', () => ({ isSandboxAdminEnabled: () => false }))

const loadCatalogueEspeces = vi.fn()
vi.mock('@/utils/csvLoader', () => ({
  loadCatalogueEspeces: (...a: unknown[]) => loadCatalogueEspeces(...a),
}))

import CouleursPageClient from '../CouleursPageClient'

const THEME = {
  primary_ramp: ['#2d5016', '#3d6b20', '#4a7c59', '#6b9e6b', '#8fbc8f'],
  chart_ramp: ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b'],
  background_auto: true,
  accent_color: '#a76528',
}

beforeEach(() => {
  saveMany.mockClear()
  ouvrirPreview.mockClear()
  loadAdminConfig.mockReset()
  loadCatalogueEspeces.mockReset()
  loadAdminConfig.mockResolvedValue({ config: { theme: THEME }, updatedAt: {}, versions: { theme: 'v-theme' } })
  loadCatalogueEspeces.mockResolvedValue(HERPETO)
})

async function rendre(previewDisponible = false) {
  render(<CouleursPageClient previewDisponible={previewDisponible} />)
  await screen.findByLabelText('À l’intérieur de :')
}

/** La couleur peinte d'un segment d'un aperçu. */
const fill = (apercu: 'tout' | 'groupe', cle: string) =>
  screen.getByTestId(`apercu-arbre-${apercu}`).querySelector(`[data-node-key="${cle}"] path`)!.getAttribute('fill')

describe('les aperçus de l’arbre suivent le brouillon (AC3)', () => {
  it('sont rendus dans le réglage « Couleurs de l’arbre du vivant »', async () => {
    await rendre()
    const bloc = screen.getByRole('heading', { level: 3, name: 'Couleurs de l’arbre du vivant' }).closest('[data-reglage]')!
    expect(within(bloc as HTMLElement).getByTestId('apercu-arbre')).toBeInTheDocument()
  })

  it('« Essayer une autre répartition » change la couleur d’un segment, sans enregistrer', async () => {
    await rendre()
    const avant = fill('tout', 'classe:Amphibia')
    fireEvent.click(screen.getByTestId('autre-repartition'))
    await waitFor(() => expect(fill('tout', 'classe:Amphibia')).not.toBe(avant))
    expect(saveMany).not.toHaveBeenCalled()
    expect(loadCatalogueEspeces).toHaveBeenCalledTimes(1)
  })

  it('le mode lignée sépare grenouilles et tritons à l’intérieur des amphibiens', async () => {
    await rendre()
    expect(fill('groupe', 'ordre:Anura')).toBe(fill('groupe', 'ordre:Urodela'))
    fireEvent.click(screen.getByRole('radio', { name: /Des couleurs voisines dans chaque grand groupe/ }))
    await waitFor(() => expect(fill('groupe', 'ordre:Anura')).not.toBe(fill('groupe', 'ordre:Urodela')))
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('la rampe des graphiques du brouillon peint les aperçus', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { theme: { ...THEME, chart_ramp: [...THEME.chart_ramp].reverse() } },
      updatedAt: {},
      versions: { theme: 'v-theme' },
    })
    const { unmount } = render(<CouleursPageClient />)
    await screen.findByLabelText('À l’intérieur de :')
    const inversee = fill('tout', 'classe:Amphibia')
    unmount()
    loadAdminConfig.mockResolvedValue({ config: { theme: THEME }, updatedAt: {}, versions: { theme: 'v-theme' } })
    render(<CouleursPageClient />)
    await screen.findByLabelText('À l’intérieur de :')
    expect(fill('tout', 'classe:Amphibia')).not.toBe(inversee)
  })
})

describe('« Voir sur la page Espèces » (D4-7)', () => {
  it('absent hors bac à sable', async () => {
    await rendre(false)
    expect(screen.queryByRole('button', { name: 'Voir sur la page Espèces' })).toBeNull()
  })

  it('en bac à sable, ouvre `/especes` en prévisualisation dans l’onglet ouvert au clic', async () => {
    await rendre(true)
    const onglet = { opener: {}, close: vi.fn() } as unknown as Window
    const open = vi.spyOn(window, 'open').mockReturnValue(onglet)
    fireEvent.click(screen.getByRole('button', { name: 'Voir sur la page Espèces' }))
    await waitFor(() => expect(ouvrirPreview).toHaveBeenCalledWith({ chemin: '/especes', onglet }))
    open.mockRestore()
  })
})
