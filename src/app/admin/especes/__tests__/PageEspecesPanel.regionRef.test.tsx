// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-lr-regionale-noms-de-lieux`, lot B (AC8, AC9, AC11) : la carte « Région de
 * référence » de la page admin Espèces, et l'avertissement du filtre Liste rouge régionale.
 * Story `backlog-lr-region-ref-liste-complete` : la région se choisit dans une liste déroulante,
 * qui montre grisées les LRR de TaxRef que la base n'a pas activées.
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
import type { RegionLrPresente } from '@/lib/regionRefInventaire'
import type { InventaireStatuts } from '@/lib/statutsConfig'

const REGIONS: RegionLrPresente[] = [
  { cd_sig: 'INSEER32', nom: 'Hauts-de-France', niveau: 'Région', nbTaxons: 2664 },
  { cd_sig: 'INSEER22', nom: 'Picardie', niveau: 'Ancienne région', nbTaxons: 2648 },
]

/** Story `backlog-lr-region-ref-liste-complete` : des LRR de TaxRef que la base n'a pas activées. */
const NON_ACTIVEES: RegionLrPresente[] = [
  { cd_sig: 'INSEER53', nom: 'Bretagne', niveau: 'Région', nbTaxons: 1800 },
  { cd_sig: 'INSEER42', nom: 'Alsace', niveau: 'Ancienne région', nbTaxons: 7498 },
]

const FILTRES_LR = [
  { key: 'lr_regionale', label: 'Liste rouge régionale', enabled: true, order: 0 },
  { key: 'lr_nationale', label: 'Liste rouge nationale', enabled: true, order: 1 },
]

/** Story `backlog-admin-30` : les Listes rouges que le menu « Liste rouge privilégiée » propose. */
const INVENTAIRE: InventaireStatuts = {
  listes: [
    { cle: 'LRN|TERFXFR', libelle: 'Liste rouge nationale', niveauAdmin: 'Territoire', nbTaxons: 1483, nbExclusifs: 527 },
    { cle: 'LRR|INSEER32', libelle: 'Liste rouge régionale', niveauAdmin: 'Région', nbTaxons: 640, nbExclusifs: 34 },
    { cle: 'LRR|INSEER22', libelle: 'Liste rouge régionale', niveauAdmin: 'Ancienne région', nbTaxons: 437, nbExclusifs: 12 },
  ],
  familles: [{ cle: 'Liste rouge', libelle: 'Liste rouge', niveauAdmin: null, nbTaxons: 2415, nbExclusifs: 1703 }],
  nbTaxonsAvecBloc: 2641,
}

async function rendre({
  regionRef,
  regions = REGIONS,
  nonActivees = null,
  listePreferee,
}: {
  regionRef?: unknown
  regions?: RegionLrPresente[] | null
  nonActivees?: RegionLrPresente[] | null
  listePreferee?: string
} = {}) {
  loadAdminConfig.mockResolvedValue({
    config: {
      features: {},
      filters_config: [],
      filters_config_arbre: FILTRES_LR,
      filters_config_fiche: [],
      ...(regionRef === undefined ? {} : { region_ref: regionRef }),
      ...(listePreferee === undefined ? {} : { statuts_config: { carte: { liste_preferee: listePreferee } } }),
    },
    updatedAt: {},
  })
  render(<PageEspecesPanel regionsLr={regions} regionsNonActivees={nonActivees} inventaireStatuts={INVENTAIRE} />)
  await screen.findByTestId('region-ref-config')
  await act(async () => {})
}

/** La liste « Région de référence » (story `backlog-lr-region-ref-liste-complete`, AC1). */
const listeRegion = () => screen.getByLabelText('Région de référence') as HTMLSelectElement
const choisir = (valeur: string) => fireEvent.change(listeRegion(), { target: { value: valeur } })
const optionSelectionnee = () => listeRegion().selectedOptions[0]?.textContent

const enregistrer = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
const AVERTISSEMENT = 'Aucune région de référence : ce filtre n’apparaîtra pas sur le site.'

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
})

