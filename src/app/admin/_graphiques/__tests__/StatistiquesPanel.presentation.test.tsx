// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-15-reglages-affichage-admin` : la carte « Affichage des sections » câblée
 * au brouillon du layout de la story 14a (AC1, AC2, AC7 à AC11, AC15, AC17). Le rendu seul de la
 * carte est prouvé par `AffichageSectionsCard.test.tsx`, la règle d'écriture par
 * `presentationEcran.test.ts`.
 *
 * Le layout de ces scènes vient d'une fixture de layout stocké (l'éditeur à sections est la 14b).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'
import { catalogueDuMonde } from '@/lib/layoutConfig'
import { layoutConfigFragmentSchema } from '@/lib/adminSchemas'
import { STATS_REGISTRY } from '@/lib/statsRegistry'

vi.setConfig({ testTimeout: 15_000 })

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  closestCenter: vi.fn(),
  // Story 14b : `EditeurLayout` appelle `useDroppable` et `pointerWithin`.
  useDroppable: () => ({ setNodeRef: vi.fn(), isOver: false }),
  pointerWithin: vi.fn(),
  PointerSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn(() => []),
}))
vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  verticalListSortingStrategy: vi.fn(),
  useSortable: () => ({
    attributes: {}, listeners: {}, setNodeRef: vi.fn(), transform: null, transition: '', isDragging: false,
  }),
  arrayMove: <T,>(liste: T[]): T[] => liste,
}))
vi.mock('@dnd-kit/utilities', () => ({ CSS: { Transform: { toString: () => '' } } }))

let jeton = 0
let refusSandbox = false
type SaveManyFn = (changes: ChangementAdmin[]) => Promise<ResultatLot | null>
const saveMany = vi.fn<SaveManyFn>(async (changes) => {
  if (refusSandbox) return null
  const versions: Record<string, string> = {}
  for (const c of changes) {
    const mondes = (c.key as string) === 'layout_config_monde' ? Object.keys((c.data as { mondes: object }).mondes) : null
    if (mondes) for (const m of mondes) versions[`layout_config_monde.${m}`] = String(++jeton).padStart(32, '0')
    else versions[c.key] = `v2-${c.key}`
  }
  return { updated_at: {}, versions }
})
const ouvrirPreview = vi.fn(async (_cible?: { chemin: string; onglet: Window }) => true)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    dernierRefusSandbox: () => refusSandbox,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    dernierEchec: () => null,
    ouvrirPreview,
  }),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/graphiques-presentation',
  useRouter: () => ({ push: vi.fn() }),
}))
const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  loadStatInfo: vi.fn(async () => ({})),
  saveStatInfo: vi.fn(async () => {}),
}))
const loadCommunesStats = vi.fn()
const loadCatalogueEspeces = vi.fn()
vi.mock('@/utils/csvLoader', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadCommunesStats: (...a: unknown[]) => loadCommunesStats(...a),
  loadCatalogueEspeces: (...a: unknown[]) => loadCatalogueEspeces(...a),
}))

import { StatistiquesPanel } from '../StatistiquesPanel'

const T = catalogueDuMonde('territoire')
const E = catalogueDuMonde('espece')
const stat = (cle: string) => ({ type: 'stat', cle })
const titre = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!.title
const section = (id: string, cles: readonly string[], extra: object = {}) => ({ type: 'section', id, titre: 'Faune', blocs: cles.map(stat), ...extra })

const HISTORIQUE_T = T.map((key) => ({ key, label: titre(key), enabled: true, visible_by_default: true }))
const AVEC_SECTION_T = { blocs: [stat(T[0]), section('sec-aaaaaa', T.slice(1, 3))] }
const AVEC_SECTION_E = { blocs: [section('sec-bbbbbb', E.slice(0, 2), { description: 'Les graphiques de base' })] }

