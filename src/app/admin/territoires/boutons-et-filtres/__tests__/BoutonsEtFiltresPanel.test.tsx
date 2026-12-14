// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — BoutonsEtFiltresPanel, page « Territoires › Boutons et filtres » (story backlog-admin-14a).
 *
 * Repris de `FonctionnalitesPanel.test.tsx`, onglet Territoires (story 12-2b) : la page charge
 * `features` + `filters_config`, et son enregistrement poste la clé logique `features_territoire`
 * réduite aux feuilles de CETTE page, avec `filters_config`, jamais la clé réelle `features`.
 *
 * Story backlog-admin-10 (AC9) : l'enregistrement passe par la barre (`SaveBar`), qui n'apparaît
 * qu'après une modification et ne poste que les clés modifiées.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within } from '@testing-library/react'

// dnd-kit mocké (le rendu DndContext/Sortable n'est pas l'objet du test)
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  closestCenter: vi.fn(),
  // backlog-filtres-territoire-sections-avancees : mode 2 sections de SortableToggleList.
  closestCorners: vi.fn(),
  useDroppable: vi.fn(() => ({ setNodeRef: vi.fn(), isOver: false })),
  PointerSensor: vi.fn(),
  KeyboardSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn(() => []),
}))
vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  verticalListSortingStrategy: vi.fn(),
  useSortable: () => ({
    attributes: {}, listeners: {}, setNodeRef: vi.fn(), transform: null, transition: '', isDragging: false,
  }),
  arrayMove: vi.fn((arr) => arr),
  sortableKeyboardCoordinates: vi.fn(),
}))
vi.mock('@dnd-kit/utilities', () => ({ CSS: { Transform: { toString: () => '' } } }))

const save = vi.fn(async () => ({ updated_at: new Date('2026-06-12T10:00:00Z') }))
/** Les lots reçus tels quels (la version d'une entrée n'est pas relayée à `save`). */
const lots: { key: string; version?: string | null }[][] = []
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    // Story backlog-admin-06 : le lot est simulé par des `save` successifs (cf. le helper).
    saveMany: (changes: Parameters<ReturnType<typeof saveManyParSave>>[0], reglages?: { silencieux?: boolean }) => {
      lots.push(changes)
      return saveManyParSave(save)(changes, reglages)
    },
    dernierEchec: () => null,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    // Story BAS-3 (AC13) — le hook expose désormais si le dernier `save` s'est heurté au refus
    // du bac à sable. Faux ici : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox: () => false,
  }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

import { BoutonsEtFiltresPanel, CLES_FEATURES_BOUTONS } from '../BoutonsEtFiltresPanel'
import { territoireFeatureOverridesSchema } from '@/lib/adminSchemas'
import { MARQUE_CARTE_MODIFIEE } from '@/components/admin/kit'

const EMPTY_CONFIG = {
  config: { features: {}, filters_config: [], filters_config_arbre: [], filters_config_fiche: [] },
  updatedAt: {},
}

/** Bascule l'interrupteur d'une action (`AdminToggle` du kit, story backlog-admin-13c). */
const basculerAction = (libelle: string) =>
  // Story backlog-admin-13c : de vrais interrupteurs du kit (`ToggleList`), nommés par leur libellé.
  fireEvent.click(screen.getByRole('switch', { name: libelle }))

/** Bascule la case du premier filtre de la carte « Filtres ». */
const basculerPremierFiltre = () => {
  const carte = screen.getByRole('heading', { name: 'Filtres' }).closest('.modern-card') as HTMLElement
  fireEvent.click(within(carte).getAllByRole('checkbox')[0])
}

beforeEach(() => {
  lots.length = 0
  save.mockReset()
  save.mockImplementation(async () => ({ updated_at: new Date('2026-06-12T10:00:00Z') }))
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(EMPTY_CONFIG)
})