describe('carte « Région de référence » (AC9)', () => {
  it('propose les Listes rouges régionales de la base, avec nom, niveau et nombre de taxons', async () => {
    await rendre({ regionRef: { cd_sig: [] } })
    const liste = listeRegion()
    expect(liste.tagName).toBe('SELECT')
    expect(optionSelectionnee()).toMatch(/^Aucune/)
    expect(within(liste).getByRole('option', { name: /Hauts-de-France, 2\u202f664 taxons/ })).not.toBeDisabled()
    expect(within(liste).getByRole('option', { name: /Picardie, 2\u202f648 taxons/ })).toBeInTheDocument()
    expect(within(liste).getByRole('group', { name: 'Anciennes régions' })).toBeInTheDocument()
  })

  it('choisir une région l’écrit dans le lot ; revenir à « Aucune » ne compte rien', async () => {
    await rendre({ regionRef: { cd_sig: [] } })
    choisir('INSEER32')
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
    choisir('')
    expect(screen.queryByTestId('save-bar')).toBeNull()
    choisir('INSEER32')
    enregistrer()
    await vi.waitFor(() => expect(save.mock.calls.some((c) => c[0] === 'region_ref')).toBe(true))
    expect(save.mock.calls.find((c) => c[0] === 'region_ref')![1]).toEqual({ cd_sig: ['INSEER32'] })
  })

  it('une région déjà réglée est sélectionnée', async () => {
    await rendre({ regionRef: { cd_sig: ['INSEER32'] } })
    expect(listeRegion()).toHaveValue('INSEER32')
  })

  it('un réglage absent de la base reste visible, jamais effacé en silence', async () => {
    await rendre({ regionRef: { cd_sig: ['INSEER99'] } })
    expect(screen.getByTestId('region-ref-orpheline')).toHaveTextContent('Région 99')
    expect(listeRegion()).toHaveValue('INSEER99')
    expect(optionSelectionnee()).toBe('Région 99, absente de la base')
  })

  it('base illisible : la carte le dit, sans liste inventée', async () => {
    await rendre({ regionRef: { cd_sig: [] }, regions: null })
    expect(screen.queryByRole('combobox', { name: 'Région de référence' })).toBeNull()
    expect(screen.getByTestId('region-ref-config')).toHaveTextContent(/ne sont pas lisibles/)
  })
})

describe('l’absence se voit (AC8)', () => {
  it('filtre régional activé et aucune région : l’avertissement est à côté du filtre', async () => {
    await rendre({ regionRef: { cd_sig: [] } })
    expect(within(screen.getByTestId('arbre-groupe-statut')).getByText(AVERTISSEMENT)).toBeInTheDocument()
  })

  it('une région choisie (même non enregistrée) : plus d’avertissement', async () => {
    await rendre({ regionRef: { cd_sig: [] } })
    choisir('INSEER32')
    expect(screen.queryByText(AVERTISSEMENT)).toBeNull()
  })
})

describe('cohérence filtre et pastille (AC11)', () => {
  it('le filtre s’ouvre sur la régionale, la nationale fait foi : une phrase sous la carte', async () => {
    await rendre({ regionRef: { cd_sig: ['INSEER32'] } })
    expect(screen.getByTestId('region-ref-coherence')).toHaveTextContent(
      'Le filtre Liste rouge de la page Espèces s’ouvre sur la Liste rouge Hauts-de-France, alors que les pastilles des cards et les espèces patrimoniales suivent la Liste rouge nationale.'
    )
  })
})

describe('le menu nomme la région (story backlog-admin-30, AC1)', () => {
  it('« Liste rouge régionale · Hauts-de-France », jamais le code', async () => {
    await rendre({ regionRef: { cd_sig: [] } })
    const menu = screen.getByRole('combobox', { name: 'Liste rouge privilégiée' })
    expect(within(menu).getByRole('option', { name: 'Liste rouge régionale · Hauts-de-France' })).toBeInTheDocument()
    expect(within(menu).getByRole('option', { name: 'Liste rouge régionale · Picardie (ancienne région)' })).toBeInTheDocument()
    expect(menu.textContent).not.toMatch(/INSEE/)
  })
})