const lots = (): ChangementAdmin[][] => saveMany.mock.calls.map((c) => c[0])
const dernierLot = (): ChangementAdmin[] => lots().at(-1) ?? []
const entreeLayout = () => dernierLot().find((c) => (c.key as string) === 'layout_config_monde')
const barre = () => screen.queryByTestId('save-bar')
const compteur = () => within(screen.getByTestId('save-bar')).getAllByText(/modifications? non enregistrées?/)[0].textContent
const radio = (libelle: string) => screen.getByRole('radio', { name: libelle }) as HTMLInputElement
const interrupteur = (libelle: string) => screen.getByRole('switch', { name: libelle })
const basculer = (libelle: string) =>
  fireEvent.click(screen.getByDisplayValue(libelle).closest('div')!.parentElement!.querySelector('input[type="checkbox"]')!)
const enregistrer = async (n: number) => {
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
  await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(n))
  await vi.waitFor(() => expect(barre()).toBeNull())
}
const carte = () => screen.getByRole('heading', { name: 'Affichage des sections' }).closest('.modern-card') as HTMLElement

const monterTerritoire = async (layout: unknown, opts: { previewDisponible?: boolean; communeServie?: boolean } = {}) => {
  loadAdminConfig.mockResolvedValue({
    config: { stats_config: HISTORIQUE_T, features: {}, ...(layout === undefined ? {} : { layout_config: layout }) },
    updatedAt: { stats_config: '2026-10-01T10:00:00Z' },
    versions: { stats_config: 'v-stats', 'layout_config_monde.territoire': 'a'.repeat(32) },
  })
  render(<StatistiquesPanel context="territoire" previewDisponible={opts.previewDisponible} communeServie={opts.communeServie} />)
  await screen.findByDisplayValue(titre(T[0]))
}
const monterEspece = async (layout: unknown, opts: { previewDisponible?: boolean } = {}) => {
  loadAdminConfig.mockResolvedValue({ config: { visu_config: {}, layout_config: layout }, updatedAt: {}, versions: {} })
  render(<StatistiquesPanel context="fiche" previewDisponible={opts.previewDisponible} />)
  await screen.findByDisplayValue('Détail des statuts')
}

beforeEach(() => {
  saveMany.mockClear()
  ouvrirPreview.mockClear()
  loadAdminConfig.mockReset()
  loadCommunesStats.mockReset()
  loadCatalogueEspeces.mockReset()
  jeton = 0
  refusSandbox = false
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('AC1 : la carte au-dessus de la liste, sans « Modifié le »', () => {
  it('Territoires : la carte précède celle de la liste et ne date rien', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } })
    const liste = screen.getByRole('heading', { name: 'Graphiques des pages territoire' }).closest('.modern-card')!
    expect(carte().compareDocumentPosition(liste) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(carte()).queryByText(/Modifié le/)).toBeNull()
  })
})

describe('AC2 : sans section au brouillon, une ligne', () => {
  // Amendé par la story `backlog-bandeau-6` (D6-2) : la disposition se règle sans section, et ses
  // liens d'aperçu avec elle ; toujours aucune action de création de section dans la carte.
  it('monde dérivé : la disposition, la ligne et le lien d’aperçu, rien d’autre, même en bac à sable', async () => {
    await monterTerritoire(undefined, { previewDisponible: true })
    expect(within(carte()).getByText('Les réglages des sections apparaissent dès que la liste ci-dessous compte une section.')).toBeTruthy()
    expect(within(carte()).queryAllByRole('button').map((b) => b.textContent)).toEqual(['Voir l’effet sur une page territoire'])
    expect(within(carte()).queryAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['classique', 'lateral'])
  })

  it('un monde à sections montre ses réglages, sans enregistrement préalable', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } })
    expect(radio('Dans le sommaire uniquement').checked).toBe(true)
    expect(barre()).toBeNull()
  })
})

