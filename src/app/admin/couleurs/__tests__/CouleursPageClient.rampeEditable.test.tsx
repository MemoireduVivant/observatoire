// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-17 : la rampe des graphiques de la page Couleurs, avec le VRAI `RampPicker`
 * (le test principal de la page le remplace par un bouchon).
 *
 * AC3 : la section `theme` enregistrée ne gagne aucun champ (ni mode, ni extrémités, ni
 * identifiant de rampe). AC-BAS-4 : une retouche part par le lot de la barre, en 7 couleurs.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'
import { DEFAULT_RAMP } from '@/hooks/useChartRamp'
import { rampeAccordee } from '@/lib/rampeAccordee'

const saveMany = vi.fn(
  async (changes: ChangementAdmin[]): Promise<ResultatLot | null> => ({
    updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-04T12:00:00.000Z'])),
    versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
  }),
)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    toast: { visible: false, message: '', isError: false },
    dernierRefusSandbox: () => false,
    ouvrirPreview: vi.fn(),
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
// Story backlog-arbre-couleurs-4 : les aperçus de l'arbre lisent le catalogue ; il reste en vol ici.
vi.mock('@/utils/csvLoader', () => ({ loadCatalogueEspeces: () => new Promise(() => {}) }))
vi.mock('@/lib/sandboxAdmin', () => ({ isSandboxAdminEnabled: () => false }))

import CouleursPageClient from '../CouleursPageClient'

const RAMPE = ['#264653', '#2a9d8f', '#8ab17d', '#e9c46a', '#f4a261', '#e76f51', '#9b2226']

const STOCKE = {
  primary_ramp: ['#2d5016', '#3d6b20', '#4a7c59', '#6b9e6b', '#8fbc8f'],
  chart_ramp: RAMPE,
  background_auto: true,
  accent_color: '#a76528',
  polygon_color_light: '#2d5016',
  polygon_color_dark: '#ffffff',
  icon_color: '#a76528',
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
})

async function rendre(theme: Record<string, unknown> = STOCKE) {
  loadAdminConfig.mockResolvedValue({ config: { theme }, updatedAt: {}, versions: { theme: 'v-theme' } })
  render(<CouleursPageClient />)
  await screen.findByRole('heading', { name: 'Couleurs des graphiques' })
}

const reglage = (titre: string) =>
  screen.getByRole('heading', { level: 3, name: titre }).closest('[data-reglage]') as HTMLElement
const pastille = (n: number) => within(reglage('Couleurs des graphiques')).getByLabelText(`Couleur ${n} sur 7`)
const enregistrer = () =>
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))

async function entreeTheme(): Promise<Record<string, unknown>> {
  await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
  const lot = saveMany.mock.calls[0][0]
  expect(lot.map((c) => c.key)).toEqual(['theme'])
  return lot[0].data as Record<string, unknown>
}