describe('une carte « Listes rouges » (story backlog-admin-30, AC3)', () => {
  it('le menu et la région de référence vivent dans la même carte, l’un sous l’autre', async () => {
    await rendre({ regionRef: { cd_sig: [] } })
    const carte = document.getElementById('listes-rouges')!
    expect(carte).not.toBeNull()
    expect(within(carte).getByRole('heading', { name: /Listes rouges/ })).toBeInTheDocument()
    const menu = within(carte).getByRole('combobox', { name: 'Liste rouge privilégiée' })
    const groupe = within(carte).getByRole('combobox', { name: 'Région de référence' })
    expect(menu.compareDocumentPosition(groupe) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // La carte autonome « Région de référence » a disparu.
    expect(screen.queryByRole('heading', { name: 'Région de référence' })).toBeNull()
  })

  it('placée après « Composition de la page Espèces » et avant « Espèces patrimoniales »', async () => {
    await rendre({ regionRef: { cd_sig: [] } })
    const titres = screen.getAllByRole('heading').map((h) => h.textContent ?? '')
    const i = (t: string) => titres.findIndex((x) => x.includes(t))
    expect(i('Composition de la page Espèces')).toBeLessThan(i('Listes rouges'))
    expect(i('Listes rouges')).toBeLessThan(i('Espèces patrimoniales'))
  })
})

describe('la proposition (story backlog-admin-30, AC4)', () => {
  const proposition = () => screen.queryByTestId('listes-rouges-proposition')
  const accepter = () => fireEvent.click(screen.getByRole('button', { name: 'Faire de Hauts-de-France la région de référence' }))

  it('(a) LRR privilégiée sans région de référence : proposée au chargement, un clic la règle', async () => {
    await rendre({ listePreferee: 'LRR|INSEER32' })
    expect(proposition()).toHaveTextContent(
      'Hauts-de-France n’est pas la région de référence de l’observatoire : le filtre Liste rouge de la page Espèces ne propose pas sa liste.'
    )
    expect(screen.queryByTestId('save-bar')).toBeNull()
    accepter()
    expect(listeRegion()).toHaveValue('INSEER32')
    expect(proposition()).toBeNull()
    expect(screen.getByTestId('save-bar')).toHaveTextContent(/1 modification/)
    // Repliée, la carte « Listes rouges » dit qu'elle porte la modification de `region_ref`.
    const carte = document.getElementById('listes-rouges')!
    fireEvent.click(within(carte).getByRole('button', { name: /Listes rouges/ }))
    expect(within(carte).getByText('Modifiée, non enregistrée')).toBeInTheDocument()
  })

  it('(b) une autre région de référence : la seconde phrase', async () => {
    await rendre({ listePreferee: 'LRR|INSEER32', regionRef: { cd_sig: ['INSEER22'] } })
    expect(proposition()).toHaveTextContent(
      'La région de référence de l’observatoire est Picardie : sur tout le site, sa Liste rouge passe devant celle de Hauts-de-France.'
    )
  })

  it('(c) une liste non régionale : rien', async () => {
    await rendre({ listePreferee: 'LRN|TERFXFR' })
    expect(proposition()).toBeNull()
  })

  it('(d) une LRR absente de l’inventaire des régions : rien', async () => {
    await rendre({ listePreferee: 'LRR|INSEER99' })
    expect(proposition()).toBeNull()
  })

  it('(e) clic puis « Annuler » : le brouillon est propre, la proposition revient', async () => {
    await rendre({ listePreferee: 'LRR|INSEER32' })
    accepter()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(listeRegion()).toHaveValue('')
    expect(proposition()).not.toBeNull()
  })

  it('(f) choisir la liste, accepter, enregistrer : les deux clés partent dans le même lot', async () => {
    await rendre({ regionRef: { cd_sig: [] } })
    expect(proposition()).toBeNull()
    fireEvent.change(screen.getByRole('combobox', { name: 'Liste rouge privilégiée' }), { target: { value: 'LRR|INSEER32' } })
    accepter()
    expect(screen.getByTestId('save-bar')).toHaveTextContent(/2 modifications/)
    enregistrer()
    await vi.waitFor(() => expect(save.mock.calls.some((c) => c[0] === 'region_ref')).toBe(true))
    expect(save.mock.calls.find((c) => c[0] === 'region_ref')![1]).toEqual({ cd_sig: ['INSEER32'] })
    const statuts = save.mock.calls.find((c) => c[0] === 'statuts_config')![1] as { carte: { liste_preferee: string } }
    expect(statuts.carte.liste_preferee).toBe('LRR|INSEER32')
  })

  it('choisir « Aucune : la règle habituelle » ne touche pas à la région de référence', async () => {
    await rendre({ listePreferee: 'LRR|INSEER32' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Liste rouge privilégiée' }), { target: { value: '' } })
    expect(proposition()).toBeNull()
    expect(listeRegion()).toHaveValue('')
  })
})

describe('l’avertissement du filtre mène à la carte (story backlog-admin-30, AC5)', () => {
  it('un lien « Régler la région de référence » vers #listes-rouges', async () => {
    await rendre({ regionRef: { cd_sig: [] } })
    const avertissement = screen.getByTestId('region-ref-absente')
    expect(within(avertissement).getByRole('link', { name: 'Régler la région de référence' })).toHaveAttribute('href', '#listes-rouges')
  })
})

describe('la liste montre toutes les LRR de TaxRef (story backlog-lr-region-ref-liste-complete)', () => {
  const phrase = () => screen.queryByTestId('region-ref-non-activees')

  it('AC2/AC3 : deux groupes, les non activées grisées, jamais le code', async () => {
    await rendre({ regionRef: { cd_sig: [] }, nonActivees: NON_ACTIVEES })
    const liste = listeRegion()
    const regions = within(liste).getByRole('group', { name: 'Régions' })
    expect(within(regions).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Bretagne, 1\u202f800 taxons, non activée dans votre base',
      'Hauts-de-France, 2\u202f664 taxons',
    ])
    expect(within(regions).getByRole('option', { name: /Bretagne/ })).toBeDisabled()
    const anciennes = within(liste).getByRole('group', { name: 'Anciennes régions' })
    expect(within(anciennes).getByRole('option', { name: /Alsace/ })).toBeDisabled()
    expect(within(anciennes).getByRole('option', { name: /Picardie/ })).not.toBeDisabled()
    expect(liste.textContent).not.toMatch(/INSEE/)
  })

  it('AC5 : une région grisée, la phrase l’explique', async () => {
    await rendre({ regionRef: { cd_sig: [] }, nonActivees: NON_ACTIVEES })
    expect(phrase()).toHaveTextContent(
      "Les régions grisées ont une Liste rouge dans TaxRef, mais votre base ne l'a pas activée : la choisir n'aurait aucun effet. Pour en activer une, adressez-vous à la personne qui administre votre base GeoNature."
    )
  })

  it('AC5 : aucune grisée, aucune phrase', async () => {
    await rendre({ regionRef: { cd_sig: [] }, nonActivees: [] })
    expect(phrase()).toBeNull()
  })

  it('AC6 : orphelin connu des non activées, en tête et sélectionné, avertissement conservé', async () => {
    await rendre({ regionRef: { cd_sig: ['INSEER53'] }, nonActivees: NON_ACTIVEES })
    expect(listeRegion()).toHaveValue('INSEER53')
    const option = within(listeRegion()).getByRole('option', { name: 'Bretagne, non activée dans votre base' })
    expect(option).not.toBeDisabled()
    expect(screen.getByTestId('region-ref-orpheline')).toBeInTheDocument()
    // Choisir une autre région le remplace : l'option disparaît.
    choisir('INSEER32')
    expect(within(listeRegion()).queryByRole('option', { name: 'Bretagne, non activée dans votre base' })).toBeNull()
  })

  it('AC7 : plusieurs régions réglées, une option désactivée les dit ; choisir les remplace', async () => {
    await rendre({ regionRef: { cd_sig: ['INSEER32', 'INSEER22'] } })
    expect(optionSelectionnee()).toBe('Plusieurs régions réglées')
    expect(within(listeRegion()).getByRole('option', { name: 'Plusieurs régions réglées' })).toBeDisabled()
    expect(screen.getByTestId('region-ref-plusieurs')).toBeInTheDocument()
    choisir('INSEER22')
    enregistrer()
    await vi.waitFor(() => expect(save.mock.calls.some((c) => c[0] === 'region_ref')).toBe(true))
    expect(save.mock.calls.find((c) => c[0] === 'region_ref')![1]).toEqual({ cd_sig: ['INSEER22'] })
  })

  it('AC8 : aucune LRR activée mais TaxRef en porte, la liste s’affiche, toute grisée', async () => {
    await rendre({ regionRef: { cd_sig: [] }, regions: [], nonActivees: NON_ACTIVEES })
    const options = within(listeRegion()).getAllByRole('option')
    expect(options[0]).toHaveTextContent(/^Aucune/)
    expect(options.slice(1).every((o) => (o as HTMLOptionElement).disabled)).toBe(true)
    expect(phrase()).not.toBeNull()
  })

  it('AC8 : ni activée ni non activée : l’avis « aucune Liste rouge régionale »', async () => {
    await rendre({ regionRef: { cd_sig: [] }, regions: [], nonActivees: [] })
    expect(screen.queryByRole('combobox', { name: 'Région de référence' })).toBeNull()
    expect(screen.getByTestId('region-ref-config')).toHaveTextContent(/ne porte aucune Liste rouge régionale/)
  })

  it('AC8 : non activées illisibles (null), les seules activées, sans phrase ni erreur', async () => {
    await rendre({ regionRef: { cd_sig: [] }, nonActivees: null })
    expect(within(listeRegion()).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Aucune : le filtre ne propose pas de Liste rouge régionale',
      'Hauts-de-France, 2\u202f664 taxons',
      'Picardie, 2\u202f648 taxons',
    ])
    expect(phrase()).toBeNull()
  })

  it('AC9 : une non activée n’entre ni dans le menu de la Liste rouge privilégiée, ni dans la proposition', async () => {
    await rendre({ listePreferee: 'LRR|INSEER53', nonActivees: NON_ACTIVEES })
    expect(screen.queryByTestId('listes-rouges-proposition')).toBeNull()
  })
})