describe('AC7 : l’absence est préservée, la barre ne compte rien', () => {
  it('« À gauche » puis « Au centre » : barre à 0 ; « Dans la page » puis « Dans le sommaire uniquement » : barre à 0', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } })
    fireEvent.click(radio('À gauche'))
    expect(compteur()).toBe('1 modification non enregistrée')
    fireEvent.click(radio('Au centre'))
    expect(barre()).toBeNull()
    fireEvent.click(radio('Dans la page, au-dessus de leurs graphiques'))
    expect(compteur()).toBe('1 modification non enregistrée')
    fireEvent.click(radio('Dans le sommaire uniquement'))
    expect(barre()).toBeNull()
  })

  it('`description` basculée deux fois : barre à 0', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } })
    fireEvent.click(interrupteur('Montrer la description de chaque section'))
    expect(compteur()).toBe('1 modification non enregistrée')
    fireEvent.click(interrupteur('Montrer la description de chaque section'))
    expect(barre()).toBeNull()
  })

  it('AC5 : l’aide de la description lit les sections du brouillon', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } })
    expect(screen.getByText('Aucune de vos sections n’a de description pour l’instant.')).toBeTruthy()
  })
})

describe('AC8, AC9 : une seule entrée de lot, l’autre monde intact', () => {
  it('présentation seule sur un monde à `blocs` stocké : la clé du layout, la seule feuille `presentation`', async () => {
    const espece = { blocs: [stat(E[0])] }
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T, espece } })
    fireEvent.click(radio('Dans la page, au-dessus de leurs graphiques'))
    fireEvent.click(radio('Toujours l’ordre de la liste ci-dessous'))
    fireEvent.click(radio('À droite'))
    expect(compteur()).toBe('3 modifications non enregistrées')
    await enregistrer(1)
    const lot = dernierLot()
    expect(lot.map((c) => c.key)).toEqual(['layout_config_monde'])
    expect(entreeLayout()!.data).toEqual({
      mondes: { territoire: { presentation: { titres: 'page', ordre: 'admin', sommaire: { position_bouton: 'droite' } } } },
    })
    expect(entreeLayout()!.version).toBe('a'.repeat(32))
    // AC9 : la charge complète garde l'autre monde tel que la base le porte.
    expect((entreeLayout()!.options?.valeurComplete as { mondes: Record<string, unknown> }).mondes.espece).toEqual(espece)
  })

  it('les blocs seuls (un attribut) : aucun `presentation` au lot', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } })
    basculer(titre(T[4]))
    await enregistrer(1)
    expect(dernierLot().map((c) => c.key)).toEqual(['stats_config'])
    expect(JSON.stringify(dernierLot())).not.toContain('presentation')
  })

  it('Espèces : le fragment ne porte que `espece`, et jamais `ordre`', async () => {
    await monterEspece({ version: 1, mondes: { espece: AVEC_SECTION_E, territoire: { blocs: [stat(T[0])] } } })
    expect(screen.queryByRole('radio', { name: 'Toujours l’ordre de la liste ci-dessous' })).toBeNull()
    expect(screen.getByText('Sur les fiches, les graphiques suivent toujours l’ordre de la liste ci-dessous.')).toBeTruthy()
    fireEvent.click(radio('Dans la page, au-dessus de leurs graphiques'))
    fireEvent.click(interrupteur('Permettre d’afficher ou de masquer les graphiques depuis le sommaire'))
    await enregistrer(1)
    expect(entreeLayout()!.data).toEqual({ mondes: { espece: { presentation: { titres: 'page', sommaire: { pilules: true } } } } })
    expect(JSON.stringify(entreeLayout()!.data)).not.toContain('ordre')
    // AC5 : une section du brouillon décrite, aucune aide.
    expect(screen.queryByText('Aucune de vos sections n’a de description pour l’instant.')).toBeNull()
  })
})

