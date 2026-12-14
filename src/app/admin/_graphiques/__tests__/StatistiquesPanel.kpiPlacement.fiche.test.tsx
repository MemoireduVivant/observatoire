// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-kpi-placement-3-admin-et-territoire` — le MONDE FICHE de l'écran (AC3).
 *
 * ⚠️ **Fichier séparé, et la raison est structurelle, pas cosmétique.** Le fichier jumeau
 * (`StatistiquesPanel.kpiPlacement.test.tsx`) réduit `STATS_REGISTRY` à deux entrées pour tenir
 * en quelques secondes au lieu de 283. Or le registre FICHE est construit par
 * `STATS_REGISTRY.map(...)` **aligné par INDEX** (`registry.ts`) : un registre territoire réduit
 * ne rend pas le panneau fiche « plus court », il le rend **entièrement vide**. Les deux mondes
 * ne peuvent donc pas partager le même fichier de test, et ce n'est pas un accident de mock —
 * c'est la structure des registres.
 *
 * ⚠️ **Ce que ce fichier protège** : la story règle DEUX surfaces avec UN écran. Livrer le
 * territoire et oublier la fiche (ou l'inverse) ne casse rien de visible ; c'est la même figure
 * que la « chaîne DOUBLE » de la story 2, où espèce et taxon supra sont des jumeaux
 * structurels. Le cas qui compte est celui de l'écriture : le monde fiche doit poster le champ
 * `fiche` et **jamais** `territoire`.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

/**
 * ⚠️ **Projection fiche RÉDUITE à deux lignes — mesuré, pas supposé.** Le panneau fiche projette
 * l'union des visus natives et promues (~40 lignes × 41 pastilles d'icônes) : un montage complet
 * coûtait **121 s**, et les deux premiers tests de ce fichier dépassaient les 45 s de timeout.
 *
 * On mocke la seule PROJECTION (`visuConfigToFicheItems`), pas le registre : `STATS_REGISTRY`
 * reste intact, donc l'alignement PAR INDEX dont dérive le registre fiche n'est pas cassé — le
 * piège qui a rendu ce fichier nécessaire en premier lieu. `ficheItemsToVisuConfig` (le writer
 * de `visu_config`) reste l'ORIGINAL : le payload posté est celui du vrai code.
 *
 * Ce qu'on ne couvre pas ici, on le couvre ailleurs : que `fiche.kpi` soit bien projetée par le
 * vrai éditeur est l'objet de `StatistiquesPanel.test.tsx`, et l'accord entre `KPI_ROW_KEY.fiche`
 * et `FICHE_KPI_KEY` est prouvé sur les vrais modules par `kpiPlacementAdmin.test.ts`.
 */
vi.mock('@/lib/visu/adminVisuEditor', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/visu/adminVisuEditor')>()
  return {
    ...original,
    visuConfigToFicheItems: () =>
      original.visuConfigToFicheItems().filter((i) => i.key === 'fiche.kpi' || i.key === 'fiche.map'),
  }
})

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  closestCenter: vi.fn(),
  closestCorners: vi.fn(),
  useDroppable: vi.fn(() => ({ setNodeRef: vi.fn(), isOver: false })),
  PointerSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn(() => []),
  // Story `backlog-sommaire-14b` : la détection de l'éditeur à sections.
  pointerWithin: vi.fn(),
}))
vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  verticalListSortingStrategy: vi.fn(),
  useSortable: () => ({
    attributes: {}, listeners: {}, setNodeRef: vi.fn(), transform: null, transition: '', isDragging: false,
  }),
  arrayMove: vi.fn((arr) => arr),
}))
vi.mock('@dnd-kit/utilities', () => ({ CSS: { Transform: { toString: () => '' } } }))

// Story backlog-admin-13b : l'écran s'enregistre par la barre, en UN lot (`saveMany`).
type SaveManyFn = (changes: ChangementAdmin[]) => Promise<ResultatLot | null>
const saveMany = vi.fn<SaveManyFn>(async (changes) => ({
  updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-09-03T10:00:00.000Z'])),
  versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
}))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    // Faux ici : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox: () => false,
    ouvrirPreview: vi.fn(),
  }),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/especes/graphiques',
  useRouter: () => ({ push: vi.fn() }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  loadStatInfo: vi.fn(async () => ({})),
  saveStatInfo: vi.fn(async () => {}),
}))