describe('BoutonsEtFiltresPanel — actions des pages territoire et filtres', () => {
  it('charge features + filters_config (libellés territoire)', async () => {
    render(<BoutonsEtFiltresPanel />)
    expect(await screen.findByText('Actions pages territoire')).toBeTruthy()
    // un toggle d'action territoire
    expect(screen.getByText('Partage de lien')).toBeTruthy()
  })

  it('backlog-admin-10 : sans modification, aucune barre ni bouton « Enregistrer »', async () => {
    render(<BoutonsEtFiltresPanel />)
    await screen.findByText('Actions pages territoire')
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
  })

  it('Enregistrer → UN lot features_territoire + filters_config, JAMAIS la clé réelle `features`', async () => {
    render(<BoutonsEtFiltresPanel />)
    await screen.findByText('Actions pages territoire')
    basculerAction('Partage de lien')
    basculerPremierFiltre()
    // Deux feuilles modifiées, une par clé (AC2).
    expect(screen.getByRole('status')).toHaveTextContent('2 modifications non enregistrées')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    const keys = save.mock.calls.map((c) => c[0])
    expect(keys).toEqual(['features_territoire', 'filters_config'])
    // Succès : la barre disparaît.
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull())
  })

  it('backlog-admin-02 (AC2) : le fragment ne porte que les feuilles de l’onglet, avec `valeurComplete`', async () => {
    loadAdminConfig.mockResolvedValue({
      ...EMPTY_CONFIG,
      config: {
        ...EMPTY_CONFIG.config,
        // Un état chargé qui porte aussi les réglages d'autres écrans : ils ne doivent JAMAIS partir.
        features: { share: true, download: true, fiche: { chart_table: true }, show_apropos_especes: false, default_year_start: 1990 },
      },
    })
    render(<BoutonsEtFiltresPanel />)
    await screen.findByText('Actions pages territoire')
    // L'état chargé est affiché (le toggle « Partage de lien » est ON) avant le geste.
    await vi.waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Partage de lien' })).toHaveAttribute('aria-checked', 'true'),
    )
    basculerAction('Téléchargement CSV')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save.mock.calls.some((c) => c[0] === 'features_territoire')).toBe(true))
    const call = save.mock.calls.find((c) => c[0] === 'features_territoire') as unknown as [
      string,
      Record<string, unknown>,
      { valeurComplete: Record<string, unknown> },
    ]
    expect(Object.keys(call[1]).sort()).toEqual([...CLES_FEATURES_BOUTONS].sort())
    expect(call[1].share).toBe(true)
    expect(call[1].download).toBe(false)
    for (const interdite of ['fiche', 'show_apropos_especes', 'default_year_start', 'show_incomplete_year', 'show_header_kpis']) {
      expect(call[1]).not.toHaveProperty(interdite)
    }
    // `valeurComplete` = l'état de l'écran, qui lui porte tout (charge du bac à sable seulement).
    expect(call[2].valeurComplete).toMatchObject({ fiche: { chart_table: true }, default_year_start: 1990 })
    // Seule la clé modifiée part : `filters_config` est intacte.
    expect(save.mock.calls.map((c) => c[0])).toEqual(['features_territoire'])
  })

  it('backlog-admin-02 : un refus RÉEL de `features_territoire` arrête le lot, et la barre reste', async () => {
    save.mockImplementationOnce(async () => null as never)
    render(<BoutonsEtFiltresPanel />)
    await screen.findByText('Actions pages territoire')
    basculerAction('Partage de lien')
    basculerPremierFiltre()
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(save.mock.calls.map((c) => c[0])).toEqual(['features_territoire'])
    // AC4 : échec, rien ne bouge.
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('2 modifications non enregistrées')
  })

  it('backlog-admin-10 (AC8) : « Prévisualiser » suit la prop serveur', async () => {
    const { unmount } = render(<BoutonsEtFiltresPanel previewDisponible={false} />)
    await screen.findByText('Actions pages territoire')
    basculerAction('Partage de lien')
    expect(screen.queryByRole('button', { name: 'Prévisualiser' })).toBeNull()
    unmount()
    render(<BoutonsEtFiltresPanel previewDisponible />)
    await screen.findByText('Actions pages territoire')
    basculerAction('Partage de lien')
    expect(screen.getByRole('button', { name: 'Prévisualiser' })).toBeInTheDocument()
  })

  it('backlog-admin-02 (AC3) : le fragment n’emploie QUE des clés du schéma strict du serveur', () => {
    // Story backlog-admin-14a : le schéma est partagé avec « Présentation des fiches » et
    // « Territoires › Graphiques » ; la partition exacte est gardée par `inventaireReglagesAdmin`.
    const schema = Object.keys(territoireFeatureOverridesSchema.shape)
    for (const cle of CLES_FEATURES_BOUTONS) expect(schema).toContain(cle)
  })
})

describe('backlog-admin-14a — ce qui a quitté la page', () => {
  it('ni l’année en cours, ni les chiffres de l’en-tête, ni le panneau « À propos », ni le regroupement', async () => {
    render(<BoutonsEtFiltresPanel />)
    await screen.findByText('Actions pages territoire')
    for (const parti of ['Afficher l\'année en cours', 'KPI dans l\'en-tête territoire', 'Panneau « À propos »', 'Regroupement par section']) {
      expect(screen.queryByText(parti), parti).toBeNull()
    }
    // Témoin anti-tautologie : la page rend bien ses propres toggles.
    expect(screen.getByText('Partage de lien')).toBeTruthy()
  })

  it('AC11 — renommages S3-D5 des actions de graphique', async () => {
    render(<BoutonsEtFiltresPanel />)
    await screen.findByText('Actions pages territoire')
    expect(screen.getByText('Explication du graphique')).toBeTruthy()
    expect(screen.getByText('Intégrer un graphique sur un autre site')).toBeTruthy()
    expect(screen.queryByText('Info graphique')).toBeNull()
    expect(screen.queryByText('Code embed graphique')).toBeNull()
  })
})