describe('AC15 : monde illisible', () => {
  it('lecture seule, et aucun réglage ne part au lot', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: { ...AVEC_SECTION_T, presentation: { titres: 'page', inconnu: 1 } } } })
    const reglages = screen.getByTestId('affichage-sections-reglages') as HTMLFieldSetElement
    expect(reglages.disabled).toBe(true)
    // Valeurs lues au mieux.
    expect(radio('Dans la page, au-dessus de leurs graphiques').checked).toBe(true)
  })
})

describe('AC10, AC11 : les liens d’aperçu', () => {
  const ongletFactice = () => ({ opener: {}, location: { href: 'about:blank' }, close: vi.fn() }) as unknown as Window

  it('bac à sable : l’onglet s’ouvre au clic, le brouillon est capturé, la page de la commune la plus observée est visée', async () => {
    const onglet = ongletFactice()
    vi.spyOn(window, 'open').mockReturnValue(onglet)
    refusSandbox = true
    loadCommunesStats.mockResolvedValue([{ insee: '80001', nb_obs: 3 }, { insee: '80021', nb_obs: 40 }])
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } }, { previewDisponible: true, communeServie: true })
    fireEvent.click(radio('Dans la page, au-dessus de leurs graphiques'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Voir l’effet sur une page territoire' }))
    })
    expect(window.open).toHaveBeenCalledWith('', '_blank')
    await vi.waitFor(() => expect(ouvrirPreview).toHaveBeenCalledTimes(1))
    expect(saveMany).toHaveBeenCalledTimes(1)
    expect(entreeLayout()!.data).toEqual({ mondes: { territoire: { presentation: { titres: 'page' } } } })
    expect(ouvrirPreview).toHaveBeenCalledWith({ chemin: '/territoire/com/80021', onglet })
  })

  it('bac à sable sans modification : rien n’est posté, la charge accumulée s’ouvre quand même', async () => {
    vi.spyOn(window, 'open').mockReturnValue(ongletFactice())
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } }, { previewDisponible: true, communeServie: false })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Voir l’effet sur une page territoire' }))
    })
    await vi.waitFor(() => expect(ouvrirPreview).toHaveBeenCalledTimes(1))
    expect(saveMany).not.toHaveBeenCalled()
    // Type commune non activé : l'accueil, sans lire les communes.
    expect(ouvrirPreview.mock.calls[0][0]!.chemin).toBe('/territoires')
    expect(loadCommunesStats).not.toHaveBeenCalled()
  })

  it('AC11 : hors bac à sable, rien n’est enregistré, la page s’ouvre avec les réglages enregistrés', async () => {
    vi.spyOn(window, 'open').mockReturnValue(ongletFactice())
    loadCommunesStats.mockRejectedValue(new Error('401'))
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } }, { communeServie: true })
    fireEvent.click(radio('À gauche'))
    expect(screen.getByTestId('affichage-sections-annonce').textContent).toBe(
      'La page s’ouvre avec les réglages enregistrés : enregistrez pour y voir vos modifications.',
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Voir l’effet sur une page territoire' }))
    })
    await vi.waitFor(() => expect(ouvrirPreview).toHaveBeenCalledTimes(1))
    expect(saveMany).not.toHaveBeenCalled()
    // Lecture échouée : l'accueil du monde.
    expect(ouvrirPreview.mock.calls[0][0]!.chemin).toBe('/territoires')
    expect(compteur()).toBe('1 modification non enregistrée')
  })

  it('AC15 : sur un monde illisible, le lien n’enregistre rien, même en bac à sable', async () => {
    vi.spyOn(window, 'open').mockReturnValue(ongletFactice())
    await monterTerritoire(
      { version: 1, mondes: { territoire: { ...AVEC_SECTION_T, presentation: { inconnu: 1 } } } },
      { previewDisponible: true },
    )
    basculer(titre(T[4]))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Voir l’effet sur une page territoire' }))
    })
    await vi.waitFor(() => expect(ouvrirPreview).toHaveBeenCalledTimes(1))
    expect(saveMany).not.toHaveBeenCalled()
    // Revue 15 : la carte dit que la page s'ouvre sans les modifications, et pourquoi.
    expect(screen.getByTestId('affichage-sections-annonce').textContent).toBe(
      'La page s’ouvre avec les réglages enregistrés, sans vos modifications. Ces sections contiennent des réglages que cette version de l’observatoire ne connaît pas.',
    )
  })

  it('revue 15 : un titre de section vide, le lien n’enregistre rien et le dit, la barre reste bloquée', async () => {
    vi.spyOn(window, 'open').mockReturnValue(ongletFactice())
    refusSandbox = true
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } }, { previewDisponible: true })
    // Le panneau de la section s'ouvre par « Modifier » ; son titre y est un champ.
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-ligne="sec-aaaaaa"][data-commande="modifier"]')!)
    fireEvent.change(document.querySelector<HTMLInputElement>('[data-titre-section]')!, { target: { value: '' } })
    expect(screen.getByTestId('affichage-sections-annonce').textContent).toBe(
      'La page s’ouvre avec les réglages enregistrés, sans vos modifications. Donnez un titre à chaque section.',
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Voir l’effet sur une page territoire' }))
    })
    await vi.waitFor(() => expect(ouvrirPreview).toHaveBeenCalledTimes(1))
    expect(saveMany).not.toHaveBeenCalled()
    expect(compteur()).toBe('1 modification non enregistrée')
  })

  it('revue 15 : pendant un enregistrement en vol, les liens sont désactivés (l’onglet ne s’ouvre jamais sans la capture)', async () => {
    let lacher!: () => void
    const enVol = new Promise<void>((r) => { lacher = r })
    saveMany.mockImplementationOnce(async () => {
      await enVol
      return null
    })
    refusSandbox = true
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T } }, { previewDisponible: true })
    fireEvent.click(radio('À gauche'))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    const lien = screen.getByRole('button', { name: 'Voir l’effet sur une page territoire' }) as HTMLButtonElement
    expect(lien.disabled).toBe(true)
    await act(async () => {
      lacher()
      await enVol
    })
    await vi.waitFor(() => expect(lien.disabled).toBe(false))
  })

  it('Espèces : une lecture du catalogue sert les deux liens, la fiche espèce puis la fiche de sa famille', async () => {
    refusSandbox = true
    vi.spyOn(window, 'open').mockImplementation(() => ongletFactice())
    loadCatalogueEspeces.mockResolvedValue([
      { cd_ref: 2, nb_obs: 10, cd_ref_famille: 300 },
      { cd_ref: 5, nb_obs: 80, cd_ref_famille: 186 },
    ])
    await monterEspece({ version: 1, mondes: { espece: AVEC_SECTION_E } }, { previewDisponible: true })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Voir l’effet sur une fiche espèce' }))
    })
    await vi.waitFor(() => expect(ouvrirPreview).toHaveBeenCalledTimes(1))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Voir l’effet sur une fiche taxon' }))
    })
    await vi.waitFor(() => expect(ouvrirPreview).toHaveBeenCalledTimes(2))
    expect(ouvrirPreview.mock.calls.map((c) => c[0]!.chemin)).toEqual(['/espece/5', '/taxon/famille/186'])
    expect(loadCatalogueEspeces).toHaveBeenCalledTimes(1)
  })

  it('le catalogue n’est jamais lu au montage', async () => {
    await monterEspece({ version: 1, mondes: { espece: AVEC_SECTION_E } }, { previewDisponible: true })
    expect(loadCatalogueEspeces).not.toHaveBeenCalled()
    expect(loadCommunesStats).not.toHaveBeenCalled()
  })
})

