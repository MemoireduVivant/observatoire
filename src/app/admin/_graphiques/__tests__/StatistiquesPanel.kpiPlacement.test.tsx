// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-kpi-placement-3-admin-et-territoire` — T2/T3/T6 : ce que l'ÉCRAN écrit, ce
 * qu'il n'écrit pas (AC5, AC6, AC8). Story backlog-admin-13b : l'écran s'enregistre par la barre,
 * en UN lot (`saveMany`, tout ou rien) ; il n'y a plus de réussite partielle à rédiger (ex-AC7).
 *
 * ⚠️ **Le cas le plus précieux du fichier est celui qui vérifie une ABSENCE d'écriture** :
 * enregistrer la page sans avoir touché à l'emplacement ne doit mettre AUCUNE entrée
 * `kpi_placement_surface` au lot. C'est ce qui donne son sens à « l'absence est préservée »
 * (décision 7) : un écran qui reposte le placement à chaque enregistrement figerait `'flux'` en
 * base au premier clic d'un admin venu régler tout autre chose, et rendrait une TROISIÈME surface
 * future invisible à vie pour ce tenant, silencieusement, avec un toast vert.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

vi.setConfig({ testTimeout: 45_000 })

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

/**
 * ⚠️ **Registre RÉDUIT, et c'est une nécessité mesurée, pas une commodité.** Le panneau réel
 * montait ~40 lignes × 41 pastilles d'icônes ≈ 1 700 boutons (les panneaux accordéon étaient
 * montés même repliés jusqu'à la story `backlog-admin-accordeons-montage-paresseux`, 2026-10-12 ;
 * ils ne le sont plus qu'au premier dépliage), et les requêtes `*ByRole` calculent le nom
 * accessible de chacun. Ce fichier monte l'écran 16 fois : sans ces deux mocks il tournait en
 * **283 s**, contre ~3 s avec. Le voisin `StatistiquesPanel.test.tsx` a préféré relever son
 * timeout à trois reprises, en consignant que le prochain paierait le même diagnostic ; on ne
 * rouvre pas ce palier ici. Le mock ne fait perdre AUCUNE couverture utile à cette story : les
 * deux clés qui l'intéressent (`kpiCards`, et une stat témoin qui ne doit RIEN porter) sont là,
 * et l'accord entre `KPI_ROW_KEY.territoire` et le VRAI registre est prouvé ailleurs
 * (`kpiPlacementAdmin.test.ts`), sur le registre non mocké.
 */
vi.mock('@/lib/statsRegistry', () => ({
  STATS_REGISTRY: [
    {
      key: 'kpiCards',
      title: 'Indicateurs clés',
      icon: 'Gauge',
      kind: 'kpi',
      category: 'synthese',
      width: 'full',
      defaultVisible: true,
      component: null,
      availableContexts: ['espece', 'taxon'],
    },
    {
      key: 'phenologie',
      title: 'Phénologie',
      icon: 'CalendarDays',
      kind: 'chart',
      category: 'phenologie',
      width: 'half',
      defaultVisible: true,
      info: { axes: { x: 'Mois', y: 'Observations' }, method: 'M', insight: 'I' },
    },
  ],
}))

type SaveManyFn = (changes: ChangementAdmin[]) => Promise<ResultatLot | null>
const reussite: SaveManyFn = async (changes) => ({
  updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-09-03T10:00:00.000Z'])),
  versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
})
const saveMany = vi.fn<SaveManyFn>(reussite)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    // Faux ici : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox: () => false,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    dernierEchec: () => null,
    ouvrirPreview: vi.fn(),
  }),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/territoires/graphiques',
  useRouter: () => ({ push: vi.fn() }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  loadStatInfo: vi.fn(async () => ({})),
  saveStatInfo: vi.fn(async () => {}),
}))

import { StatistiquesPanel } from '../StatistiquesPanel'
import { KPI_ROW_KEY } from '@/lib/kpiPlacement'

/** Les entrées du dernier lot. */
const dernierLot = (): ChangementAdmin[] => saveMany.mock.calls.at(-1)?.[0] ?? []
const clesPostees = () => dernierLot().map((c) => c.key as string)
const payloadDe = (cle: string) => dernierLot().find((c) => c.key === cle)?.data

/**
 * ⚠️ **Monde TERRITOIRE uniquement dans ce fichier**, parce que le mock ci-dessus l'impose : le
 * registre fiche est construit par `STATS_REGISTRY.map(...)` **aligné par INDEX**, donc un
 * registre territoire réduit vide entièrement le panneau fiche. Les cas du monde fiche vivent
 * dans `StatistiquesPanel.kpiPlacement.fiche.test.tsx`, sans mock de registre.
 */
