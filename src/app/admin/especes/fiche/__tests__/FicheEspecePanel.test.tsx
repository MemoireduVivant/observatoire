// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — FicheEspecePanel, page « Espèces › Fiche espèce et taxon » (story backlog-admin-14a).
 *
 * Repris de `FonctionnalitesPanel.test.tsx`, onglet Espèces (stories 19-12 et opt-in #6) : les
 * actions des graphiques de la fiche (clé logique `features_fiche`, jamais la clé réelle
 * `features`), les filtres de la fiche et le comportement sur les gros taxons (`fiche_config`).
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
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    // Story backlog-admin-06 : le lot est simulé par des `save` successifs (cf. le helper).
    saveMany: saveManyParSave(save),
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

import { FicheEspecePanel } from '../FicheEspecePanel'

const EMPTY_CONFIG = {
  config: { features: {}, filters_config: [], filters_config_arbre: [], filters_config_fiche: [] },
  updatedAt: {},
}

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(EMPTY_CONFIG)
})

describe('FicheEspecePanel — actions des graphiques de la fiche (story 19-12)', () => {
  it('story 19-12 — section Actions rend les 6 toggles chart_* (parité libellés territoire)', async () => {
    render(<FicheEspecePanel />)
    const section = await screen.findByTestId('actions-especes-toggles')
    // Parité textuelle stricte avec FEATURE_LABELS (CHART_FEATURE_LABELS partagé).
    expect(within(section).getByText('Explication du graphique')).toBeTruthy()
    expect(within(section).getByText('Plein écran graphique')).toBeTruthy()
    expect(within(section).getByText('Vue tableau graphique')).toBeTruthy()
    expect(within(section).getByText('Export données graphique')).toBeTruthy()
    expect(within(section).getByText('Export PNG graphique')).toBeTruthy()
    expect(within(section).getByText('Intégrer un graphique sur un autre site')).toBeTruthy()
  })

  it('story 19-12 — état EFFECTIF (cascade flagFiche) : chart_info ON, chart_table/png OFF par défaut', async () => {
    // L'admin affiche l'EFFECTIF que la FICHE rend (AC4), via la MÊME cascade `flagFiche`
    // sur le MÊME objet `features` mergé (globaux backfillés par getAdminConfig). Sur le
    // tenant par défaut, le global `chart_table=false` PRIME sur `DEFAULT_FICHE.table=true`
    // (shadow) → table OFF, comme le confirme le spec E2E chart-menu. Seul `chart_info`
    // (global true) est ON. C'est l'inverse du brut `features.fiche?.*` (ici vide).
    render(<FicheEspecePanel />)
    const section = await screen.findByTestId('actions-especes-toggles')
    // Story backlog-admin-13c : de vrais interrupteurs du kit ; la piste est le premier `span` du bouton.
    const trackOf = (text: string) =>
      within(section).getByRole('switch', { name: text }).querySelector('span') as HTMLElement
    // ON = piste avec background inline à l'encre d'accent du tenant (décision du 2026-10-20,
    // jamais une couleur brute) ; OFF = classe bg-white/20.
    expect(trackOf('Explication du graphique').getAttribute('style') ?? '').toContain('var(--color-accent-ink)')
    expect(trackOf('Vue tableau graphique').className).toContain('bg-white/20')
    expect(trackOf('Export PNG graphique').className).toContain('bg-white/20')
  })

  it('story 19-12 — clic toggle fiche → Enregistrer POST `features_fiche`, JAMAIS `features` global', async () => {
    render(<FicheEspecePanel />)
    const section = await screen.findByTestId('actions-especes-toggles')
    // Bascule « Vue tableau » (effectif OFF par défaut → ON) : pose features.fiche.chart_table=true.
    fireEvent.click(within(section).getByRole('switch', { name: 'Vue tableau graphique' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    // Story backlog-admin-13c : le lot ne porte que ce qui a bougé, `features_fiche`.
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const keys = save.mock.calls.map((c) => c[0])
    expect(keys).toContain('features_fiche')
    // VERROU : jamais la clé `features` globale territoire depuis le contexte especes.
    expect(keys).not.toContain('features')
    const ficheCall = save.mock.calls.find((c) => c[0] === 'features_fiche')
    expect(ficheCall?.[1]).toEqual({ chart_table: true })
  })

  it('sans modification : pas de barre, rien n’est posté (story backlog-admin-13c)', async () => {
    render(<FicheEspecePanel />)
    await screen.findByDisplayValue('Lieu')
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
    expect(save).not.toHaveBeenCalled()
  })

  it('un aller-retour sur un interrupteur d’action ne compte aucune modification', async () => {
    render(<FicheEspecePanel />)
    const section = await screen.findByTestId('actions-especes-toggles')
    fireEvent.click(within(section).getByRole('switch', { name: 'Vue tableau graphique' }))
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
    fireEvent.click(within(section).getByRole('switch', { name: 'Vue tableau graphique' }))
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('le seuil modifié seul : `fiche_config` seul, le couple clampé (valeur d’avant, AC9)', async () => {
    render(<FicheEspecePanel />)
    await screen.findByDisplayValue('Lieu')
    fireEvent.click(screen.getByRole('button', { name: /Avancé/ }))
    const input = screen.getByLabelText("Seuil d'observations de bascule en lecture seule")
    fireEvent.change(input, { target: { value: '30000' } })
    fireEvent.blur(input)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const keys = save.mock.calls.map((c) => c[0])
    expect(keys).toEqual(['fiche_config'])
    const ficheConfigCall = save.mock.calls.find((c) => c[0] === 'fiche_config')
    expect(ficheConfigCall?.[1]).toEqual({ donnees_volumineuses_threshold: 30_000, optin_interactivite_masque: false })
  })
})

describe('FicheEspecePanel — préréglage gros taxons (story opt-in #6)', () => {
  it('AC1/AC6 — 3 paliers radio, « Équilibré » coché par défaut (config absente)', async () => {
    render(<FicheEspecePanel />)
    const equilibre = (await screen.findByRole('radio', { name: /Équilibré/ })) as HTMLInputElement
    // L'effet de chargement dérive le palier après le 1er render → attendre l'état coché.
    await vi.waitFor(() => expect(equilibre.checked).toBe(true))
    expect((screen.getByRole('radio', { name: /Tout garder interactif/ }) as HTMLInputElement).checked).toBe(false)
    expect((screen.getByRole('radio', { name: /Priorité à la fluidité/ }) as HTMLInputElement).checked).toBe(false)
  })

  it('AC2 — le mot « tooLarge » n\'apparaît jamais dans l\'UI', async () => {
    const { container } = render(<FicheEspecePanel />)
    await screen.findByDisplayValue('Lieu') // signal post-effet de chargement (palier + items dérivés)
    // déplie l'accordéon Avancé pour couvrir aussi le détail chiffré
    fireEvent.click(screen.getByRole('button', { name: /Avancé/ }))
    expect(container.textContent).not.toMatch(/tooLarge/i)
  })

  it('AC1/AC3 — sélectionner « Priorité fluidité » → save écrit seuil abaissé + bouton masqué', async () => {
    render(<FicheEspecePanel />)
    await screen.findByDisplayValue('Lieu') // signal post-effet de chargement (palier + items dérivés)
    fireEvent.click(screen.getByRole('radio', { name: /Priorité à la fluidité/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const ficheConfigCall = save.mock.calls.find((c) => c[0] === 'fiche_config')
    expect(ficheConfigCall?.[1]).toEqual({
      donnees_volumineuses_threshold: 20_000,
      optin_interactivite_masque: true,
    })
  })

  it('AC4 — accordéon « Avancé » replié par défaut, révèle le seuil chiffré au clic', async () => {
    render(<FicheEspecePanel />)
    await screen.findByDisplayValue('Lieu') // signal post-effet de chargement (palier + items dérivés)
    expect(
      screen.queryByLabelText("Seuil d'observations de bascule en lecture seule"),
    ).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Avancé/ }))
    expect(
      screen.getByLabelText("Seuil d'observations de bascule en lecture seule"),
    ).toBeTruthy()
  })

  it('AC4/AC5 — édition Avancé hors-palier → état personnalisé (aucun radio coché)', async () => {
    render(<FicheEspecePanel />)
    await screen.findByDisplayValue('Lieu') // signal post-effet de chargement (palier + items dérivés)
    fireEvent.click(screen.getByRole('button', { name: /Avancé/ }))
    const input = screen.getByLabelText("Seuil d'observations de bascule en lecture seule")
    fireEvent.change(input, { target: { value: '30000' } })
    fireEvent.blur(input)
    expect((screen.getByRole('radio', { name: /Équilibré/ }) as HTMLInputElement).checked).toBe(false)
    expect(screen.getByText(/Réglage personnalisé/)).toBeTruthy()
  })

  it('AC4 — config « fluidité » chargée → palier « Priorité fluidité » coché (synchro inverse)', async () => {
    loadAdminConfig.mockResolvedValue({
      config: {
        ...EMPTY_CONFIG.config,
        fiche_config: { donnees_volumineuses_threshold: 20_000, optin_interactivite_masque: true },
      },
      updatedAt: {},
    })
    render(<FicheEspecePanel />)
    const fluidite = (await screen.findByRole('radio', {
      name: /Priorité à la fluidité/,
    })) as HTMLInputElement
    await vi.waitFor(() => expect(fluidite.checked).toBe(true))
  })
})
