// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-12-raccourcis-admin` (AC3, AC6) : sur l'écran Fonctionnalités,
 * onglet Espèces, les N des raccourcis « Non revues » et « Nouvelles », et le raccourci
 * « Exotiques envahissantes » retiré quand la base n'en porte pas.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within, act } from '@testing-library/react'

// dnd-kit mocké (le rendu DndContext/Sortable n'est pas l'objet du test). Story
// `backlog-bac-a-sable-admin-13` (partie A) : le `DndContext` accroche son `onDragEnd` à son nœud,
// pour qu'un test rejoue un dépôt ; `arrayMove` est le vrai (l'identité masquait le bug A).
type FinDeGlisser = (e: { active: { id: string }; over: { id: string } | null }) => void
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children, onDragEnd }: { children: React.ReactNode; onDragEnd: FinDeGlisser }) => (
    <div data-dnd="" ref={(el) => { if (el) (el as unknown as { finDeGlisser: FinDeGlisser }).finDeGlisser = onDragEnd }}>
      {children}
    </div>
  ),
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
vi.mock('@dnd-kit/sortable', async () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  verticalListSortingStrategy: vi.fn(),
  useSortable: () => ({
    attributes: {}, listeners: {}, setNodeRef: vi.fn(), transform: null, transition: '', isDragging: false,
  }),
  arrayMove: (await vi.importActual<typeof import('@dnd-kit/sortable')>('@dnd-kit/sortable')).arrayMove,
  sortableKeyboardCoordinates: vi.fn(),
}))
vi.mock('@dnd-kit/utilities', () => ({ CSS: { Transform: { toString: () => '' } } }))

const save = vi.fn(async (..._args: unknown[]) => ({ updated_at: new Date('2026-06-12T10:00:00Z') }))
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
    // Story BAS-3 (AC13) : le hook expose désormais si le dernier `save` s'est heurté au refus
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

type Item = { key: string; enabled: boolean; order: number; n?: number }
const itemsEnregistres = () => save.mock.calls.find((c) => c[0] === 'filters_config_arbre')![1] as Item[]