describe('backlog-admin-14b (AC14) — cartes repliables', () => {
  it('chaque carte se replie par son titre ; repliée et modifiée, elle le dit', async () => {
    render(<BoutonsEtFiltresPanel />)
    await screen.findByText('Actions pages territoire')
    const actions = screen.getByRole('button', { name: 'Actions pages territoire' })
    const filtres = screen.getByRole('button', { name: 'Filtres' })
    for (const b of [actions, filtres]) expect(b).toHaveAttribute('aria-expanded', 'true')

    basculerAction('Partage de lien')
    fireEvent.click(actions)
    fireEvent.click(filtres)
    expect(actions).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('switch', { name: 'Partage de lien' })).toBeNull()
    // Seule la carte modifiée porte la marque ; la barre compte toujours la modification.
    expect(actions).toHaveAccessibleName(`Actions pages territoire ${MARQUE_CARTE_MODIFIEE}`)
    expect(filtres).toHaveAccessibleName('Filtres')
    expect(screen.getByTestId('save-bar')).toHaveTextContent('1 modification non enregistrée')
  })
})

describe('backlog-embed-sites-autorises (AC12, AC15) — sites autorisés à afficher les graphiques', () => {
  const titre = 'Sites autorisés à afficher vos graphiques'

  it('la carte suit « Actions pages territoire » et se charge depuis les props', async () => {
    render(
      <BoutonsEtFiltresPanel
        embedConfig={{ frame_ancestors: ['https://www.gon.fr'] }}
        embedConfigVersion="v1"
        embedConfigModifieLe="02/10/2026 à 14:05"
      />
    )
    await screen.findByText('Actions pages territoire')
    const titres = screen.getAllByRole('heading').map((h) => h.textContent)
    const iActions = titres.findIndex((t) => t?.includes('Actions pages territoire'))
    expect(titres[iActions + 1]).toContain(titre)
    expect(screen.getByText('https://www.gon.fr')).toBeTruthy()
    expect(screen.getByText('02/10/2026 à 14:05', { exact: false })).toBeTruthy()
  })

  it('jamais réglée (null) : liste vide, état vide affiché', async () => {
    render(<BoutonsEtFiltresPanel embedConfig={null} />)
    await screen.findByText(titre)
    expect(screen.getByText(/Aucun site autorisé pour l’instant/)).toBeTruthy()
  })

  it('l’entrée part dans le MÊME lot, sous sa clé de table, avec sa version', async () => {
    // L'option doit être allumée : sinon la carte est grisée et l'ajout refusé (AC15).
    loadAdminConfig.mockResolvedValue({ ...EMPTY_CONFIG, config: { ...EMPTY_CONFIG.config, features: { chart_embed: true } } })
    render(<BoutonsEtFiltresPanel embedConfig={null} embedConfigVersion="v-embed" />)
    await screen.findByText(titre)
    basculerAction('Partage de lien')
    fireEvent.change(screen.getByLabelText('Adresse du site'), { target: { value: 'gon.fr' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(screen.getByRole('status')).toHaveTextContent('2 modifications non enregistrées')
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    // Le lot est atomique : l'ordre de ses entrées ne porte aucun sens.
    expect(save.mock.calls.map((c) => c[0]).sort()).toEqual(['embed_config', 'features_territoire'])
    const appel = save.mock.calls.find((c) => c[0] === 'embed_config') as unknown as [string, unknown]
    // Jamais par `features` : la clé réelle part telle quelle, valeur exacte du brouillon.
    expect(appel[1]).toEqual({ frame_ancestors: ['https://gon.fr'] })
    // Un seul lot, et l'entrée porte la version lue côté serveur (409 si la base a bougé).
    expect(lots).toHaveLength(1)
    expect(lots[0].find((c) => c.key === 'embed_config')?.version).toBe('v-embed')
  })

  it('option « Intégrer un graphique sur un autre site » éteinte dans le brouillon : carte grisée, liste conservée', async () => {
    loadAdminConfig.mockResolvedValue({ ...EMPTY_CONFIG, config: { ...EMPTY_CONFIG.config, features: { chart_embed: true } } })
    render(<BoutonsEtFiltresPanel embedConfig={{ frame_ancestors: ['https://www.gon.fr'] }} />)
    await screen.findByText(titre)
    await vi.waitFor(() => expect(screen.getByLabelText('Adresse du site')).not.toBeDisabled())
    basculerAction('Intégrer un graphique sur un autre site')
    expect(screen.getByLabelText('Adresse du site')).toBeDisabled()
    expect(screen.getByText('Activez l’option ci-dessus pour choisir les sites autorisés.')).toBeTruthy()
    expect(screen.getByText('https://www.gon.fr')).toBeTruthy()
  })

  it('instance protégée par mot de passe (prop serveur) : l’encart est là', async () => {
    render(<BoutonsEtFiltresPanel embedConfig={null} barriereActive />)
    await screen.findByText(titre)
    expect(screen.getByText(/protégé par un mot de passe/)).toBeTruthy()
  })
})
