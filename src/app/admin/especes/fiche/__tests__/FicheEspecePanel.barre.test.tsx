// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13c : « Espèces › Fiche espèce et taxon » passe au kit et à la barre.
 *
 * Quatre cartes, une clé chacune (`features` par sa clé logique `features_fiche`,
 * `filters_config_fiche`, `fiche_config`, `statuts_config`) : un brouillon, un lot, chaque entrée
 * avec la version lue ; une date par carte, mise à jour après le succès.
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
  usePathname: () => '/admin/especes/fiche',
  useRouter: () => ({ push: vi.fn() }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

const INVENTAIRE = {
  listes: [{ cle: 'LRN|TERFXFR', libelle: 'Liste rouge nationale', niveauAdmin: null, nbTaxons: 10, nbExclusifs: 0 }],
  familles: [{ cle: 'Protection', libelle: 'Protection', niveauAdmin: null, nbTaxons: 5, nbExclusifs: 0 }],
  nbTaxonsAvecBloc: 12,
}
vi.mock('@/lib/statutsConfigServer', () => ({ getInventaireStatuts: vi.fn(async () => INVENTAIRE) }))
vi.mock('@/lib/sandboxAdmin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sandboxAdmin')>()),
  isSandboxAdminEnabled: () => false,
}))

import { FicheEspecePanel } from '../FicheEspecePanel'
import FicheEspecePage from '../page'

const VERSIONS = {
  features: 'v-features',
  filters_config_fiche: 'v-filtres',
  fiche_config: 'v-fiche',
  statuts_config: 'v-statuts',
}

function charge(updatedAt: Record<string, string> = {}) {
  return {
    config: {
      features: {},
      filters_config: [],
      filters_config_arbre: [],
      filters_config_fiche: [],
      statuts_config: { carte: { pilule: false } },
    },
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
  render(<FicheEspecePanel inventaireStatuts={INVENTAIRE} />)
  await screen.findByTestId('actions-especes-toggles')
  await act(async () => {})
}

const carte = (titre: string) => screen.getByRole('heading', { name: titre }).closest('.modern-card') as HTMLElement
const enregistrer = () =>
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))

const CARTES = [
  ['Actions pages espèce', 'features'],
  ['Filtres fiche taxon', 'filters_config_fiche'],
  ['Comportement sur les gros taxons', 'fiche_config'],
  ['Statuts de conservation sur la fiche', 'statuts_config'],
] as const

describe('Fiche espèce et taxon : structure (AC6)', () => {
  it('un seul h1, `max-w-5xl`, la phrase-contrat, aucune grille de page', async () => {
    const { container } = render(await FicheEspecePage())
    await screen.findByTestId('actions-especes-toggles')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Fiche espèce et taxon')
    expect(container.querySelector('.max-w-5xl')).not.toBeNull()
    expect(container.querySelector('[class*="xl:grid-cols-2"]')).toBeNull()
    expect(screen.getByText(/^Ce que vos visiteurs voient : /)).toBeDefined()
  })

  it('chaque carte porte la date de la clé qu’elle écrit, et une seule', async () => {
    loadAdminConfig.mockResolvedValue(
      charge({
        features: '01/10/2026 à 09:00',
        filters_config_fiche: '02/10/2026 à 10:00',
        fiche_config: '03/10/2026 à 11:00',
        statuts_config: '04/10/2026 à 12:00',
      }),
    )
    await rendre()
    const attendu: Record<string, string> = {
      features: '01/10/2026 à 09:00',
      filters_config_fiche: '02/10/2026 à 10:00',
      fiche_config: '03/10/2026 à 11:00',
      statuts_config: '04/10/2026 à 12:00',
    }
    for (const [titre, cle] of CARTES) {
      expect(within(carte(titre)).getByText(`Modifié le ${attendu[cle]}`)).toBeDefined()
      expect(within(carte(titre)).getAllByText(/Modifié le/)).toHaveLength(1)
    }
  })

  it('le masque du bouton « Activer les filtres » est un interrupteur du kit', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('button', { name: /Avancé/ }))
    expect(screen.getByRole('switch', { name: 'Masquer le bouton « Activer les filtres »' })).toHaveAttribute(
      'aria-checked',
      'false',
    )
  })
})

describe('Fiche espèce et taxon : un seul lot, avec les versions (AC2, AC3)', () => {
  it('quatre cartes modifiées partent en UN `saveMany`, chaque entrée avec la version de sa clé de table', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('switch', { name: 'Vue tableau graphique' }))
    fireEvent.click(screen.getByRole('radio', { name: /Priorité à la fluidité/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /^Protection/ }))
    // Un filtre de la fiche désactivé : la première case « Activée » de la liste triable.
    fireEvent.click(within(carte('Filtres fiche taxon')).getAllByRole('checkbox')[0])
    enregistrer()

    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    const lot = saveMany.mock.calls[0][0]
    const entree = (cle: string) => lot.find((c) => c.key === cle)!
    expect(lot.map((c) => c.key).sort()).toEqual(['features_fiche', 'fiche_config', 'filters_config_fiche', 'statuts_config'])
    expect(entree('features_fiche').version).toBe('v-features')
    expect(entree('filters_config_fiche').version).toBe('v-filtres')
    expect(entree('fiche_config').version).toBe('v-fiche')
    expect(entree('statuts_config').version).toBe('v-statuts')
    // Valeurs de l'ancien écran (AC9) : la moitié `fiche` entière, la moitié `carte` telle qu'en base.
    expect(entree('features_fiche').data).toEqual({ chart_table: true })
    expect(entree('fiche_config').data).toEqual({ donnees_volumineuses_threshold: 20_000, optin_interactivite_masque: true })
    expect(entree('statuts_config').data).toEqual({
      carte: { pilule: false },
      fiche: { listes_masquees: [], familles_masquees: ['Protection'] },
    })
  })

  it('après le succès, la barre disparaît et la carte écrite prend la date du lot', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('radio', { name: /Priorité à la fluidité/ }))
    enregistrer()
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    await waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
    expect(within(carte('Comportement sur les gros taxons')).getByText('Modifié le 05/10/2026 à 14:05')).toBeDefined()
    expect(within(carte('Actions pages espèce')).queryByText(/Modifié le/)).toBeNull()
  })

  it('« Tout garder interactif » écrit la valeur déjà stockée : coché, mais aucune modification', async () => {
    await rendre()
    const interactif = screen.getByRole('radio', { name: /Tout garder interactif/ }) as HTMLInputElement
    fireEvent.click(interactif)
    expect(interactif.checked).toBe(true)
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('« Annuler » rend le palier et le seuil saisi', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('radio', { name: /Priorité à la fluidité/ }))
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Annuler' }))
    await waitFor(() =>
      expect((screen.getByRole('radio', { name: /Équilibré/ }) as HTMLInputElement).checked).toBe(true),
    )
    fireEvent.click(screen.getByRole('button', { name: /Avancé/ }))
    expect((screen.getByLabelText("Seuil d'observations de bascule en lecture seule") as HTMLInputElement).value).toBe(
      '60000',
    )
  })
})
