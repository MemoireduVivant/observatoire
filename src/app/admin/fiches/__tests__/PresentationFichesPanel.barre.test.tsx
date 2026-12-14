// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13c : « Général › Présentation des fiches » passe au kit et à la barre.
 *
 * `features` est UNE entrée de brouillon qui part en un ou deux fragments path-scopés
 * (`features_annee_debut`, `features_territoire` réduite à l'année en cours), chacun avec la version
 * de la clé de table `features` et la MÊME `valeurComplete` : l'état de l'écran, les deux réglages.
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
  usePathname: () => '/admin/fiches',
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

import PresentationFichesPage from '../page'

const VERSIONS = { features: 'v-features' }

function charge(config: Record<string, unknown> = {}, updatedAt: Record<string, string> = {}) {
  return { config: { features: { share: true }, ...config }, updatedAt, versions: VERSIONS }
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(charge())
})

async function rendre() {
  const vue = render(<PresentationFichesPage />)
  await screen.findByRole('heading', { name: 'Période affichée' })
  await act(async () => {})
  return vue
}

const carte = (titre: string) => screen.getByRole('heading', { name: titre }).closest('.modern-card') as HTMLElement
const enregistrer = () =>
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
const anneeEnCours = () => screen.getByRole('switch', { name: 'Afficher l’année en cours' })

describe('Présentation des fiches : structure (AC6)', () => {
  it('un seul h1, `max-w-5xl`, aucune grille de page ; une carte datée, plus de carte à un interrupteur', async () => {
    loadAdminConfig.mockResolvedValue(charge({}, { features: '01/10/2026 à 09:00' }))
    const { container } = await rendre()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(container.querySelector('.max-w-5xl')).not.toBeNull()
    expect(container.querySelector('[class*="xl:grid-cols-2"]')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Année en cours' })).toBeNull()
    expect(within(carte('Période affichée')).getByText('Modifié le 01/10/2026 à 09:00')).toBeDefined()
    expect(within(carte('Période affichée')).getByRole('switch', { name: 'Afficher l’année en cours' })).toBeDefined()
    // Story backlog-sommaire-11a (AC8) : la carte « Regroupement par section » est partie avec sa clé.
    expect(screen.queryByRole('heading', { name: 'Regroupement par section' })).toBeNull()
    expect(screen.queryByTestId('sections-groupement-config')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Enregistrer/ })).toBeNull()
  })
})

describe('Présentation des fiches : un seul lot, avec les versions (AC2, AC3, AC9)', () => {
  it('l’année et l’année en cours : UN lot, deux fragments de `features` à la même valeur complète', async () => {
    await rendre()
    fireEvent.change(screen.getByLabelText('Année de début par défaut'), { target: { value: '2001' } })
    fireEvent.click(anneeEnCours())
    enregistrer()

    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    const lot = saveMany.mock.calls[0][0]
    const entree = (cle: string) => lot.find((c) => c.key === cle)!
    expect(lot.map((c) => c.key)).toEqual(['features_annee_debut', 'features_territoire'])
    expect(entree('features_annee_debut').data).toEqual({ default_year_start: 2001 })
    expect(entree('features_territoire').data).toEqual({ show_incomplete_year: true })
    // Les deux fragments portent la version de `features`, et la MÊME valeur complète.
    expect(entree('features_annee_debut').version).toBe('v-features')
    expect(entree('features_territoire').version).toBe('v-features')
    for (const cle of ['features_annee_debut', 'features_territoire']) {
      expect(entree(cle).options?.valeurComplete).toMatchObject({ share: true, default_year_start: 2001, show_incomplete_year: true })
    }
  })

  it('l’année en cours seule : un fragment `features_territoire`, et la date de la carte avance', async () => {
    await rendre()
    fireEvent.click(anneeEnCours())
    enregistrer()
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    expect(saveMany.mock.calls[0][0].map((c) => c.key)).toEqual(['features_territoire'])
    await waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
    expect(within(carte('Période affichée')).getByText('Modifié le 05/10/2026 à 14:05')).toBeDefined()
  })

  it('« Annuler » rend la saisie de l’année', async () => {
    loadAdminConfig.mockResolvedValue(charge({ features: { default_year_start: 1990 } }))
    await rendre()
    const champ = screen.getByLabelText('Année de début par défaut') as HTMLInputElement
    expect(champ.value).toBe('1990')
    fireEvent.change(champ, { target: { value: '2001' } })
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect((screen.getByLabelText('Année de début par défaut') as HTMLInputElement).value).toBe('1990'))
  })
})