// ─── Story backlog-bandeau-6 : la disposition, l'ouverture des sections, la section ouverte à l'arrivée ───

const DEUX_SECTIONS_T = {
  blocs: [stat(T[0]), section('sec-aaaaaa', T.slice(1, 3)), section('sec-cccccc', T.slice(3, 5), { titre: 'Flore' })],
}
const choixSection = () => screen.getByRole('combobox', { name: 'Section ouverte à l’arrivée' }) as HTMLSelectElement

describe('backlog-bandeau-6, AC8 : la disposition part au lot, seule', () => {
  it('Territoires, « Bandeau latéral » : une entrée, feuille `presentation` seule, l’autre monde intact', async () => {
    const espece = { blocs: [stat(E[0])] }
    await monterTerritoire({ version: 1, mondes: { territoire: AVEC_SECTION_T, espece } })
    fireEvent.click(radio('Bandeau latéral'))
    expect(compteur()).toBe('1 modification non enregistrée')
    await enregistrer(1)
    expect(dernierLot().map((c) => c.key)).toEqual(['layout_config_monde'])
    expect(entreeLayout()!.data).toEqual({ mondes: { territoire: { presentation: { disposition: 'lateral' } } } })
    expect((entreeLayout()!.options?.valeurComplete as { mondes: Record<string, unknown> }).mondes.espece).toEqual(espece)
  })

  it('Espèces, « Bandeau latéral » puis « Toujours une à la fois » : jamais `ordre`', async () => {
    await monterEspece({ version: 1, mondes: { espece: AVEC_SECTION_E, territoire: { blocs: [stat(T[0])] } } })
    fireEvent.click(radio('Bandeau latéral'))
    fireEvent.click(radio('Toujours une à la fois'))
    await enregistrer(1)
    expect(entreeLayout()!.data).toEqual({ mondes: { espece: { presentation: { disposition: 'lateral', sections_ouvertes: 'une' } } } })
  })

  it('monde dérivé : « Bandeau latéral » part avec les blocs dérivés (transfert), le fragment passe le schéma', async () => {
    await monterTerritoire(undefined)
    fireEvent.click(radio('Bandeau latéral'))
    await enregistrer(1)
    const data = entreeLayout()!.data as { mondes: { territoire: Record<string, unknown> } }
    expect(Object.keys(data.mondes.territoire).sort()).toEqual(['blocs', 'presentation'])
    expect(data.mondes.territoire.presentation).toEqual({ disposition: 'lateral' })
    expect(layoutConfigFragmentSchema.safeParse(data).success).toBe(true)
  })
})

