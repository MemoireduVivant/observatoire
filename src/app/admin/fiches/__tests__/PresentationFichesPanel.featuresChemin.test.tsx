// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-02-bas-features-chemin` : l'enregistrement de l'année de début, venue de
 * l'Accueil sur « Présentation des fiches » (story backlog-admin-14a). 14a, AC7 : l'année en cours
 * s'écrit par `features_territoire` réduite à sa seule feuille.
 *
 * AC1 : le POST porte une clé LOGIQUE et le fragment `{ default_year_start }` seul, avec
 * `valeurComplete` = l'état `features` de l'écran. AC4 : jamais la clé réelle `features`.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { saveManyParSave } from '@/test/saveManyParSave'

const mockSave = vi.fn(async () => ({ updated_at: new Date() }))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save: mockSave,
    // Story backlog-admin-06 : le lot est simulé par des `save` successifs (cf. le helper).
    saveMany: saveManyParSave(mockSave),
    notify: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    dernierRefusSandbox: () => false,
  }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

import { PresentationFichesPanel } from '../PresentationFichesPanel'

// L'état `features` que l'écran a chargé à l'ouverture : il porte déjà `fiche` et le « À propos »,
// que l'enregistrement de l'année ne doit JAMAIS réécrire.
const FEATURES = {
  share: true,
  download: false,
  comparison: true,
  fiche: { chart_table: true },
  show_apropos_especes: false,
  default_year_start: null,
} as never

async function renderHome(features: Record<string, unknown> = FEATURES as Record<string, unknown>) {
  loadAdminConfig.mockResolvedValue({ config: { features }, updatedAt: {} })
  render(<PresentationFichesPanel />)
  await screen.findByLabelText('Année de début par défaut')
  await act(async () => {})
}

async function enregistrer() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
  })
}

async function enregistrerAnnee(valeur: string) {
  fireEvent.change(screen.getByLabelText('Année de début par défaut'), { target: { value: valeur } })
  await enregistrer()
}

beforeEach(() => {
  mockSave.mockClear()
  mockSave.mockResolvedValue({ updated_at: new Date() })
})

describe('AC1 · l’année de début s’écrit par sa clé logique, fragment seul', () => {
  it('poste `features_annee_debut` avec `{ default_year_start }` seul et la valeur complète de l’écran', async () => {
    await renderHome()
    await enregistrerAnnee('1995')
    expect(mockSave).toHaveBeenCalledTimes(1)
    const [cle, fragment, options] = mockSave.mock.calls[0] as unknown as [string, unknown, { valeurComplete: unknown }]
    expect(cle).toBe('features_annee_debut')
    expect(fragment).toEqual({ default_year_start: 1995 })
    // L'état de l'écran : la valeur chargée (fusionnée sur les défauts d'écran), l'année saisie.
    // Ce qui compte : les réglages d'AUTRES écrans y sont, intacts (la charge les emporte).
    expect(options.valeurComplete).toMatchObject({
      share: true,
      download: false,
      comparison: true,
      fiche: { chart_table: true },
      show_apropos_especes: false,
      default_year_start: 1995,
      show_incomplete_year: false,
    })
  })

  it('champ vide ⇒ `null` (toutes les années), toujours fragment seul', async () => {
    // Une année en base, sinon vider le champ ne changerait rien et rien ne partirait.
    await renderHome({ ...(FEATURES as Record<string, unknown>), default_year_start: 2010 })
    await enregistrerAnnee('')
    const [cle, fragment] = mockSave.mock.calls[0] as unknown as [string, unknown]
    expect(cle).toBe('features_annee_debut')
    expect(fragment).toEqual({ default_year_start: null })
  })

  it('AC4 · aucun appel à la clé réelle `features`', async () => {
    await renderHome()
    await enregistrerAnnee('2001')
    expect(mockSave.mock.calls.map((c) => (c as unknown[])[0])).not.toContain('features')
  })
})

describe('backlog-admin-14a / AC7 · l’année en cours s’écrit par son seul chemin', () => {
  it('basculer « Afficher l’année en cours » poste `features_territoire` réduite à `show_incomplete_year`', async () => {
    await renderHome()
    fireEvent.click(screen.getByRole('switch', { name: /afficher l’année en cours/i }))
    await enregistrer()
    expect(mockSave).toHaveBeenCalledTimes(1)
    const [cle, fragment] = mockSave.mock.calls[0] as unknown as [string, unknown]
    expect(cle).toBe('features_territoire')
    expect(fragment, 'aucune autre feuille de `features` ne part').toEqual({ show_incomplete_year: true })
  })

  it('l’année et l’année en cours changées ensemble : deux fragments, jamais la clé réelle', async () => {
    await renderHome()
    fireEvent.change(screen.getByLabelText('Année de début par défaut'), { target: { value: '2005' } })
    fireEvent.click(screen.getByRole('switch', { name: /afficher l’année en cours/i }))
    await enregistrer()
    const appels = mockSave.mock.calls.map((c) => [(c as unknown[])[0], (c as unknown[])[1]])
    expect(appels).toEqual([
      ['features_annee_debut', { default_year_start: 2005 }],
      ['features_territoire', { show_incomplete_year: true }],
    ])
  })

  it('rien n’a bougé ⇒ aucun POST', async () => {
    await renderHome()
    // Story backlog-admin-13c : sans modification, la barre n'existe pas.
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(mockSave).not.toHaveBeenCalled()
  })
})
