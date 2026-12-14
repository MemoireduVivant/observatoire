// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-kpi-placement-3-admin-et-territoire` — T1, groupe radio « Emplacement »
 * dans le panneau « Personnaliser » de la LIGNE KPI (AC1 à AC4).
 *
 * ⚠️ **Le cas qui compte le plus ici est AC2 (le contrôle n'est sur AUCUNE autre ligne).** Le
 * rendre partout serait une régression PRODUIT invisible en revue de code : l'écran resterait
 * cohérent, chaque ligne aurait « son » réglage, et on aurait livré par accident le moteur de
 * mise en page que le cadrage a explicitement écarté (décision 1). Aucune erreur, aucun crash,
 * juste un produit différent de celui qui a été décidé.
 *
 * ⚠️ AC4 teste que le groupe est **grisé et non caché** quand la stat est désactivée. Le faire
 * disparaître n'est pas une nuance d'UI : un admin qui rallume sa stat et ne retrouve pas son
 * choix conclut qu'il l'a perdu, et le re-règle — alors que la valeur n'a jamais bougé.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  closestCenter: vi.fn(),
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
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: '',
    isDragging: false,
  }),
  arrayMove: vi.fn((arr) => arr),
  sortableKeyboardCoordinates: vi.fn(),
}))

vi.mock('@dnd-kit/utilities', () => ({
  CSS: { Transform: { toString: () => '' } },
}))

import { SortableToggleList, type SortableItem } from '@/components/admin/SortableToggleList'
import { KPI_ROW_KEY } from '@/lib/kpiPlacement'

const ligne = (key: string, over: Partial<SortableItem> = {}): SortableItem => ({
  key,
  label: key,
  enabled: true,
  visible_by_default: true,
  order: 0,
  ...over,
})

/**
 * Déplie chaque ligne, comme un admin : un panneau replié n'est pas monté (story
 * `backlog-admin-accordeons-montage-paresseux`). Appelé aussi avant les assertions négatives,
 * pour qu'un « aucun contrôle » ne soit pas vrai par simple repli.
 */
function deplierTout(): void {
  for (const bouton of screen.queryAllByRole('button', { name: /^Personnaliser / })) {
    fireEvent.click(bouton)
  }
}

/** Le fieldset « Emplacement » d'une ligne donnée, ou `null` s'il n'y en a pas. */
function groupeEmplacement(): HTMLElement | null {
  return screen.queryByRole('group', { name: 'Emplacement' })
}

describe('Groupe radio « Emplacement » — monde territoire', () => {
  const rendre = (items: SortableItem[], onKpiPlacementChange = vi.fn(), placement: 'flux' | 'entete' = 'flux') => {
    render(
      <SortableToggleList
        items={items}
        onChange={vi.fn()}
        showAccordion
        showVisibleByDefault
        world="territoire"
        kpiPlacement={placement}
        onKpiPlacementChange={onKpiPlacementChange}
      />,
    )
    deplierTout()
    return onKpiPlacementChange
  }

  it('AC1 — la ligne KPI porte les DEUX options, au libellé exact de la décision 2', () => {
    rendre([ligne(KPI_ROW_KEY.territoire)])
    const groupe = groupeEmplacement()
    expect(groupe).not.toBeNull()
    const radios = within(groupe!).getAllByRole('radio')
    expect(radios).toHaveLength(2)
    // ⚠️ Les parenthèses NE SONT PAS décoratives : elles portent la conséquence du placement
    // sur QUI contrôle l'affichage. Sans elles, le support reçoit le ticket.
    expect(
      within(groupe!).getByLabelText(/Dans les statistiques.*le visiteur peut l’afficher ou la masquer/s),
    ).toBeTruthy()
    expect(
      within(groupe!).getByLabelText(/Sous le titre de la page.*toujours visible, avant les filtres/s),
    ).toBeTruthy()
  })

  it('AC2 — aucune autre ligne ne porte le contrôle', () => {
    rendre([ligne('phenologie'), ligne('listeEspeces'), ligne('cartePointages')])
    expect(groupeEmplacement()).toBeNull()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
  })

  it('AC3 — la clé de la fiche n’ouvre pas le contrôle du territoire', () => {
    rendre([ligne(KPI_ROW_KEY.fiche)])
    expect(groupeEmplacement()).toBeNull()
  })

  it('reflète la valeur courante et remonte le changement', () => {
    const onChange = rendre([ligne(KPI_ROW_KEY.territoire)], vi.fn(), 'flux')
    const flux = screen.getByLabelText(/Dans les statistiques/s) as HTMLInputElement
    const entete = screen.getByLabelText(/Sous le titre de la page/s) as HTMLInputElement
    expect(flux.checked).toBe(true)
    expect(entete.checked).toBe(false)
    fireEvent.click(entete)
    expect(onChange).toHaveBeenCalledWith('entete')
  })

  it('AC4 — stat désactivée ⇒ groupe GRISÉ, visible, valeur conservée', () => {
    rendre([ligne(KPI_ROW_KEY.territoire, { enabled: false })], vi.fn(), 'entete')
    const groupe = groupeEmplacement()
    expect(groupe).not.toBeNull() // visible, pas caché
    for (const radio of within(groupe!).getAllByRole('radio')) {
      expect((radio as HTMLInputElement).disabled).toBe(true)
    }
    // La valeur réglée reste cochée : rallumer la stat restitue le choix.
    expect((screen.getByLabelText(/Sous le titre de la page/s) as HTMLInputElement).checked).toBe(true)
  })

  /**
   * ⚠️ Sans call-back, pas de contrôle — et surtout pas un contrôle inerte. Un radio rendu
   * sans `onKpiPlacementChange` cliquerait dans le vide : l'admin verrait sa sélection bouger
   * et rien ne serait jamais écrit. C'est le mode de panne le plus coûteux d'un écran de
   * réglage, parce qu'il ressemble trait pour trait à un écran qui marche.
   */
  it('aucun contrôle rendu si l’écran n’a pas câblé le call-back', () => {
    render(
      <SortableToggleList
        items={[ligne(KPI_ROW_KEY.territoire)]}
        onChange={vi.fn()}
        showAccordion
        world="territoire"
      />,
    )
    deplierTout()
    expect(groupeEmplacement()).toBeNull()
  })
})

describe('Groupe radio « Emplacement » — monde fiche', () => {
  it('AC1 — « de la fiche », pas « de la page »', () => {
    render(
      <SortableToggleList
        items={[ligne(KPI_ROW_KEY.fiche)]}
        onChange={vi.fn()}
        showAccordion
        world="fiche"
        kpiPlacement="flux"
        onKpiPlacementChange={vi.fn()}
      />,
    )
    deplierTout()
    const groupe = groupeEmplacement()
    expect(groupe).not.toBeNull()
    expect(
      within(groupe!).getByLabelText(/Sous le titre de la fiche.*toujours visible, avant les filtres/s),
    ).toBeTruthy()
    expect(within(groupe!).queryByLabelText(/Sous le titre de la page/s)).toBeNull()
  })

  it('AC3 — la clé du territoire n’ouvre pas le contrôle de la fiche', () => {
    render(
      <SortableToggleList
        items={[ligne(KPI_ROW_KEY.territoire)]}
        onChange={vi.fn()}
        showAccordion
        world="fiche"
        kpiPlacement="flux"
        onKpiPlacementChange={vi.fn()}
      />,
    )
    deplierTout()
    expect(groupeEmplacement()).toBeNull()
  })
})