describe('backlog-bandeau-6, AC4 : masqué, jamais effacé', () => {
  const REGLE = { titres: 'page', ordre: 'admin', sommaire: { pilules: true, position_bouton: 'gauche' } }

  it('« Bandeau latéral » ne pose que la disposition ; revenir au tableau de bord : barre à 0', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: { ...AVEC_SECTION_T, presentation: REGLE } } })
    fireEvent.click(radio('Bandeau latéral'))
    expect(screen.queryByRole('group', { name: 'Titres des sections' })).toBeNull()
    // L'ordre reste réglable : les titres sont toujours dans la page en bandeau latéral.
    expect(radio('Toujours l’ordre de la liste ci-dessous').checked).toBe(true)
    fireEvent.click(radio('Tableau de bord'))
    expect(barre()).toBeNull()
    fireEvent.click(radio('Bandeau latéral'))
    await enregistrer(1)
    expect(entreeLayout()!.data).toEqual({ mondes: { territoire: { presentation: { ...REGLE, disposition: 'lateral' } } } })
  })

  it('les réglages du bandeau latéral survivent au retour au tableau de bord', async () => {
    const presentation = { disposition: 'lateral', sections_ouvertes: 'une', section_initiale: 'sec-cccccc' }
    await monterTerritoire({ version: 1, mondes: { territoire: { ...DEUX_SECTIONS_T, presentation } } })
    expect(choixSection().value).toBe('sec-cccccc')
    fireEvent.click(radio('Tableau de bord'))
    expect(screen.getByText('Les réglages du bandeau latéral sont conservés : ils s’appliquent si vous choisissez cette disposition.')).toBeTruthy()
    await enregistrer(1)
    expect(entreeLayout()!.data).toEqual({ mondes: { territoire: { presentation: { ...presentation, disposition: 'classique' } } } })
  })
})

