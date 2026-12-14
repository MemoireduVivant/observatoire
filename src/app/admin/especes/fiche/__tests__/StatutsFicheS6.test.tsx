// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — statuts de conservation, moitié `fiche` (Listes rouges et familles affichées), page
 * « Espèces › Fiche espèce et taxon » (story `backlog-statuts-s6`, T7 ; découpage de la story
 * backlog-admin-14a).
 *
 * ⚠️ Ce que ces tests protègent, c'est l'**idiome inversé** : les cases sont cochées par défaut
 * et DÉCOCHER masque. Une section qui stockerait l'inclusion rendrait invisible à vie toute
 * famille — ou toute Liste rouge — apparue après le premier enregistrement du tenant.
 * ⛔ AC8 de 14a : cette page n'écrit que la moitié `fiche`, la moitié `carte` repart telle que la
 * base la porte.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within, act } from '@testing-library/react'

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

import { FicheEspecePanel } from '../FicheEspecePanel'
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
  render(<FicheEspecePanel inventaireStatuts={INVENTAIRE} />)
  await screen.findByTestId('statuts-especes-config')
  // ⚠️ La section apparaît AVANT que l'effet de chargement n'ait appliqué la base : sans ce vidage,
  // un clic immédiat pouvait être écrasé par l'effet (course mesurée, intermittente).
  await act(async () => {})
}

const enregistrer = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
const payloadStatuts = () => save.mock.calls.find((c) => c[0] === 'statuts_config')?.[1]

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
})

describe('idiome inversé — cases cochées par défaut, décocher masque', () => {
  it('instance vierge : TOUTES les cases sont cochées', async () => {
    await rendre(undefined)
    const section = screen.getByTestId('statuts-especes-config')
    const cases = within(section).getAllByRole('checkbox') as HTMLInputElement[]
    // 3 listes + 2 familles : la pastille est sur « Page Espèces » (backlog-admin-14a).
    expect(cases).toHaveLength(5)
    expect(cases.filter((c) => !c.checked)).toHaveLength(0)
  })

  it('décocher une Liste rouge écrit son MASQUE, jamais la liste des autorisées', async () => {
    await rendre(undefined)
    fireEvent.click(screen.getByRole('checkbox', { name: /Liste rouge régionale · Ancienne région/ }))
    enregistrer()
    await vi.waitFor(() => expect(payloadStatuts()).toBeDefined())
    expect(payloadStatuts()).toMatchObject({ fiche: { listes_masquees: ['LRR|INSEER22'] } })
  })

  it('décocher une famille écrit son MASQUE', async () => {
    await rendre(undefined)
    fireEvent.click(screen.getByRole('checkbox', { name: /^Protection/ }))
    enregistrer()
    await vi.waitFor(() => expect(payloadStatuts()).toBeDefined())
    expect(payloadStatuts()).toMatchObject({ fiche: { familles_masquees: ['Protection'] } })
  })

  it('un masque déjà en base revient DÉCOCHÉ (l’écran lit ce qu’il a écrit)', async () => {
    await rendre({ fiche: { familles_masquees: ['Protection'] } })
    await vi.waitFor(() =>
      expect((screen.getByRole('checkbox', { name: /^Protection/ }) as HTMLInputElement).checked).toBe(false)
    )
  })

  it('⚠️ n’écrit RIEN quand rien n’a bougé (le « Modifié le… » ne doit pas mentir)', async () => {
    await rendre({ fiche: { familles_masquees: ['Protection'] } })
    // Story backlog-admin-13c : sans modification, pas de barre ; un aller-retour n'en compte aucune.
    expect(screen.queryByTestId('save-bar')).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Protection/ }))
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Protection/ }))
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(save).not.toHaveBeenCalled()
  })

  it('⛔ AC8 — masquer une famille poste la moitié `fiche` ; la moitié `carte` repart TELLE QU’EN BASE', async () => {
    await rendre({ carte: { liste_preferee: 'LRR|INSEER32' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /^Protection/ }))
    enregistrer()
    await vi.waitFor(() => expect(payloadStatuts()).toBeDefined())
    // La pastille n'a jamais été écrite : elle ne se matérialise pas (`pilule` absent).
    expect(payloadStatuts()).toEqual({
      carte: { liste_preferee: 'LRR|INSEER32' },
      fiche: { listes_masquees: [], familles_masquees: ['Protection'] },
    })
  })
})

describe('les deux Listes rouges régionales sont distinguables (F1)', () => {
  it('leur `niveau_admin` les sépare — sans lui, deux lignes identiques', async () => {
    await rendre(undefined)
    expect(screen.getByRole('checkbox', { name: /Liste rouge régionale · Région/ })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: /Liste rouge régionale · Ancienne région/ })).toBeTruthy()
  })
})

describe('l’écran CHIFFRE ce que chaque case retire (F5)', () => {
  it('la famille Liste rouge annonce les espèces qui perdraient tout leur encart', async () => {
    await rendre(undefined)
    const label = screen.getByRole('checkbox', { name: /^Liste rouge\s*:/ }).closest('label')
    // ⚠️ `toLocaleString('fr-FR')` sépare les milliers par une ESPACE FINE INSÉCABLE (U+202F) :
    // comparer à « 1 703 » écrit au clavier échoue sur un texte pourtant correct.
    expect(label?.textContent).toContain((1703).toLocaleString('fr-FR'))
    expect(label?.textContent).toContain('perdraient tout leur encart')
  })
})