describe('Couleurs › Graphiques : les 7 couleurs une à une (story 17)', () => {
  it('une pastille retouchée part en 7 couleurs dans l’entrée `theme`, sans aucune clé nouvelle (AC3, AC-BAS-4)', async () => {
    await rendre()
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    enregistrer()

    const data = await entreeTheme()
    expect(data.chart_ramp).toEqual(RAMPE.map((c, i) => (i === 2 ? '#123456' : c)))
    expect(Object.keys(data).sort()).toEqual(Object.keys(STOCKE).sort())
    expect(saveMany.mock.calls[0][0][0].version).toBe('v-theme')
  })

  it('un assistant appliqué n’ajoute ni mode, ni extrémités, ni identifiant de rampe (AC3)', async () => {
    await rendre()
    fireEvent.click(within(reglage('Couleurs des graphiques')).getByRole('button', { name: 'Choisir dans la bibliothèque' }))
    fireEvent.click(within(reglage('Couleurs des graphiques')).getAllByRole('radio')[0])
    enregistrer()

    const data = await entreeTheme()
    expect(data.chart_ramp).toHaveLength(7)
    expect(Object.keys(data).sort()).toEqual(Object.keys(STOCKE).sort())
  })

  it('une ligne d’avant la story 07 (5 couleurs) : les 7 que le site rend, l’aide, et rien de compté avant une retouche (AC7)', async () => {
    await rendre({ ...STOCKE, chart_ramp: ['#000001', '#000002', '#000003', '#000004', '#000005'] })
    expect(Array.from({ length: 7 }, (_, i) => (pastille(i + 1) as HTMLInputElement).value)).toEqual(DEFAULT_RAMP)
    expect(within(reglage('Couleurs des graphiques')).getByText(/compte 5 couleurs/)).toBeInTheDocument()
    expect(screen.queryByTestId('save-bar')).toBeNull()

    fireEvent.change(pastille(1), { target: { value: '#123456' } })
    enregistrer()
    const data = await entreeTheme()
    expect(data.chart_ramp).toEqual(DEFAULT_RAMP.map((c, i) => (i === 0 ? '#123456' : c)))
  })

  it('la rampe primaire reste au sélecteur d’origine, sans pastille éditable (AC1)', async () => {
    await rendre()
    const primaire = reglage('Couleur primaire')
    expect(within(primaire).queryByLabelText(/^Couleur 1 sur/)).toBeNull()
    expect(within(primaire).getByRole('button', { name: 'Personnalisé' })).toBeInTheDocument()
  })

  it('le libellé nomme ce que voit le visiteur, sans tiret ni nom de bibliothèque technique (AC9)', async () => {
    await rendre()
    const bloc = reglage('Couleurs des graphiques')
    expect(within(bloc).getByText('7 couleurs des graphiques. Les couleurs de la Liste rouge restent fixes.')).toBeInTheDocument()
    expect(bloc.textContent).not.toMatch(/Nivo|—/)
  })
})

describe('Couleurs › Graphiques : accorder aux couleurs de l’observatoire (story backlog-arbre-couleurs-5, AC4)', () => {
  const accorder = () =>
    fireEvent.click(
      within(reglage('Couleurs des graphiques')).getByRole('button', { name: 'Accorder aux couleurs de l’observatoire' }),
    )
  const pastilles = () => Array.from({ length: 7 }, (_, i) => (pastille(i + 1) as HTMLInputElement).value)

  it('le bouton remplit le brouillon ; « Enregistrer » poste 7 hex et aucune clé nouvelle', async () => {
    await rendre()
    accorder()
    // Milieu de `primary_ramp` (#4a7c59) et accent du brouillon.
    const attendue = rampeAccordee('#4a7c59', '#a76528')
    expect(pastilles()).toEqual(attendue)
    enregistrer()

    const data = await entreeTheme()
    expect(data.chart_ramp).toEqual(attendue)
    expect(Object.keys(data).sort()).toEqual(Object.keys(STOCKE).sort())
  })

  it('l’accord suit la couleur d’accentuation en cours de réglage', async () => {
    await rendre()
    fireEvent.change(screen.getByLabelText('Couleur d’accentuation'), { target: { value: '#3050c0' } })
    accorder()
    expect(pastilles()).toEqual(rampeAccordee('#4a7c59', '#3050c0'))
  })

  it('« Annuler » rend la rampe d’avant', async () => {
    await rendre()
    accorder()
    expect(pastilles()).not.toEqual(RAMPE)
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Annuler' }))
    expect(pastilles()).toEqual(RAMPE)
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('l’avertissement apparaît sur une rampe en échec, et l’enregistrement reste possible', async () => {
    const GRIS = ['#808080', '#808080', '#868686', '#868686', '#8c8c8c', '#8c8c8c', '#909090']
    await rendre({ ...STOCKE, chart_ramp: GRIS })
    const avertissement = within(reglage('Couleurs des graphiques')).getByTestId('avertissement-rampe')
    expect(avertissement.textContent).toMatch(/se ressemblent beaucoup/)

    fireEvent.change(pastille(7), { target: { value: '#929292' } })
    expect(within(reglage('Couleurs des graphiques')).getByTestId('avertissement-rampe')).toBeInTheDocument()
    enregistrer()
    const data = await entreeTheme()
    expect(data.chart_ramp).toEqual([...GRIS.slice(0, 6), '#929292'])
  })
})