describe('backlog-bandeau-6, AC6 : la section ouverte à l’arrivée', () => {
  const LATERAL = { ...DEUX_SECTIONS_T, presentation: { disposition: 'lateral' } }

  it('les sections du brouillon, dans l’ordre ; choisir « Flore » pose le pointeur, « Première section… » le retire', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: LATERAL } })
    expect([...choixSection().options].map((o) => o.textContent)).toEqual(['Première section qui a des données', 'Faune', 'Flore'])
    expect(choixSection().value).toBe('')
    fireEvent.change(choixSection(), { target: { value: 'sec-cccccc' } })
    expect(compteur()).toBe('1 modification non enregistrée')
    fireEvent.change(choixSection(), { target: { value: '' } })
    expect(barre()).toBeNull()
    fireEvent.change(choixSection(), { target: { value: 'sec-cccccc' } })
    await enregistrer(1)
    expect(entreeLayout()!.data).toEqual({ mondes: { territoire: { presentation: { disposition: 'lateral', section_initiale: 'sec-cccccc' } } } })
  })

  it('pointeur enregistré, « Première section… » : la feuille part sans la clé', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: { ...DEUX_SECTIONS_T, presentation: { disposition: 'lateral', section_initiale: 'sec-aaaaaa' } } } })
    expect(choixSection().value).toBe('sec-aaaaaa')
    fireEvent.change(choixSection(), { target: { value: '' } })
    await enregistrer(1)
    expect(entreeLayout()!.data).toEqual({ mondes: { territoire: { presentation: { disposition: 'lateral' } } } })
  })

  it('vider le titre de la section pointée ne change pas le choix affiché (lu sur le brouillon)', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: { ...DEUX_SECTIONS_T, presentation: { disposition: 'lateral', section_initiale: 'sec-cccccc' } } } })
    fireEvent.click(screen.getByRole('button', { name: 'Modifier la section « Flore »' }))
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: '' } })
    expect(choixSection().value).toBe('sec-cccccc')
    expect(choixSection().selectedOptions[0].textContent).toBe('Section sans titre')
  })

  it('supprimer la section pointée depuis la liste ramène le choix sur « Première section… »', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: { ...DEUX_SECTIONS_T, presentation: { disposition: 'lateral', section_initiale: 'sec-cccccc' } } } })
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer la section « Flore »' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer la section' }))
    expect(choixSection().value).toBe('')
    expect([...choixSection().options].map((o) => o.textContent)).toEqual(['Première section qui a des données', 'Faune'])
    expect(screen.getByText('Une seule section : la page l’affiche en entier. Ces réglages s’appliquent dès la deuxième section.')).toBeTruthy()
  })

  it('« Toujours toutes » masque le choix sans toucher le pointeur au lot', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: { ...DEUX_SECTIONS_T, presentation: { disposition: 'lateral', section_initiale: 'sec-cccccc' } } } })
    fireEvent.click(radio('Toujours toutes'))
    expect(screen.queryByRole('combobox', { name: 'Section ouverte à l’arrivée' })).toBeNull()
    await enregistrer(1)
    expect(entreeLayout()!.data).toEqual({
      mondes: { territoire: { presentation: { disposition: 'lateral', section_initiale: 'sec-cccccc', sections_ouvertes: 'toutes' } } },
    })
  })
})

describe('backlog-bandeau-6, AC9 : monde illisible', () => {
  it('la disposition et la section initiale en lecture seule', async () => {
    await monterTerritoire({ version: 1, mondes: { territoire: { ...DEUX_SECTIONS_T, presentation: { disposition: 'lateral', inconnu: 1 } } } })
    expect((screen.getByTestId('affichage-sections-reglages') as HTMLFieldSetElement).disabled).toBe(true)
    expect(radio('Bandeau latéral').checked).toBe(true)
  })
})
