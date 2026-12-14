// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13c : « Espèces › Page Espèces » passe au kit et à la barre d'enregistrement.
 *
 * Une page, un brouillon, une barre, un lot : le panneau (composition, filtres de l'arbre, pastille)
 * et le composeur de l'arbre (`representations_config`) enregistrent ENSEMBLE, chaque entrée avec
 * la version lue. Chaque carte qui écrit une clé porte sa date ; la carte « Composition » en écrit
 * deux (`features` par sa clé logique, `statuts_config`) et date par la plus récente.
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
  usePathname: () => '/admin/especes',
  useRouter: () => ({ push: vi.fn() }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

// La page serveur lit l'inventaire des statuts et la présence d'espèces exotiques en base.
vi.mock('@/lib/statutsConfigServer', () => ({
  getInventaireStatuts: vi.fn(async () => ({ listes: [], familles: [], nbTaxonsAvecBloc: 0 })),
}))
vi.mock('@/lib/raccourcisServer', () => ({ getRaccourciEeeDisponible: vi.fn(async () => null) }))
vi.mock('@/lib/sandboxAdmin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sandboxAdmin')>()),
  isSandboxAdminEnabled: () => false,
}))

import { PageEspecesPanel } from '../PageEspecesPanel'
import PageEspecesPage from '../page'
import { MARQUE_CARTE_MODIFIEE } from '@/components/admin/kit'

const VERSIONS = {
  features: 'v-features',
  filters_config_arbre: 'v-arbre',
  statuts_config: 'v-statuts',
  representations_config: 'v-repr',
}

function charge(updatedAt: Record<string, string> = {}) {
  return {
    config: { features: {}, filters_config: [], filters_config_arbre: [], filters_config_fiche: [] },
    updatedAt,
    versions: VERSIONS,
  }
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(charge())
})

async function rendre() {
  render(<PageEspecesPanel />)
  await screen.findByTestId('arbre-composer')
  await act(async () => {})
}

/** La carte dont le titre (h2) porte ce nom. */
const carte = (titre: string) => screen.getByRole('heading', { name: titre }).closest('.modern-card') as HTMLElement

const enregistrer = () =>
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))

async function lotPoste(): Promise<ChangementAdmin[]> {
  await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
  return saveMany.mock.calls[0][0]
}

const CARTES_DATEES = [
  'Composition de la page Espèces',
  'Filtres arbre du vivant',
  'Vos représentations',
  'Densité de la Couronne',
  'Recul maximal',
  'Arbre filtré',
]