import { StatistiquesPanel } from '../StatistiquesPanel'

const dernierLot = (): ChangementAdmin[] => saveMany.mock.calls.at(-1)?.[0] ?? []
const clesPostees = () => dernierLot().map((c) => c.key as string)
const payloadDe = (cle: string) => dernierLot().find((c) => c.key === cle)?.data

/**
 * Cf. le jumeau : attendre le bouton ne suffit pas, l'état est posé au rendu suivant.
 *
 * ⚠️ **Attentes TEXTUELLES, jamais `findByRole(..., { name })` ici.** Le panneau fiche montait
 * ~1 700 boutons (jusqu'à la story `backlog-admin-accordeons-montage-paresseux`, 2026-10-12 :
 * un panneau replié n'est plus monté, ce qui réduit le coût sans l'annuler une fois tout
 * déplié) et `*ByRole` calcule le nom accessible de chacun — à chaque tentative du
 * polling. Mesuré : les deux premiers tests de ce fichier dépassaient les 45 s de timeout avec
 * `findByRole`, et passent en quelques secondes avec `findByText`. Ce n'est pas un contournement
 * de flakiness : c'est le coût jsdom déjà documenté dans `StatistiquesPanel.test.tsx`, qu'on
 * évite au lieu de relever un quatrième palier de timeout.
 */
const monter = async (config: Record<string, unknown>, { toutDeplier = false } = {}) => {
  loadAdminConfig.mockResolvedValue({
    config: { stats_config: [], visu_config: {}, ...config },
    updatedAt: {},
    versions: { kpi_placement: 'v-kpi', visu_config: 'v-visu' },
  })
  render(<StatistiquesPanel context="fiche" />)
  // Un panneau replié n'est pas monté (story `backlog-admin-accordeons-montage-paresseux`) :
  // l'admin déplie la ligne « Chiffres clés », ou toutes quand le test prouve une unicité sur la
  // page. Recherche par `aria-label`, pas par rôle : même raison que ci-dessus.
  if (toutDeplier) {
    for (const bouton of await screen.findAllByLabelText(/^Personnaliser /, { selector: 'button' })) {
      fireEvent.click(bouton)
    }
  } else {
    fireEvent.click(await screen.findByLabelText('Personnaliser Chiffres clés', { selector: 'button' }))
  }
  await screen.findByText('Emplacement', { selector: 'legend' })
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
})

describe('StatistiquesPanel — monde fiche', () => {
  it('AC1 — le libellé dit « de la fiche », et le contrôle est UNIQUE sur la page', async () => {
    await monter({ kpi_placement: {} }, { toutDeplier: true })
    expect(screen.getAllByText('Emplacement', { selector: 'legend' })).toHaveLength(1)
    expect(screen.getByLabelText(/Sous le titre de la fiche/s)).toBeTruthy()
    expect(screen.queryByLabelText(/Sous le titre de la page/s)).toBeNull()
  })

  it('AC3 — écrit le champ `fiche`, jamais `territoire`', async () => {
    await monter({ kpi_placement: { territoire: 'entete' } })
    fireEvent.click(screen.getByLabelText(/Sous le titre de la fiche/s))
    fireEvent.click(screen.getByText('Enregistrer', { selector: 'button' }))
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    // ⛔ Le payload ne porte QUE la surface de cet écran : le writer est path-scopé, donc le
    // réglage territoire chargé plus haut n'est ni renvoyé, ni écrasé.
    expect(payloadDe('kpi_placement_surface')).toEqual({ fiche: 'entete' })
    // Story backlog-admin-13b : seul ce qui a bougé part, avec la version lue.
    expect(clesPostees()).toEqual(['kpi_placement_surface'])
    expect(dernierLot()[0].version).toBe('v-kpi')
    // La valeur complète (charge du bac à sable) garde la surface d'en face.
    expect(dernierLot()[0].options?.valeurComplete).toEqual({ territoire: 'entete', fiche: 'entete' })
  })

  it('AC8 — jamais la note d’en-tête ici : `show_header_kpis` est territoire-only', async () => {
    await monter({ kpi_placement: { fiche: 'entete' }, features: { show_header_kpis: true } })
    expect(screen.queryByText(/chiffres de l’en-tête/i)).toBeNull()
  })
})