const monter = async (config: Record<string, unknown>) => {
  loadAdminConfig.mockResolvedValue({
    // Un monde territoire déjà réglé (story `backlog-sommaire-14a`) : sans lui, le premier
    // enregistrement transférerait l'ordre dans `layout_config`, hors du sujet de ce fichier.
    config: { stats_config: [], visu_config: {}, layout_config: { version: 1, mondes: { territoire: { blocs: [] } } }, ...config },
    updatedAt: {},
    versions: { kpi_placement: 'v-kpi', stats_config: 'v-stats', features: 'v-features' },
  })
  render(<StatistiquesPanel context="territoire" />)
  // Chaque ligne est dépliée, comme un admin : un panneau replié n'est pas monté (story
  // `backlog-admin-accordeons-montage-paresseux`). Toutes, pour que « un seul groupe sur la
  // page » reste une preuve et pas l'effet du repli.
  for (const bouton of await screen.findAllByRole('button', { name: /^Personnaliser / })) {
    fireEvent.click(bouton)
  }
  // On attend la ligne elle-même : l'état de l'écran est chargé dans le brouillon par un
  // `useEffect`, donc au rendu SUIVANT la fin du chargement.
  await screen.findByRole('group', { name: 'Emplacement' })
}

const radioEntete = () => screen.getByLabelText(/Sous le titre de la (page|fiche)/s)
const radioFlux = () => screen.getByLabelText(/Dans les statistiques/s)
const barre = () => screen.queryByTestId('save-bar')
const enregistrer = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
/** Une autre modification de la page : la première stat décochée (la composition). */
const modifierComposition = () => {
  const ligne = screen.getByDisplayValue('Phénologie').closest('div.transition-opacity')!
  fireEvent.click(ligne.querySelector('input[type="checkbox"]')!)
}

beforeEach(() => {
  saveMany.mockReset()
  saveMany.mockImplementation(reussite)
  loadAdminConfig.mockReset()
})

describe('StatistiquesPanel — écriture du placement (AC5, AC6)', () => {
  it('AC5 : changer l’emplacement met au lot la SOUS-ACTION path-scopée de la BONNE surface, avec la version de la clé de table', async () => {
    await monter({ kpi_placement: {} })
    fireEvent.click(radioEntete())
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    expect(payloadDe('kpi_placement_surface')).toEqual({ territoire: 'entete' })
    expect(dernierLot().find((c) => c.key === 'kpi_placement_surface')?.version).toBe('v-kpi')
    // ⛔ JAMAIS la clé entière : ce serait le piège n°1 (effacement de la surface d'en face).
    expect(clesPostees()).not.toContain('kpi_placement')
  })

  it('backlog-admin-13b (AC2) : l’emplacement et la composition partent dans UN SEUL lot', async () => {
    await monter({ kpi_placement: {} })
    fireEvent.click(radioEntete())
    modifierComposition()
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    expect(clesPostees().sort()).toEqual(['kpi_placement_surface', 'stats_config'])
    // AC3 : chaque entrée porte la version lue.
    expect(dernierLot().map((c) => c.version).sort()).toEqual(['v-kpi', 'v-stats'])
  })

  it('AC6 : ne rien toucher à l’emplacement ne met RIEN au lot pour lui : l’absence est préservée', async () => {
    await monter({ kpi_placement: {} })
    modifierComposition()
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    expect(clesPostees()).toEqual(['stats_config'])
  })

  it('AC6 : la valeur STOCKÉE est affichée, et rien n’est à enregistrer sans geste', async () => {
    await monter({ kpi_placement: { territoire: 'entete' } })
    expect((radioEntete() as HTMLInputElement).checked).toBe(true)
    expect(barre()).toBeNull()
  })

  /**
   * ⛔ **Le cas que le drapeau « touché » laissait passer** (revue adverse 2026-09-03), et il
   * MATÉRIALISAIT le défaut en base : sur un tenant vierge, un admin qui clique « Sous le titre »
   * puis se ravise postait `{territoire:'flux'}`. Le brouillon revient à la valeur PERSISTÉE,
   * absence comprise : la barre ne compte rien.
   */
  it('AC6 : un aller-RETOUR à la valeur d’origine ne compte rien et n’écrit rien (le défaut n’est jamais figé)', async () => {
    await monter({ kpi_placement: {} })
    fireEvent.click(radioEntete())
    expect(barre()).not.toBeNull()
    fireEvent.click(radioFlux())
    expect(barre()).toBeNull()
    modifierComposition()
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    expect(clesPostees()).not.toContain('kpi_placement_surface')
  })

  it('AC6 : un aller-retour sur une valeur EXPLICITE la garde telle quelle', async () => {
    await monter({ kpi_placement: { territoire: 'flux' } })
    fireEvent.click(radioEntete())
    fireEvent.click(radioFlux())
    expect(barre()).toBeNull()
  })

  it('AC6 : après une écriture réussie, le SECOND enregistrement ne re-poste plus', async () => {
    await monter({ kpi_placement: {} })
    fireEvent.click(radioEntete())
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    await act(async () => {})
    // La référence a avancé : la barre a disparu, une autre modification n'emporte pas le placement.
    expect(barre()).toBeNull()
    modifierComposition()
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(2))
    expect(clesPostees()).toEqual(['stats_config'])
  })

  it('un échec du lot laisse le placement au brouillon : le SECOND clic le re-poste', async () => {
    await monter({ kpi_placement: {} })
    fireEvent.click(radioEntete())
    saveMany.mockImplementationOnce(async () => null)
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(barre()).not.toBeNull()
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(2))
    expect(payloadDe('kpi_placement_surface')).toEqual({ territoire: 'entete' })
  })

  it('backlog-admin-13b (AC4) : plus aucun « Enregistrer les infos » : le panneau déplié n’a pas de bouton', async () => {
    await monter({ kpi_placement: {} })
    expect(screen.queryAllByRole('button', { name: /Enregistrer les infos/i })).toHaveLength(0)
  })
})