describe('avertissements', () => {
  it('masquer toutes les familles annonce que les fiches n’auront plus d’encart', async () => {
    await rendre({ fiche: { familles_masquees: ['Liste rouge', 'Protection'] } })
    expect(await screen.findByTestId('statuts-avertissement-vide')).toBeTruthy()
  })

  it('⚠️ masquer les 3 LISTES suffit à vider l’encart des espèces qui n’ont que ça', async () => {
    // L'admin voit alors sa case « Liste rouge » encore COCHÉE : c'est précisément pourquoi
    // l'avertissement porte sur le résultat, pas sur le nombre de cases décochées.
    await rendre({ fiche: { listes_masquees: ['LRN|TERFXFR', 'LRR|INSEER32', 'LRR|INSEER22'], familles_masquees: ['Protection'] } })
    expect((screen.getByRole('checkbox', { name: /^Liste rouge\s*:/ }) as HTMLInputElement).checked).toBe(true)
    expect(await screen.findByTestId('statuts-avertissement-vide')).toBeTruthy()
  })
})

describe('AC5 — inventaire non déterminable : la section le DIT', () => {
  it('aucune liste, aucune famille ⇒ pas de fausse énumération', async () => {
    loadAdminConfig.mockResolvedValue(config(undefined))
    render(<FicheEspecePanel inventaireStatuts={{ listes: [], familles: [], nbTaxonsAvecBloc: 0 }} />)
    await screen.findByTestId('statuts-especes-config')
    expect(screen.getByText(/ne sont pas déterminables/)).toBeTruthy()
  })
})

describe('corrections de revue adverse (2026-08-05)', () => {
  it('⛔ une famille dont la CASSE a changé en amont reste décochée, et redevient démasquable', async () => {
    // ⚠️ Le défaut mesuré : le rendu compare normalisé (`estFamilleMasquee`), l'écran comparait
    // à l'octet. Sur une base dont l'amont corrige `'Liste rouge'` en `'LISTE ROUGE'`, la fiche
    // masquait la famille pendant que la case s'affichait COCHÉE — et cliquer pour rétablir
    // ajoutait un doublon au masque au lieu de le retirer : la famille devenait masquée à vie,
    // sans aucun moyen de revenir en arrière depuis l'écran qui l'avait causée.
    await rendre({ fiche: { familles_masquees: ['LISTE ROUGE'] } })
    const caseFamille = () =>
      screen.getByRole('checkbox', { name: /^Liste rouge\s*:/ }) as HTMLInputElement
    await vi.waitFor(() =>
      expect(
        caseFamille().checked,
        'la case doit refléter ce que la FICHE fait, pas l’octet stocké'
      ).toBe(false)
    )

    // La recocher retire bien l'entrée, quelle que soit sa graphie.
    fireEvent.click(caseFamille())
    enregistrer()
    await vi.waitFor(() => expect(payloadStatuts()).toBeDefined())
    expect((payloadStatuts() as { fiche?: { familles_masquees?: string[] } }).fiche?.familles_masquees).toEqual([])
  })

  it("l'avertissement de vidage ne promet pas la disparition du bandeau de badges", async () => {
    // Le masquage compose le DÉTAIL (`construireBlocStatuts`) ; `EspeceStatutsBar` — la carte
    // « Statuts de conservation » en haut de fiche — continue de rendre son badge, y compris
    // le code d'une liste que l'admin vient de masquer (décision D4, assumée). Affirmer
    // « plus aucun encart » était donc faux sur la fiche elle-même.
    await rendre({ fiche: { familles_masquees: ['Liste rouge', 'Protection'] } })
    const avert = await screen.findByTestId('statuts-avertissement-vide')
    expect(avert.textContent).toContain('détail')
    expect(avert.textContent).toContain('badges')
  })
})

describe('le masque nomme la région (story backlog-admin-30, AC2)', () => {
  it('avec l’inventaire des régions : « Liste rouge régionale · Hauts-de-France »', async () => {
    loadAdminConfig.mockResolvedValue(config(undefined))
    render(
      <FicheEspecePanel
        inventaireStatuts={INVENTAIRE}
        regionsLr={[
          { cd_sig: 'INSEER32', nom: 'Hauts-de-France', niveau: 'Région', nbTaxons: 2664 },
          { cd_sig: 'INSEER22', nom: 'Picardie', niveau: 'Ancienne région', nbTaxons: 2648 },
        ]}
      />
    )
    await screen.findByTestId('statuts-especes-config')
    await act(async () => {})
    expect(screen.getByRole('checkbox', { name: /^Liste rouge régionale · Hauts-de-France ?:/ })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /^Liste rouge régionale · Picardie \(ancienne région\) ?:/ })).toBeInTheDocument()
    expect(screen.getByTestId('statuts-especes-config').textContent).not.toMatch(/INSEE/)
  })

  it('inventaire illisible (`null`) : le libellé d’avant', async () => {
    loadAdminConfig.mockResolvedValue(config(undefined))
    render(<FicheEspecePanel inventaireStatuts={INVENTAIRE} regionsLr={null} />)
    await screen.findByTestId('statuts-especes-config')
    expect(screen.getByRole('checkbox', { name: /^Liste rouge régionale · Région ?:/ })).toBeInTheDocument()
  })
})