describe('Page Espèces : structure (AC6)', () => {
  it('un seul h1, `max-w-5xl`, la phrase-contrat, aucune grille de page', async () => {
    const { container } = render(await PageEspecesPage())
    await screen.findByTestId('arbre-composer')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Page Espèces')
    expect(container.querySelector('.max-w-5xl')).not.toBeNull()
    expect(container.querySelector('[class*="xl:grid-cols-2"]')).toBeNull()
    expect(screen.getByText(/^Ce que vos visiteurs voient : /)).toBeDefined()
  })

  it('chaque carte qui écrit une clé porte sa date, et une seule', async () => {
    loadAdminConfig.mockResolvedValue(
      charge({
        features: '01/10/2026 à 09:00',
        statuts_config: '03/10/2026 à 08:00',
        filters_config_arbre: '02/10/2026 à 10:00',
        representations_config: '04/10/2026 à 11:00',
      }),
    )
    await rendre()
    // « Composition » écrit `features` et `statuts_config` : la plus récente des deux.
    expect(within(carte('Composition de la page Espèces')).getByText('Modifié le 03/10/2026 à 08:00')).toBeDefined()
    expect(within(carte('Filtres arbre du vivant')).getByText('Modifié le 02/10/2026 à 10:00')).toBeDefined()
    for (const titre of ['Vos représentations', 'Densité de la Couronne', 'Recul maximal', 'Arbre filtré']) {
      expect(within(carte(titre)).getByText('Modifié le 04/10/2026 à 11:00')).toBeDefined()
    }
    for (const titre of CARTES_DATEES) expect(within(carte(titre)).getAllByText(/Modifié le/)).toHaveLength(1)
    // « Points de départ » n'écrit aucune clé à elle : pas de date.
    expect(within(carte('Points de départ')).queryByText(/Modifié le/)).toBeNull()
  })

  it('aucun bouton d’enregistrement local, ni barre avant une modification ; « Voir en direct » gardé', async () => {
    await rendre()
    expect(screen.queryByRole('button', { name: /^Enregistrer/ })).toBeNull()
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(screen.getByTestId('voir-en-direct')).toHaveAttribute('href', '/especes')
  })

  it('les interrupteurs de la page sont de vrais `role="switch"` (À propos, pastille, une vue par carte)', async () => {
    await rendre()
    expect(screen.getByRole('switch', { name: 'Panneau « À propos »' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: 'Pastille Liste rouge sur les cards' })).toHaveAttribute('aria-checked', 'true')
    expect(within(screen.getByTestId('composer-card-table')).getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  })
})

describe('Page Espèces : un seul lot, avec les versions (AC2, AC3)', () => {
  it('quatre cartes modifiées partent en UN `saveMany`, chaque entrée avec la version de sa clé de table', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('switch', { name: 'Panneau « À propos »' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Pastille Liste rouge sur les cards' }))
    fireEvent.change(screen.getByTestId('n-raccourci_nouvelles'), { target: { value: '3' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Ouvrir sur « Tableau »' }))
    })
    expect(within(screen.getByTestId('save-bar')).getByText('4 modifications non enregistrées')).toBeDefined()
    enregistrer()

    const lot = await lotPoste()
    expect(lot.map((c) => c.key).sort()).toEqual(
      ['features_especes', 'filters_config_arbre', 'representations_config', 'statuts_config'].sort(),
    )
    const entree = (cle: string) => lot.find((c) => c.key === cle)!
    // La clé logique porte la version de sa clé de TABLE `features`.
    expect(entree('features_especes').version).toBe('v-features')
    expect(entree('filters_config_arbre').version).toBe('v-arbre')
    expect(entree('statuts_config').version).toBe('v-statuts')
    expect(entree('representations_config').version).toBe('v-repr')
    // Valeurs identiques à celles de l'ancien écran (AC9).
    expect(entree('features_especes').data).toEqual({ show_apropos_especes: false })
    expect(entree('features_especes').options?.valeurComplete).toMatchObject({ show_apropos_especes: false })
    expect(entree('statuts_config').data).toEqual({ carte: { pilule: false, liste_preferee: null } })
    expect(entree('representations_config').data).toMatchObject({ default: 'table' })
  })

  it('après le succès, la barre disparaît et chaque carte écrite prend la date du lot', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('switch', { name: 'Panneau « À propos »' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Ouvrir sur « Tableau »' }))
    })
    enregistrer()
    await lotPoste()
    await waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
    expect(within(carte('Composition de la page Espèces')).getByText('Modifié le 05/10/2026 à 14:05')).toBeDefined()
    expect(within(carte('Arbre filtré')).getByText('Modifié le 05/10/2026 à 14:05')).toBeDefined()
    // La carte des filtres n'a rien écrit : toujours sans date.
    expect(within(carte('Filtres arbre du vivant')).queryByText(/Modifié le/)).toBeNull()
  })

  it('« Annuler » rend tout le brouillon de la page, composeur compris', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('switch', { name: 'Panneau « À propos »' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Ouvrir sur « Tableau »' }))
    })
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(screen.getByRole('switch', { name: 'Panneau « À propos »' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Ouvrir sur « Arbre »' })).toHaveAttribute('aria-checked', 'true')
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('un aller-retour sur le panneau « À propos » ne compte aucune modification', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('switch', { name: 'Panneau « À propos »' }))
    expect(screen.getByTestId('save-bar')).toBeDefined()
    fireEvent.click(screen.getByRole('switch', { name: 'Panneau « À propos »' }))
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

describe('Story backlog-admin-14b (AC14) : cartes repliables', () => {
  const TOUTES = ['Points de départ', ...CARTES_DATEES]
  const bouton = (titre: string) => screen.getByRole('button', { name: new RegExp(`^${titre}`) })

  it('les sept cartes se replient par leur titre ; seules les repliées modifiées le disent', async () => {
    await rendre()
    for (const titre of TOUTES) expect(bouton(titre), titre).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(screen.getByRole('switch', { name: 'Panneau « À propos »' }))
    act(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Ouvrir sur « Tableau »' }))
    })
    for (const titre of TOUTES) fireEvent.click(bouton(titre))

    for (const titre of TOUTES) expect(bouton(titre), titre).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('switch', { name: 'Panneau « À propos »' })).toBeNull()
    for (const titre of ['Composition de la page Espèces', 'Vos représentations']) {
      expect(bouton(titre), titre).toHaveAccessibleName(`${titre} ${MARQUE_CARTE_MODIFIEE}`)
    }
    for (const titre of ['Points de départ', 'Filtres arbre du vivant', 'Densité de la Couronne', 'Recul maximal', 'Arbre filtré']) {
      expect(bouton(titre), titre).toHaveAccessibleName(titre)
    }
    // Déplier rend le réglage, toujours modifié.
    fireEvent.click(bouton('Composition de la page Espèces'))
    expect(screen.getByRole('switch', { name: 'Panneau « À propos »' })).toHaveAttribute('aria-checked', 'false')
  })
})