describe('paramètres N des raccourcis (AC6)', () => {
  it('défauts affichés 10 et 2 ; une saisie valide est enregistrée dans l’entrée du raccourci', async () => {
    render(<PageEspecesPanel />)
    const nonRevues = (await screen.findByTestId('n-raccourci_non_revues')) as HTMLInputElement
    const nouvelles = screen.getByTestId('n-raccourci_nouvelles') as HTMLInputElement
    expect(nonRevues.value).toBe('10')
    expect(nouvelles.value).toBe('2')

    fireEvent.change(nonRevues, { target: { value: '25' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save.mock.calls.some((c) => c[0] === 'filters_config_arbre')).toBe(true))
    expect(itemsEnregistres().find((i) => i.key === 'raccourci_non_revues')?.n).toBe(25)
    // Le N non touché n'est pas écrit : le défaut reste celui du produit.
    expect(itemsEnregistres().find((i) => i.key === 'raccourci_nouvelles')?.n).toBeUndefined()
  })

  it('relit le N stocké', async () => {
    loadAdminConfig.mockResolvedValue({
      ...EMPTY_CONFIG,
      config: { ...EMPTY_CONFIG.config, filters_config_arbre: [{ key: 'raccourci_nouvelles', label: 'x', enabled: true, order: 0, n: 5 }] },
    })
    render(<PageEspecesPanel />)
    await vi.waitFor(() => expect((screen.getByTestId('n-raccourci_nouvelles') as HTMLInputElement).value).toBe('5'))
  })

  it('un N stocké illisible (écrit en SQL) n’empêche pas d’enregistrer : il est retiré, le défaut s’affiche', async () => {
    loadAdminConfig.mockResolvedValue({
      ...EMPTY_CONFIG,
      config: { ...EMPTY_CONFIG.config, filters_config_arbre: [{ key: 'raccourci_non_revues', label: 'x', enabled: true, order: 0, n: 0 }] },
    })
    render(<PageEspecesPanel />)
    await vi.waitFor(() => expect((screen.getByTestId('n-raccourci_non_revues') as HTMLInputElement).value).toBe('10'))
    // Story backlog-admin-13c : la liste part au premier geste suivant, sans le N illisible.
    fireEvent.change(screen.getByTestId('n-raccourci_nouvelles'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save.mock.calls.some((c) => c[0] === 'filters_config_arbre')).toBe(true))
    expect(itemsEnregistres().find((i) => i.key === 'raccourci_non_revues')).not.toHaveProperty('n')
  })

  it.each(['0', '101', '2.5', ''])('saisie « %s » : message, et Enregistrer bloqué (jamais ramené à la borne)', async (v) => {
    render(<PageEspecesPanel />)
    // Story backlog-admin-13c : une saisie valide d'abord (la barre apparaît), puis la saisie refusée.
    fireEvent.change(await screen.findByTestId('n-raccourci_nouvelles'), { target: { value: '4' } })
    fireEvent.change(screen.getByTestId('n-raccourci_nouvelles'), { target: { value: v } })
    expect(screen.getByRole('alert').textContent).toBe('Un nombre entier entre 1 et 100.')
    expect((screen.getByTestId('n-raccourci_nouvelles') as HTMLInputElement).value).toBe(v)
    const bouton = screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    expect(bouton).toHaveAccessibleDescription(/un nombre entier entre 1 et 100/)
    fireEvent.click(bouton)
    expect(save).not.toHaveBeenCalled()
  })

  it('« Annuler » rend aussi la saisie refusée : le champ revient au N enregistré (story backlog-admin-13c)', async () => {
    render(<PageEspecesPanel />)
    fireEvent.change(await screen.findByTestId('n-raccourci_nouvelles'), { target: { value: '4' } })
    fireEvent.change(screen.getByTestId('n-raccourci_nouvelles'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    await vi.waitFor(() => expect((screen.getByTestId('n-raccourci_nouvelles') as HTMLInputElement).value).toBe('2'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

describe('« Exotiques envahissantes » selon la base (AC3)', () => {
  const libelle = 'Raccourci « Exotiques envahissantes »'

  it('base sans espèce exotique envahissante : non proposé, mais gardé tel quel à l’enregistrement', async () => {
    render(<PageEspecesPanel raccourciEeeDisponible={false} />)
    const groupe = await screen.findByTestId('arbre-groupe-raccourcis')
    expect(within(groupe).queryByDisplayValue(libelle)).toBeNull()
    expect(within(groupe).getByText(/n.est pas proposé/)).toBeTruthy()
    fireEvent.change(screen.getByTestId('n-raccourci_nouvelles'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save.mock.calls.some((c) => c[0] === 'filters_config_arbre')).toBe(true))
    expect(itemsEnregistres()).toHaveLength(21)
    expect(itemsEnregistres().some((i) => i.key === 'raccourci_eee')).toBe(true)
  })

  it('base sans EEE : un changement dans la liste laisse l’entrée masquée à sa place', async () => {
    render(<PageEspecesPanel raccourciEeeDisponible={false} />)
    const groupe = await screen.findByTestId('arbre-groupe-raccourcis')
    const ligne = within(groupe).getByDisplayValue('Raccourci « Patrimoniales »').closest('div[class]')!.parentElement!
    fireEvent.click(within(ligne).getAllByRole('checkbox')[0])
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save.mock.calls.some((c) => c[0] === 'filters_config_arbre')).toBe(true))
    const raccourcis = itemsEnregistres().filter((i) => i.key.startsWith('raccourci_')).map((i) => i.key)
    expect(raccourcis.indexOf('raccourci_eee')).toBe(1)
    expect(itemsEnregistres().find((i) => i.key === 'raccourci_patrimoniales')?.enabled).toBe(true)
  })

  it.each([true, null])('disponibilité %s : proposé', async (dispo) => {
    render(<PageEspecesPanel raccourciEeeDisponible={dispo} />)
    const groupe = await screen.findByTestId('arbre-groupe-raccourcis')
    expect(within(groupe).getByDisplayValue(libelle)).toBeTruthy()
    expect(within(groupe).queryByText(/n.est pas proposé/)).toBeNull()
  })
})

describe('glisser une ligne des filtres de l’arbre (story backlog-bac-a-sable-admin-13, partie A)', () => {
  /** Rejoue un dépôt dnd-kit dans la liste du groupe, comme le ferait un vrai glisser. */
  const deposer = (groupeId: string, active: string, over: string) => {
    const dnd = within(screen.getByTestId(`arbre-groupe-${groupeId}`)).getByText(
      (_, el) => el?.hasAttribute('data-dnd') ?? false,
    ) as unknown as { finDeGlisser: FinDeGlisser }
    act(() => dnd.finDeGlisser({ active: { id: active }, over: { id: over } }))
  }

  it('le geste est retenu : barre visible, ordre enregistré, EEE masquée à sa place, `order` réindexé', async () => {
    render(<PageEspecesPanel raccourciEeeDisponible={false} />)
    await screen.findByTestId('arbre-groupe-raccourcis')
    expect(screen.queryByTestId('save-bar')).toBeNull()

    deposer('raccourcis', 'raccourci_en_ce_moment', 'raccourci_patrimoniales')

    expect(screen.getByTestId('save-bar')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(save.mock.calls.some((c) => c[0] === 'filters_config_arbre')).toBe(true))
    const enregistres = itemsEnregistres()
    expect(enregistres.filter((i) => i.key.startsWith('raccourci_')).map((i) => i.key)).toEqual([
      'raccourci_en_ce_moment',
      'raccourci_eee',
      'raccourci_patrimoniales',
      'raccourci_non_revues',
      'raccourci_nouvelles',
    ])
    expect(enregistres.map((i) => i.order)).toEqual(enregistres.map((_, i) => i))
  })

  it('un aller-retour ne compte rien : pas de barre (AC3)', async () => {
    render(<PageEspecesPanel />)
    await screen.findByTestId('arbre-groupe-raccourcis')
    deposer('raccourcis', 'raccourci_nouvelles', 'raccourci_patrimoniales')
    expect(screen.getByTestId('save-bar')).toBeTruthy()
    // Retour : « Nouvelles » reprend sa place, entre « Non revues » et « En ce moment ».
    deposer('raccourcis', 'raccourci_nouvelles', 'raccourci_non_revues')
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})
