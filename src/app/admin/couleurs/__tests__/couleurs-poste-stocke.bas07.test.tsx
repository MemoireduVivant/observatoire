// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-07-theme-anatomie`, AC12 : `/admin/couleurs` poste la valeur STOCKÉE, jamais
 * la sortie de `resolveTheme` (méta-patron 6 de `docs/admin-config/README.md`).
 *
 * ⚠️ Pourquoi c'est muet : poster le thème résolu écrirait en base la rampe des graphiques par
 * défaut à la place de son ABSENCE. Le rendu du jour serait identique, et le tenant ne suivrait
 * plus jamais un changement du défaut du produit. Aucun test de rendu ne le verrait.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

const saveMany = vi.fn(
  async (changes: ChangementAdmin[]): Promise<ResultatLot | null> => ({
    updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-03T10:00:00.000Z'])),
    versions: Object.fromEntries(changes.map((c) => [c.key, 'v2'])),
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
// Story backlog-arbre-couleurs-4 : les aperçus de l'arbre lisent le catalogue ; il reste en vol ici,
// sauf pour l'ajout d'une couleur fixée (story backlog-arbre-couleurs-7), qui a besoin de l'arbre.
const loadCatalogueEspeces = vi.fn(() => new Promise<unknown>(() => {}))
vi.mock('@/utils/csvLoader', () => ({ loadCatalogueEspeces: () => loadCatalogueEspeces() }))

vi.mock('@/components/admin/RampPicker', () => ({ RampPicker: () => <div /> }))

import CouleursPageClient from '../CouleursPageClient'
import { HERPETO } from './fixtures/catalogueHerpeto'

/** Thème stocké SANS `chart_ramp` : le cas où valeur stockée et valeur résolue divergent. */
const STOCKE = {
  primary_ramp: ['#0b3d0b'],
  background_auto: true,
  accent_color: '#c0392b',
  polygon_color_light: '#2d5016',
  polygon_color_dark: '#ffffff',
  icon_color: '#123456',
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
})

describe('AC12 — la page Couleurs re-poste la valeur stockée', () => {
  it('l’absence de chart_ramp est préservée, aucun champ du résolveur n’est posté', async () => {
    loadAdminConfig.mockResolvedValue({ config: { theme: STOCKE }, updatedAt: {} })
    render(<CouleursPageClient />)
    // Story backlog-admin-13a : le brouillon part de la valeur STOCKÉE, et la barre n'enregistre
    // qu'une modification. On en fait une, sur un champ que le résolveur ne touche pas.
    // Story backlog-admin-25 : le réglage est un bloc `[data-reglage]` de sa section, pas une carte.
    const carteIcones = (await screen.findByRole('heading', { name: /Noms de territoire/ })).closest('[data-reglage]') as HTMLElement
    fireEvent.change(carteIcones.querySelector('input[type="color"]')!, { target: { value: '#654321' } })
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))

    const lot = saveMany.mock.calls[0][0]
    expect(lot).toHaveLength(1)
    const { key: cle, data } = lot[0]
    const valeur = data as Record<string, unknown>
    // `resolveTheme` aurait rendu les 7 couleurs de DEFAULT_RAMP : l'absence doit survivre.
    expect(valeur.chart_ramp).toBeUndefined()
    // Ni la surface réservée de l'encre, ni le `background_ramp: null` du thème résolu.
    expect(valeur).not.toHaveProperty('surface')
    expect(valeur).not.toHaveProperty('background_ramp')
    expect(valeur.primary_ramp).toEqual(['#0b3d0b'])
    expect(valeur.accent_color).toBe('#c0392b')
    expect(valeur.icon_color).toBe('#654321')
  })

  it('backlog-arbre-couleurs-6 (AC7) : les épingles stockées, orphelines comprises, repartent telles quelles', async () => {
    // 999999 n'est l'ancre d'aucun arbre : la page ne la connaît pas et ne la retire pas (D6-2).
    const epingles = [
      { cd_ref: 185961, couleur: '#2f6fd0' },
      { cd_ref: 999999, couleur: '#aa3300' },
    ]
    loadAdminConfig.mockResolvedValue({ config: { theme: { ...STOCKE, arbre_epingles: epingles } }, updatedAt: {} })
    render(<CouleursPageClient />)
    const carteIcones = (await screen.findByRole('heading', { name: /Noms de territoire/ })).closest('[data-reglage]') as HTMLElement
    fireEvent.change(carteIcones.querySelector('input[type="color"]')!, { target: { value: '#654321' } })
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    expect((saveMany.mock.calls[0][0][0].data as Record<string, unknown>).arbre_epingles).toEqual(epingles)
  })

  it('backlog-arbre-couleurs-7 (AC1) : une couleur fixée à l’écran part dans la valeur postée, le reste stocké intact', async () => {
    loadCatalogueEspeces.mockResolvedValueOnce(HERPETO)
    loadAdminConfig.mockResolvedValue({ config: { theme: STOCKE }, updatedAt: {} })
    render(<CouleursPageClient />)
    // Le bouton est rendu désactivé tant que la liste des grands groupes n'est pas lue.
    const ajout = await screen.findByRole('button', { name: 'Fixer la couleur d’un grand groupe' })
    await waitFor(() => expect(ajout).toBeEnabled())
    fireEvent.click(ajout)
    fireEvent.change(screen.getByLabelText('Grand groupe'), { target: { value: 'ordre:Squamata' } })
    fireEvent.change(screen.getByLabelText('Autre couleur : code hexadécimal'), { target: { value: '#c9a36b' } })
    fireEvent.click(screen.getByRole('button', { name: 'Fixer cette couleur' }))
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    const valeur = saveMany.mock.calls[0][0][0].data as Record<string, unknown>
    expect(valeur.arbre_epingles).toEqual([{ cd_ref: 4, couleur: '#c9a36b' }])
    expect(valeur.chart_ramp).toBeUndefined()
    expect(valeur.icon_color).toBe('#123456')
  })
})

