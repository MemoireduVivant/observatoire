// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — carte « Espèces patrimoniales » de la page « Espèces › Page Espèces » (story
 * `backlog-patrimoniale-definition-instance`, AC5) : la moitié `patrimoniale` de `statuts_config`.
 *
 * ⚠️ La branche configurée n'est couvrable qu'ici et dans les tests unitaires (méta-patron 9) :
 * le serveur Playwright tourne sans base.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within, act } from '@testing-library/react'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  closestCenter: vi.fn(),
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

const save = vi.fn(async () => ({ updated_at: new Date('2026-08-05T10:00:00Z') }))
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
import type { InventaireStatuts } from '@/lib/statutsConfig'

/** Inventaire mesuré sur une base réelle le 2026-08-05 (sonde `spike_statuts_s6_config.ts`). */
const INVENTAIRE: InventaireStatuts = {
  listes: [
    { cle: 'LRN|TERFXFR', libelle: 'Liste rouge nationale', niveauAdmin: 'Territoire', nbTaxons: 1483, nbExclusifs: 527 },
    { cle: 'LRR|INSEER32', libelle: 'Liste rouge régionale', niveauAdmin: 'Région', nbTaxons: 640, nbExclusifs: 34 },
    { cle: 'LRR|INSEER22', libelle: 'Liste rouge régionale', niveauAdmin: 'Ancienne région', nbTaxons: 437, nbExclusifs: 12 },
  ],
  familles: [
    { cle: 'Liste rouge', libelle: 'Liste rouge', niveauAdmin: null, nbTaxons: 2415, nbExclusifs: 1703 },
    { cle: 'Protection', libelle: 'Protection', niveauAdmin: null, nbTaxons: 1908, nbExclusifs: 1 },
  ],
  nbTaxonsAvecBloc: 2641,
}

const config = (statuts?: unknown) => ({
  config: {
    features: {},
    filters_config: [],
    filters_config_arbre: [],
    filters_config_fiche: [],
    ...(statuts === undefined ? {} : { statuts_config: statuts }),
  },
  updatedAt: {},
})

async function rendre(statuts?: unknown) {
  loadAdminConfig.mockResolvedValue(config(statuts))
  render(<PageEspecesPanel inventaireStatuts={INVENTAIRE} />)
  await screen.findByTestId('statuts-especes-config')
  // ⚠️ La section apparaît AVANT que l'effet de chargement n'ait appliqué la base : sans ce vidage,
  // un clic immédiat pouvait être écrasé par l'effet (course mesurée, intermittente).
  await act(async () => {})
}

// Story backlog-admin-13c : « Enregistrer » est celui de la barre, la pastille un interrupteur.
const enregistrer = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
const pastille = () => screen.getByRole('switch', { name: /Pastille Liste rouge/ })
const payloadStatuts = () => save.mock.calls.find((c) => c[0] === 'statuts_config')?.[1]

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
})


const carte = () => screen.getByTestId('patrimoniale-config')
const caseCategorie = (code: string) =>
  within(carte()).getByRole('checkbox', { name: new RegExp(`\\(${code.replace('*', '\\*')}\\)$`) })
const caseProtection = () => within(carte()).getByRole('checkbox', { name: /Les espèces protégées sont toujours patrimoniales/ })
const phrase = () => screen.getByTestId('patrimoniale-phrase').textContent

describe('carte « Espèces patrimoniales » (AC5)', () => {
  it('une case par catégorie, dans l’ordre de gravité, libellé en clair puis code', async () => {
    await rendre(undefined)
    const libelles = within(carte())
      .getAllByRole('checkbox')
      .map((c) => c.closest('label')?.textContent?.trim())
    expect(libelles.slice(0, 5)).toEqual([
      'Éteinte au niveau mondial (EX)',
      "Éteinte à l'état sauvage (EW)",
      'Disparue au niveau régional (RE)',
      'Peut-être disparue (CR*)',
      'En danger critique (CR)',
    ])
    expect(libelles).toContain('Données insuffisantes (DD)')
  })

  it('instance vierge : le défaut D-LR3 est coché (disparues oui, DD non) et la protection compte', async () => {
    await rendre(undefined)
    for (const code of ['CR', 'EN', 'VU', 'NT', 'RE', 'EX', 'EW', 'CR*']) expect(caseCategorie(code)).toBeChecked()
    for (const code of ['LC', 'DD', 'NA', 'NE']) expect(caseCategorie(code)).not.toBeChecked()
    expect(caseProtection()).toBeChecked()
  })

  it('décocher NT : la phrase de méthode change, et l’enregistrement poste la liste ENTIÈRE dans l’ordre de gravité', async () => {
    await rendre({ fiche: { familles_masquees: ['ZNIEFF'] } })
    expect(phrase()).toContain('CR, EN, VU, NT ou disparues')
    fireEvent.click(caseCategorie('NT'))
    expect(phrase()).toContain('CR, EN, VU ou disparues')
    enregistrer()
    await act(async () => {})
    expect(payloadStatuts()).toEqual({
      // La moitié `fiche` repart telle que la base la porte (AC8 de 14a) ; la `carte`, résolue.
      carte: { pilule: true, liste_preferee: null },
      fiche: { familles_masquees: ['ZNIEFF'] },
      patrimoniale: { categories_lr: ['EX', 'EW', 'RE', 'CR*', 'CR', 'EN', 'VU'] },
    })
  })

  it('décocher la protection ne poste que le booléen', async () => {
    await rendre(undefined)
    fireEvent.click(caseProtection())
    expect(phrase()).toContain('La protection seule ne suffit pas.')
    enregistrer()
    await act(async () => {})
    expect((payloadStatuts() as { patrimoniale?: unknown }).patrimoniale).toEqual({ protection: false })
  })

  it('un aller-retour ne compte aucune modification (pas de barre d’enregistrement active)', async () => {
    await rendre({ patrimoniale: { categories_lr: ['CR'], protection: false } })
    expect(caseCategorie('CR')).toBeChecked()
    expect(caseProtection()).not.toBeChecked()
    fireEvent.click(caseCategorie('EN'))
    // Contrôle : un seul clic est bien une modification.
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeTruthy()
    fireEvent.click(caseCategorie('EN'))
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
  })

  it('la page relit la valeur enregistrée : liste vide, seule la protection compte', async () => {
    await rendre({ patrimoniale: { categories_lr: [] } })
    for (const code of ['CR', 'RE']) expect(caseCategorie(code)).not.toBeChecked()
    expect(phrase()).toBe('Sont retenues les espèces protégées. La Liste rouge n’entre pas dans la définition.')
  })
})
