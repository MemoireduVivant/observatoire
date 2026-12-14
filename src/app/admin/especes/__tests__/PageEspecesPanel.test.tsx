// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — PageEspecesPanel, page « Espèces › Page Espèces » (story backlog-admin-14a).
 *
 * Repris de `FonctionnalitesPanel.test.tsx`, onglet Espèces (stories 12-2b, backlog-filtres-especes-2,
 * backlog-apropos-especes-optionnel) : les filtres de l'arbre du vivant et le panneau « À propos »,
 * qui s'écrit par la clé logique `features_especes`, jamais par la clé réelle `features`.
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

import { PageEspecesPanel } from '../PageEspecesPanel'

const EMPTY_CONFIG = {
  config: { features: {}, filters_config: [], filters_config_arbre: [], filters_config_fiche: [] },
  updatedAt: {},
}

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(EMPTY_CONFIG)
})

describe('PageEspecesPanel — filtres de l’arbre du vivant (story 12-2b)', () => {
  it('rend la composition, les filtres de l’arbre et la pastille ; rien de la fiche (backlog-admin-14a)', async () => {
    render(<PageEspecesPanel />)
    await screen.findByText('Filtres arbre du vivant')
    expect(screen.getByText('Composition de la page Espèces')).toBeTruthy()
    // Story backlog-admin-13c : la pastille des cards vit dans la carte « Composition ».
    expect(screen.getByRole('switch', { name: 'Pastille Liste rouge sur les cards' })).toBeTruthy()
    // Partis sur « Fiche espèce et taxon ».
    expect(screen.queryByText('Actions pages espèce')).toBeNull()
    expect(screen.queryByText('Filtres fiche taxon')).toBeNull()
    expect(screen.queryByText('Comportement sur les gros taxons')).toBeNull()
  })

  it('section arbre : les libellés du registre arbre', async () => {
    render(<PageEspecesPanel />)
    // labels du registre arbre (resync depuis FILTER_REGISTRY)
    expect(await screen.findByDisplayValue('Règne taxonomique')).toBeTruthy()
    expect(screen.getByDisplayValue("Groupe d'espèces (Oiseaux, Insectes…)")).toBeTruthy()
  })

  it('backlog-filtres-especes-2 (AC4) — section arbre groupée : Quoi, Statut, Quand, Où, Liste, Raccourcis', async () => {
    render(<PageEspecesPanel />)
    await screen.findByTestId('arbre-groupe-quoi')
    const ids = ['quoi', 'statut', 'quand', 'ou', 'liste', 'raccourcis']
    for (const id of ids) expect(screen.getByTestId(`arbre-groupe-${id}`)).toBeTruthy()
    const titres = ids.map((id) => within(screen.getByTestId(`arbre-groupe-${id}`)).getByRole('heading').textContent)
    expect(titres).toEqual(['Quoi', 'Statut', 'Quand', 'Où', 'Liste', 'Raccourcis'])
    expect(within(screen.getByTestId('arbre-groupe-quoi')).getByDisplayValue('Groupe taxonomique')).toBeTruthy()
    expect(within(screen.getByTestId('arbre-groupe-statut')).getByDisplayValue('Liste rouge mondiale')).toBeTruthy()
    expect(within(screen.getByTestId('arbre-groupe-ou')).getByDisplayValue("Lieu d'observation")).toBeTruthy()
    expect(within(screen.getByTestId('arbre-groupe-liste')).getByDisplayValue('Tri de la liste')).toBeTruthy()
    expect(within(screen.getByTestId('arbre-groupe-raccourcis')).getAllByRole('textbox')).toHaveLength(5)
  })

  it('backlog-filtres-especes-2 — un N modifié : 21 entrées, seuls les six rangs allumés, ordre réindexé', async () => {
    render(<PageEspecesPanel />)
    await screen.findByTestId('arbre-groupe-quoi')
    // Story backlog-admin-13c : rien n'est posté sans modification ; un N suffit à poster la liste.
    fireEvent.change(screen.getByTestId('n-raccourci_non_revues'), { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save.mock.calls.some((c) => c[0] === 'filters_config_arbre')).toBe(true))
    const items = save.mock.calls.find((c) => c[0] === 'filters_config_arbre')![1] as { key: string; enabled: boolean; order: number }[]
    expect(items).toHaveLength(21)
    expect(items.filter((i) => i.enabled).map((i) => i.key)).toEqual(['regne', 'phylum', 'classe', 'ordre', 'famille', 'group2_inpn'])
    expect(items.map((i) => i.order)).toEqual(items.map((_, i) => i))
  })

  it('sans modification : pas de barre, rien n’est posté (story backlog-admin-13c)', async () => {
    render(<PageEspecesPanel />)
    await screen.findByTestId('arbre-groupe-quoi')
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
  })

  it('un filtre de l’arbre modifié : `filters_config_arbre` seul, ni `features` ni `statuts_config`', async () => {
    render(<PageEspecesPanel />)
    await screen.findByTestId('arbre-groupe-quoi')
    fireEvent.change(screen.getByTestId('n-raccourci_nouvelles'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(save.mock.calls.map((c) => c[0])).toEqual(['filters_config_arbre'])
  })
})

// ─── Panneau « À propos » de /especes (backlog-apropos-especes-optionnel) ──────
//
// Arbitrage PO du 2026-07-27, après revue : ce toggle pilote une surface ESPÈCES, il vit
// donc dans l'onglet ESPÈCES. Sa première implémentation le posait dans la liste
// territoire — où il était INJOIGNABLE sur une instance `app_mode = 'espece'`
// (`resolveActiveMonde` coerce vers l'onglet Espèces, et la branche territoire n'est alors
// jamais rendue), c'est-à-dire précisément sur l'instance où /especes EST l'application.
//
// Le placement est donc un contrat, pas une préférence de rangement — d'où les deux tests
// de PRÉSENCE et d'ABSENCE ci-dessous. Le troisième garde l'invariant d'écriture : depuis
// cet onglet, jamais la clé `features` globale (qui n'a pas été chargée ici, et dont un
// full-replace effacerait les globaux territoire) — toujours la clé logique path-scopée.

describe('PageEspecesPanel — panneau « À propos » /especes (placement + writer)', () => {
  it('le toggle est rendu dans l\'onglet ESPÈCES', async () => {
    render(<PageEspecesPanel />)
    expect(await screen.findByText('Composition de la page Espèces')).toBeTruthy()
    expect(screen.getByText('Panneau « À propos »')).toBeTruthy()
    // La description nomme les TROIS contenus qui disparaissent (AC-7) — un libellé qui
    // dirait seulement « afficher le panneau » ne permet pas de prédire l'effet du clic.
    const desc = screen.getByText(/description encyclopédique/i)
    expect(desc.textContent).toMatch(/période d’apparition|période d'apparition/)
    expect(desc.textContent).toMatch(/signature de l’éditeur|signature de l'éditeur/)
  })

  it('bascule + Enregistrer → POST `features_especes`, JAMAIS `features` global', async () => {
    render(<PageEspecesPanel />)
    await screen.findByText('Composition de la page Espèces')
    // Story backlog-admin-13c : un vrai interrupteur du kit (`AdminToggle`), nommé par son libellé.
    const sw = () => screen.getByRole('switch', { name: 'Panneau « À propos »' })
    fireEvent.click(sw())
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    // Story backlog-admin-13c : le lot ne porte que ce qui a bougé, `features_especes`.
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const keys = save.mock.calls.map((c) => c[0])
    expect(keys).toContain('features_especes')
    // L'invariant de cet écran : la clé globale n'est jamais écrite d'ici.
    expect(keys).not.toContain('features')
    const call = save.mock.calls.find((c) => c[0] === 'features_especes')
    // Config vide au chargement ⇒ résolu à `true` ⇒ un clic doit demander `false`.
    expect(call?.[1]).toEqual({ show_apropos_especes: false })
  })

  it('Enregistrer SANS toucher le toggle → PAS de POST `features_especes`', async () => {
    render(<PageEspecesPanel />)
    await screen.findByText('Composition de la page Espèces')
    fireEvent.change(screen.getByTestId('n-raccourci_nouvelles'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    // Rien n'a bougé : ne pas faire avancer `updated_at` de `features`, sinon le
    // « Modifié le … » affiché par l'onglet Territoires ment.
    expect(save.mock.calls.map((c) => c[0])).not.toContain('features_especes')
  })

  it('valeur illisible en base (hors API) : affiché VISIBLE, et le 1er clic ÉTEINT', async () => {
    // Écriture psql directe / patron `value || '{…}'::jsonb` — Zod ne la voit pas passer.
    // La page rend le panneau (`!== false`, fail-open ADR-04) : l'écran doit dire la même
    // chose, sinon l'admin voit « éteint » sur une page qui affiche le panneau, et son
    // premier clic l'allumerait au lieu de l'éteindre.
    loadAdminConfig.mockResolvedValue({
      config: { ...EMPTY_CONFIG.config, features: { show_apropos_especes: 'oui' } },
      updatedAt: {},
    })
    render(<PageEspecesPanel />)
    await screen.findByText('Composition de la page Espèces')
    // Story backlog-admin-13c : un vrai interrupteur du kit (`AdminToggle`), nommé par son libellé.
    const sw = () => screen.getByRole('switch', { name: 'Panneau « À propos »' })
    fireEvent.click(sw())
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const call = save.mock.calls.find((c) => c[0] === 'features_especes')
    expect(call?.[1]).toEqual({ show_apropos_especes: false })
  })
})