/**
 * Story `backlog-arbre-couleurs-3` (AC10, D3-9) : le réglage « Couleurs de l’arbre du vivant ». Le
 * mode, l’écart et le tirage partent tels que l’admin les a choisis ; « Revenir à la répartition
 * d’origine » RETIRE le champ, il n’écrit jamais `0`.
 */
describe('AC10 (backlog-arbre-couleurs-3) : couleurs de l’arbre du vivant', () => {
  const bloc = async () =>
    (await screen.findByRole('heading', { name: 'Couleurs de l’arbre du vivant' })).closest('[data-reglage]') as HTMLElement
  const radio = (b: HTMLElement, nom: string) => within(b).getByRole('radio', { name: new RegExp(nom) })
  const enregistrer = async () => {
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    return saveMany.mock.calls[0][0][0].data as Record<string, unknown>
  }

  it('l’écart n’est visible qu’en mode lignée ; le mode et l’écart choisis partent en base', async () => {
    loadAdminConfig.mockResolvedValue({ config: { theme: STOCKE }, updatedAt: {} })
    render(<CouleursPageClient />)
    const b = await bloc()
    expect(radio(b, 'Une couleur par grand groupe').getAttribute('aria-checked')).toBe('true')
    expect(within(b).queryByTestId('ecart-arbre')).toBeNull()

    fireEvent.click(radio(b, 'Des couleurs voisines'))
    expect(within(b).getByTestId('ecart-arbre')).toBeTruthy()
    expect(radio(b, 'Moyen').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(radio(b, 'Fort'))

    const valeur = await enregistrer()
    expect(valeur).toMatchObject({ arbre_mode: 'lignee', arbre_largeur: 'large' })
    expect(valeur).not.toHaveProperty('arbre_tirage')
  })

  it('« Essayer une autre répartition » écrit le tirage suivant, en boucle après 99', async () => {
    loadAdminConfig.mockResolvedValue({ config: { theme: { ...STOCKE, arbre_tirage: 99 } }, updatedAt: {} })
    render(<CouleursPageClient />)
    fireEvent.click(within(await bloc()).getByTestId('autre-repartition'))
    expect((await enregistrer()).arbre_tirage).toBe(0)
  })

  it('« Essayer une autre répartition » depuis l’origine écrit 1, puis 2', async () => {
    loadAdminConfig.mockResolvedValue({ config: { theme: STOCKE }, updatedAt: {} })
    render(<CouleursPageClient />)
    const b = await bloc()
    expect((within(b).getByTestId('repartition-origine') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(within(b).getByTestId('autre-repartition'))
    fireEvent.click(within(b).getByTestId('autre-repartition'))
    expect((await enregistrer()).arbre_tirage).toBe(2)
  })

  it('« Revenir à la répartition d’origine » retire le champ (jamais `0` écrit)', async () => {
    loadAdminConfig.mockResolvedValue({ config: { theme: { ...STOCKE, arbre_tirage: 12, arbre_mode: 'lignee' } }, updatedAt: {} })
    render(<CouleursPageClient />)
    fireEvent.click(within(await bloc()).getByTestId('repartition-origine'))
    const valeur = await enregistrer()
    expect(valeur).not.toHaveProperty('arbre_tirage')
    expect(valeur.arbre_mode).toBe('lignee')
  })
})