describe('StatistiquesPanel — avertissement du doublon d’en-tête (AC8)', () => {
  const NOTE = /chiffres de l’en-tête/i

  it('territoire + `show_header_kpis` actif + emplacement en-tête ⇒ la note apparaît', async () => {
    await monter({ kpi_placement: { territoire: 'entete' }, features: { show_header_kpis: true } })
    expect(screen.getByText(NOTE)).toBeTruthy()
  })

  it('défaut du flag (absent ⇒ actif) ⇒ la note apparaît aussi', async () => {
    await monter({ kpi_placement: { territoire: 'entete' }, features: {} })
    expect(screen.getByText(NOTE)).toBeTruthy()
  })

  it('emplacement `flux` ⇒ aucune note (rien n’est masqué)', async () => {
    await monter({ kpi_placement: { territoire: 'flux' }, features: { show_header_kpis: true } })
    expect(screen.queryByText(NOTE)).toBeNull()
  })

  it('flag déjà éteint ⇒ aucune note (il n’y a pas de doublon à signaler)', async () => {
    await monter({ kpi_placement: { territoire: 'entete' }, features: { show_header_kpis: false } })
    expect(screen.queryByText(NOTE)).toBeNull()
  })

  /**
   * AC8 / décision 5 — l'écran AVERTIT, il ne RÉPARE pas. Éteindre `show_header_kpis` à la
   * place de l'admin serait une réparation à l'écriture : la doctrine du projet l'interdit
   * (`app_mode` / `default_world` / `statuts_config`), et elle modifierait un réglage que
   * l'admin n'a pas touché, depuis un écran qui ne le montre même pas.
   */
  it('la note ne MODIFIE jamais le flag', async () => {
    await monter({ kpi_placement: { territoire: 'entete' }, features: { show_header_kpis: true } })
    // La note est affichée et rien n'est à enregistrer : elle n'a touché à aucun réglage.
    expect(barre()).toBeNull()
    modifierComposition()
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    expect(clesPostees()).toEqual(['stats_config'])
  })
})

describe('AC2 — le contrôle reste sur la seule ligne KPI, dans l’écran réel', () => {
  it('un seul groupe « Emplacement » sur toute la page, quel que soit le monde', async () => {
    await monter({ kpi_placement: {} })
    expect(screen.getAllByRole('group', { name: 'Emplacement' })).toHaveLength(1)
  })

  it('et il est bien porté par la ligne du KPI', async () => {
    await monter({ kpi_placement: {} })
    const groupe = screen.getByRole('group', { name: 'Emplacement' })
    // La ligne entière (`SortableRow`) contient à la fois le champ de titre de la stat KPI et le
    // groupe radio. ⚠️ Le titre est la `value` d'un input éditable, pas du texte : le chercher
    // dans `textContent` rendrait ce test vert pour la mauvaise raison (il ne verrait AUCUN
    // titre, donc jamais celui d'une autre ligne non plus).
    const ligne = groupe.closest('div.transition-opacity')
    expect(ligne).not.toBeNull()
    const titres = Array.from(ligne!.querySelectorAll('input[type="text"]')).map(
      (i) => (i as HTMLInputElement).value,
    )
    expect(titres).toContain('Indicateurs clés')
    expect(KPI_ROW_KEY.territoire).toBe('kpiCards')
  })
})
