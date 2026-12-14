// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — FonctionsEnTestPanel (story backlog-admin-14a, AC10) : `beta_features` sur sa page.
 *
 * Repris de `PartagePageClient.test.tsx` (story 14-5, AC12 et AC13), où la section vivait :
 *  - un seul interrupteur par capacité (§4ter : un objet, un endroit) ;
 *  - l'écran dit que les flags s'appliquent aux DEUX surfaces ;
 *  - l'enregistrement écrit `beta_features`, et JAMAIS `share_config`.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { saveManyParSave } from '@/test/saveManyParSave'

const save = vi.fn(async () => ({ updated_at: new Date('2026-10-03T10:00:00Z') }))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    // Story backlog-admin-13c : la barre enregistre par un lot (simulé par des `save` successifs).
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

import { FonctionsEnTestPanel } from '../FonctionsEnTestPanel'
import { LIBELLES_AFFICHAGE_SECTIONS as L } from '../../_graphiques/affichageSectionsLibelles'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import { BLOCS_FICHE_EN_CONSTRUCTION, DISPOSITIONS_EN_CONSTRUCTION } from '@/components/admin/EnConstruction'

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue({
    config: { beta_features: { pdf: false, fiche_synthese: false, presentation: false } },
    updatedAt: { beta_features: '01/10/2026 à 09:00' },
    versions: { beta_features: 'v-beta' },
  })
})

async function rendre() {
  render(<FonctionsEnTestPanel />)
  await screen.findByTestId('fonctions-en-test')
}

describe('un interrupteur par capacité, une seule fois', () => {
  it.each(['PDF', 'Fiche synthèse', 'Mode présentation'])('« %s » a un seul interrupteur', async (label) => {
    await rendre()
    expect(screen.getAllByRole('switch', { name: label })).toHaveLength(1)
  })

  it('dit explicitement que les flags s’appliquent aux DEUX surfaces', async () => {
    // Le bug que D8 évite : `beta_features` n'a aucun scope de surface. Basculer « PDF » change le
    // territoire ET les fiches : ça doit être annoncé, jamais subi.
    await rendre()
    expect(screen.getByText(/s’appliquent aux deux surfaces/i)).toBeDefined()
  })
})

describe('ce qui est écrit', () => {
  it('basculer « PDF » puis enregistrer écrit `beta_features`, jamais `share_config`', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('switch', { name: 'PDF' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith('beta_features', { pdf: true, fiche_synthese: false, presentation: false })
    expect(save.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['beta_features'])
  })
})

describe('story backlog-admin-13c : la barre d’enregistrement', () => {
  it('aucun bouton local ni barre avant une modification ; la carte porte sa date', async () => {
    await rendre()
    expect(screen.queryByRole('button', { name: /^Enregistrer/ })).toBeNull()
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(screen.getByText('Modifié le 01/10/2026 à 09:00')).toBeDefined()
  })

  it('après le succès, la date suit le formateur unique (fuseau de Paris)', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('switch', { name: 'PDF' }))
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    // `saveManyParSave` relaie la date rendue par `save` : 10:00 UTC, 12:00 à Paris (heure d'été).
    await waitFor(() => expect(screen.getByText('Modifié le 03/10/2026 à 12:00')).toBeDefined())
  })

  it('un aller-retour ne compte aucune modification', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('switch', { name: 'PDF' }))
    fireEvent.click(screen.getByRole('switch', { name: 'PDF' }))
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

describe('la carte « En construction » : des fonctions réglables ailleurs, en lecture seule', () => {
  const carte = () => screen.getByTestId('en-construction')
  const noms = () => within(carte()).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
  const liens = () =>
    within(carte())
      .getAllByRole('link')
      .map((a) => [a.textContent, a.getAttribute('href')])

  it('nomme le bandeau latéral et « Le saviez-vous ? » sous leur libellé de réglage, et rien d’autre', async () => {
    await rendre()
    expect(noms()).toEqual([L.disposition.options.lateral.libelle, ficheVisuLabel('fiche.capsule')])
    // Les ensembles badgés désignent ce que la carte nomme.
    expect([...DISPOSITIONS_EN_CONSTRUCTION]).toEqual(['lateral'])
    expect([...BLOCS_FICHE_EN_CONSTRUCTION]).toEqual(['fiche.capsule'])
  })

  it('mène au réglage de chaque fonction, un libellé distinct par lien', async () => {
    await rendre()
    expect(liens()).toEqual([
      ['Choisir la disposition des pages territoire', '/admin/territoires/graphiques'],
      ['Choisir la disposition des fiches espèce et taxon', '/admin/especes/graphiques'],
      ['Activer ou désactiver le bloc dans les graphiques des espèces', '/admin/especes/graphiques'],
    ])
  })

  it('n’ajoute aucun interrupteur : la carte n’écrit rien', async () => {
    await rendre()
    expect(within(carte()).queryAllByRole('switch')).toHaveLength(0)
    expect(screen.getAllByRole('switch')).toHaveLength(3)
  })

  it('« Territoires » seul : aucun lien vers les espèces, « Le saviez-vous ? » disparaît', async () => {
    render(<FonctionsEnTestPanel appMode="territoire" />)
    await screen.findByTestId('fonctions-en-test')
    expect(noms()).toEqual(['Bandeau latéral'])
    expect(liens()).toEqual([['Choisir la disposition des pages territoire', '/admin/territoires/graphiques']])
  })

  it('« Espèces » seul : aucun lien vers les territoires', async () => {
    render(<FonctionsEnTestPanel appMode="espece" />)
    await screen.findByTestId('fonctions-en-test')
    expect(noms()).toEqual(['Bandeau latéral', 'Le saviez-vous ?'])
    expect(liens().map(([, href]) => href)).toEqual(['/admin/especes/graphiques', '/admin/especes/graphiques'])
  })

  it('reste affichée quand `beta_features` ne se charge pas', async () => {
    loadAdminConfig.mockRejectedValue(new Error('réseau'))
    render(<FonctionsEnTestPanel />)
    await waitFor(() => expect(screen.getByTestId('en-construction')).toBeDefined())
    expect(screen.queryByTestId('fonctions-en-test')).toBeNull()
  })
})
