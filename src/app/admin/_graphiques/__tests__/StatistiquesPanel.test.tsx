// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — StatistiquesPanel (story 12-2 / T3).
 *
 * Vérifie le paramétrage par `context` : le panneau « fiche » charge `visu_config`
 * et liste les visus fiche (recharge la bonne liste, §100), et sa sauvegarde POST le
 * payload `visu_config` exact via l'unique writer (§101 / INV-F). Le panneau
 * « territoire » charge `stats_config` (backend distinct préservé).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'
import { visuConfigToFicheItems } from '@/lib/visu/adminVisuEditor'
import { ficheVisuIsEditorial, ficheVisuLabel } from '@/lib/fiches/registry'
import { CONDITIONS_DONNEES } from '@/lib/fiches/conditionsDonnees'

// Plafond de délai de ce fichier : 15 s, abaissé de 45 s le 2026-10-12 par la story
// `backlog-admin-accordeons-montage-paresseux`.
//
// Historique : le monde fiche monte ~40 lignes, chacune avec une grille de 41 pastilles d'icône.
// Tant que les panneaux repliés étaient montés (masqués en CSS seulement), la page portait ~1 700
// boutons, et les requêtes `*ByRole` calculaient le nom accessible de chacun. Le délai avait été
// relevé deux fois (30 s, puis 45 s), et le fichier rougissait encore par intermittence sous la
// charge de la suite complète. Depuis la story, un panneau n'est monté qu'au premier dépliage :
// les tests déplient la ligne qu'ils modifient, comme un admin (`deplier`, `deplierPremiere`),
// et ceux qui prouvent une unicité ou une absence sur la page déplient tout (`deplierTout`).
//
// Mesuré seul, trois passages : fichier 106 à 108 s avant, 24,5 à 25,5 s après ; test le plus
// lent 15,8 s avant, 3,9 s après (un test qui déplie tout le monde fiche). D'où 15 s, marge ×4.
//
// ⛔ Si un test approche ce plafond, chercher d'abord un `deplierTout` ou un `*ByRole` nommé sur
// la page entière, avant de relever le délai.
vi.setConfig({ testTimeout: 15_000 })

// dnd-kit mocké (le rendu DndContext/Sortable n'est pas l'objet du test)
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  closestCenter: vi.fn(),
  PointerSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn(() => []),
  // Story `backlog-sommaire-14b` : l'éditeur à sections pose une zone de dépôt par section.
  useDroppable: () => ({ setNodeRef: vi.fn(), isOver: false }),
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
  updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-06-11T10:00:00.000Z'])),
  versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
}))
const notify = vi.fn()
const dernierRefusSandbox = vi.fn(() => false)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify,
    toast: { visible: false, message: '', isError: false },
    // Faux par défaut : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox,
    ouvrirPreview: vi.fn(),
  }),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/especes/graphiques',
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('@/lib/sandboxAdmin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sandboxAdmin')>()),
  isSandboxAdminEnabled: () => false,
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  loadStatInfo: vi.fn(async () => ({})),
  saveStatInfo: vi.fn(async () => {}),
}))

// Story backlog-liste-patrimoniale-colonnes-lr : la page Territoires › Graphiques charge, côté
// serveur, les Listes rouges de l'observatoire nommées comme les en-têtes du tableau.
vi.mock('@/lib/statutsConfigServer', () => ({
  getInventaireStatuts: vi.fn(async () => ({
    listes: [{ cle: 'LRN|TERFXFR', libelle: 'Liste rouge nationale', niveauAdmin: null, nbTaxons: 212, nbExclusifs: 0 }],
    familles: [],
    nbTaxonsAvecBloc: 0,
  })),
}))
vi.mock('@/lib/nomsListesLr', () => ({
  nommerListesLr: vi.fn(async () => ({ 'LRN|TERFXFR': 'Liste rouge France métropolitaine' })),
}))
// Story `backlog-sommaire-15` : la page Territoires lit si le type commune est proposé (lien d'aperçu).
vi.mock('@/lib/adminConfig', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAdminConfigCached: vi.fn(async () => ({ territories_config: [] })),
}))
vi.mock('@/lib/territoireConfigServeur', () => ({ getTypesTerritoire: vi.fn(async () => []) }))

import { StatistiquesPanel, cleExplication } from '../StatistiquesPanel'
import { saveStatInfo } from '@/lib/data/admin'
import { RefusSandboxError, MESSAGE_REFUS_SANDBOX } from '@/lib/sandboxAdmin'
import GraphiquesTerritoiresPage from '../../territoires/graphiques/page'
import GraphiquesEspecesPage from '../../especes/graphiques/page'

/** Les entrées du dernier lot. */
const dernierLot = (): ChangementAdmin[] => saveMany.mock.calls.at(-1)?.[0] ?? []
const entree = (cle: string) => dernierLot().find((c) => c.key === cle)
/** Bascule l'interrupteur « affiché » de la ligne dont le titre éditable vaut `titre`. */
const basculerLigne = (titre: string) => {
  const caseLigne = screen.getByDisplayValue(titre).closest('div')!.parentElement!.querySelector('input[type="checkbox"]')!
  fireEvent.click(caseLigne)
}
// Cherché dans la barre seule : sur la page entière, `*ByRole` nommé calcule le nom de chaque bouton.
const enregistrer = () => fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
/**
 * Déplier une ligne, comme un admin : un panneau replié n'est pas monté (story
 * `backlog-admin-accordeons-montage-paresseux`). Recherche par `aria-label`, jamais par rôle
 * nommé : sur une page entière, `*ByRole` calcule le nom accessible de chaque bouton.
 */
// Story `backlog-sommaire-14b` : par sélecteur d'attribut, plus par `*ByLabelText` (voir `deplierTout`).
const boutonPersonnaliser = (selecteur: string) =>
  vi.waitFor(() => {
    const bouton = document.querySelector<HTMLButtonElement>(selecteur)
    if (!bouton) throw new Error(`aucun bouton ${selecteur}`)
    return bouton
  })
const deplier = async (libelle: string) =>
  fireEvent.click(await boutonPersonnaliser(`button[aria-label=${JSON.stringify(`Personnaliser ${libelle}`)}]`))
/** Déplier la première ligne personnalisable de la page. */
const deplierPremiere = async () => fireEvent.click(await boutonPersonnaliser('button[aria-label^="Personnaliser "]'))
/** Tout déplier : pour qu'une unicité sur la page soit une preuve, pas l'effet du repli. */
// Story `backlog-sommaire-14b` : un sélecteur direct, pas `findAllByLabelText`. Chaque ligne porte
// désormais Monter, Descendre, « Déplacer vers » et « Déplacer » : la requête par libellé, qui
// calcule les libellés de chaque élément étiquetable de la page, prenait 7,4 s à elle seule.
const deplierTout = async () => {
  await screen.findAllByDisplayValue(/./)
  for (const bouton of document.querySelectorAll<HTMLButtonElement>('button[aria-expanded="false"][aria-label^="Personnaliser "]')) {
    fireEvent.click(bouton)
  }
}

// Story 18-6 : l'éditeur fiche projette l'UNION (natives ∪ 13 promues) dans l'ordre de lecture A.8.
// On dérive l'attente de la source réelle de la projection (aucune liste recopiée).
const FULL_FICHE_KEYS = visuConfigToFicheItems({}).map((i) => i.key)

beforeEach(() => {
  saveMany.mockClear()
  notify.mockClear()
  dernierRefusSandbox.mockReset().mockReturnValue(false)
  loadAdminConfig.mockReset()
  vi.mocked(saveStatInfo).mockReset().mockResolvedValue(undefined)
})

describe('StatistiquesPanel — context="fiche" (backend visu_config)', () => {
  it('charge visu_config et liste les visus fiche (labels du registre)', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    // libellé d'une visu fiche connue (c'était « Statuts de conservation » / `fiche.statutLr`
    // jusqu'au retrait du badge consolidé, le 2026-08-06)
    expect(await screen.findByDisplayValue('Détail des statuts')).toBeTruthy()
    // Story backlog-sommaire-14b (AC17) : le titre nomme ce que voit le visiteur.
    expect(screen.getByText('Graphiques des fiches espèce et taxon')).toBeTruthy()
  })

  it('Enregistrer → `visu_config` au lot avec le payload exact (union natives ∪ promues, ordre A.8, la seule visu masquée) et sa version', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {}, versions: { visu_config: 'v-visu' } })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    // Rien n'est modifié : pas de barre, donc pas de bouton (S3-D1).
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
    basculerLigne('Chiffres clés')
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    // Story backlog-sommaire-14a : plus d'`order` ; le monde n'ayant pas de layout, l'ordre
    // historique (ici l'ordre A.8) est transféré dans le même lot, sous le jeton du monde.
    expect(dernierLot()).toEqual([
      { key: 'visu_config', data: { hidden: { 'fiche.kpi': true } }, version: 'v-visu' },
      {
        key: 'layout_config_monde',
        data: { mondes: { espece: { blocs: FULL_FICHE_KEYS.map((cle) => ({ type: 'stat', cle })) } } },
        cleVersion: 'layout_config_monde.espece',
        options: { valeurComplete: { version: 1, mondes: { espece: { blocs: FULL_FICHE_KEYS.map((cle) => ({ type: 'stat', cle })) } } } },
        version: null,
      },
    ])
    // La date de la carte suit l'écriture (formateur unique, fuseau Europe/Paris).
    await screen.findByText('Modifié le 11/06/2026 à 12:00')
  })

  it('reflète une visu masquée (enabled=false) chargée depuis visu_config', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { visu_config: { hidden: { 'fiche.kpi': true } } },
      updatedAt: {},
    })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    // le toggle "Activé/Visible" de la visu masquée est décoché
    const kpiToggle = screen.getByDisplayValue('Chiffres clés')
      .closest('div')!
      .parentElement!.querySelector('input[type="checkbox"]') as HTMLInputElement
    expect(kpiToggle.checked).toBe(false)
  })
})

describe('StatistiquesPanel — context="fiche" badges + verrou disponibilité (story 16-4)', () => {
  it('rend un badge de capability + le toggle visible_by_default côté fiche', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    // badge bi-contexte présent
    expect(screen.getAllByText('Espèce + Taxon').length).toBeGreaterThan(0)
    // visible_by_default désormais rendu côté fiche (légende présente)
    expect(screen.getByText('Visible par défaut')).toBeTruthy()
  })

  it('stat mono-contexte (fiche.especes = taxon) : option "Espèce" verrouillée non-cochable', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Espèces de ce taxon')
    const group = screen.getByRole('group', { name: 'Disponibilité de Espèces de ce taxon' })
    const espece = within(group).getByRole('button', { name: 'Espèce' })
    expect(espece).toBeDisabled()
    expect(espece.getAttribute('aria-disabled')).toBe('true')
    expect(espece.getAttribute('title')).toBe('Réservée aux taxons')
    // l'option "Taxon" est, elle, cochable et sélectionnée
    const taxon = within(group).getByRole('button', { name: 'Taxon' })
    expect(taxon).not.toBeDisabled()
    expect(taxon.getAttribute('aria-pressed')).toBe('true')
  })
})

describe('StatistiquesPanel — context="fiche" édition info world-aware (story 19-17)', () => {
  it('gate levé : les boutons dépliants « Personnaliser » sont rendus en contexte fiche', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    // Story backlog-admin-parite-personnaliser-axes : libellé UNIQUE « Personnaliser » (D3),
    // et un bouton par représentation fiche SAUF les blocs éditoriaux (D6 / AC1.2), qui
    // n'exposent aucun texte au public. Attente dérivée du registre, aucun compte recopié.
    expect(screen.getAllByRole('button', { name: /^Personnaliser / }).length).toBe(
      FULL_FICHE_KEYS.filter((k) => !ficheVisuIsEditorial(k)).length,
    )
    expect(screen.queryByText('Contenu info')).toBeNull()
  })

  it('AC1.2 (D6) : aucun bloc éditorial n’expose de contrôle « Personnaliser »', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    const editoriaux = FULL_FICHE_KEYS.filter(ficheVisuIsEditorial)
    expect(editoriaux.length).toBeGreaterThan(0) // garde : le filtre ne doit pas être vide
    for (const key of editoriaux) {
      expect(
        screen.queryByRole('button', { name: `Personnaliser ${ficheVisuLabel(key)}` }),
        `bloc éditorial ${key} ne doit pas être personnalisable`,
      ).toBeNull()
    }
  })

  it('une explication modifiée part par la barre : saveStatInfo avec world="fiche" (AC8), aucun lot', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    // Story backlog-admin-13b (AC4) : plus de bouton « Enregistrer les infos ».
    expect(screen.queryAllByRole('button', { name: 'Enregistrer les infos' })).toHaveLength(0)
    await deplierPremiere()
    fireEvent.change(screen.getAllByText('Méthode de calcul')[0].nextElementSibling!, { target: { value: 'Ma méthode' } })
    enregistrer()
    await vi.waitFor(() => expect(vi.mocked(saveStatInfo)).toHaveBeenCalledTimes(1))
    // 3ᵉ argument = world → 'fiche' (aucune écriture ne franchit la frontière territoire)
    expect(vi.mocked(saveStatInfo).mock.calls[0][2]).toBe('fiche')
    expect(vi.mocked(saveStatInfo).mock.calls[0][1]).toMatchObject({ methode: 'Ma méthode' })
    // Une explication n'est pas une clé de configuration : aucun lot.
    expect(saveMany).not.toHaveBeenCalled()
  })
})

describe('StatistiquesPanel : badge « En construction » (`EnConstruction.tsx`)', () => {
  it('fiche : la ligne « Le saviez-vous ? » porte le badge, décrit par son interrupteur ; aucune autre', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    const badges = document.querySelectorAll('[data-testid^="en-construction-"]')
    expect([...badges].map((b) => b.getAttribute('data-testid'))).toEqual(['en-construction-fiche.capsule'])
    expect(badges[0].textContent).toBe('En construction')
    const interrupteur = screen.getByRole('checkbox', { name: 'Activée : Le saviez-vous ?' })
    expect(interrupteur.getAttribute('aria-describedby')).toBe('en-construction-fiche.capsule')
  })

  it('territoire : aucun badge dans la liste', async () => {
    loadAdminConfig.mockResolvedValue({ config: { stats_config: [], visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="territoire" />)
    await screen.findByText('Graphiques des pages territoire')
    expect(document.querySelectorAll('[data-testid^="en-construction-"]')).toHaveLength(0)
  })
})

describe('StatistiquesPanel : graphiques retirés par les données (story backlog-admin-31, AC2)', () => {
  it('fiche : la ligne d’un graphique gaté porte la phrase de la table, les autres non', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    // La phrase vient de la table, jamais d'une chaîne recopiée dans le composant.
    expect(screen.getByTestId('condition-donnees-waffleStatuts').textContent).toBe(
      CONDITIONS_DONNEES.waffleStatuts.libelle,
    )
    expect(screen.getByTestId('condition-donnees-sunburstTaxo').textContent).toBe(
      CONDITIONS_DONNEES.sunburstTaxo.libelle,
    )
    // Une ligne sans gate de données : pas de phrase.
    expect(screen.queryByTestId('condition-donnees-phenologie')).toBeNull()
    // Une ligne disponible sur Espèce seule : pas de phrase.
    expect(screen.queryByTestId('condition-donnees-fiche.statutsDetail')).toBeNull()
    // Les 16 clés de la table ont leur phrase à l'écran.
    expect(document.querySelectorAll('[data-testid^="condition-donnees-"]')).toHaveLength(
      Object.keys(CONDITIONS_DONNEES).length,
    )
  })

  it('fiche : la phrase reste quand le graphique est désactivé (elle décrit le graphique)', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: { hidden: { waffleStatuts: true } } }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    expect(screen.getByTestId('condition-donnees-waffleStatuts')).toBeTruthy()
  })

  it('fiche : la phrase vit dans le cadre de sa statistique, pas sous lui', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    const phrase = screen.getByTestId('condition-donnees-waffleStatuts')
    const cadre = phrase.closest('.bg-white\\/5')
    expect(cadre).not.toBeNull()
    // Le même cadre porte les réglages de la ligne : la phrase n'est pas dans un fond à part.
    expect(cadre!.querySelector('[data-min-rang="waffleStatuts"]')).not.toBeNull()
  })

  it('territoire : aucune phrase (le territoire n’a pas de gate de données)', async () => {
    loadAdminConfig.mockResolvedValue({ config: { stats_config: [], visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="territoire" />)
    await screen.findByText('Graphiques des pages territoire')
    expect(document.querySelectorAll('[data-testid^="condition-donnees-"]')).toHaveLength(0)
  })
})

describe('StatistiquesPanel — context="territoire" (backend stats_config préservé)', () => {
  it('charge stats_config et liste les stats territoire (recharge la bonne liste au switch)', async () => {
    loadAdminConfig.mockResolvedValue({ config: { stats_config: [], visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="territoire" />)
    // un libellé propre à la surface territoire — pas une visu fiche
    // Story backlog-admin-14a (S3-D5) : « Statistiques » devient « Graphiques ».
    expect(await screen.findByText('Graphiques des pages territoire')).toBeTruthy()
    // légende présente côté territoire (et aussi côté fiche depuis 16-4)
    expect(screen.getByText('Visible par défaut')).toBeTruthy()
  })
})

// ─── Story backlog-patrimoniale-definition-instance (AC6) — rappel dans « Personnaliser » ────

describe('AC6 — la définition patrimoniale en vigueur, rappelée en lecture', () => {
  it('territoire : le panneau de « Espèces patrimoniales » rappelle la définition ENREGISTRÉE et renvoie à la page Espèces', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { stats_config: [], statuts_config: { patrimoniale: { categories_lr: ['CR'], protection: false } } },
      updatedAt: {},
    })
    render(<StatistiquesPanel context="territoire" />)
    await screen.findByText('Graphiques des pages territoire')
    await deplierTout()
    const rappels = await screen.findAllByTestId('rappel-definition-patrimoniale')
    // Un seul : celui de la stat « Espèces patrimoniales ».
    expect(rappels).toHaveLength(1)
    const rappel = rappels[0]
    expect(rappel.textContent).toContain(
      'Sont retenues les espèces classées CR dans la Liste rouge qui fait foi sur cet observatoire. La protection seule ne suffit pas.'
    )
    expect(within(rappel).getByRole('link').getAttribute('href')).toBe('/admin/especes#especes-patrimoniales')
    // En lecture : aucun champ, aucune case.
    expect(within(rappel).queryByRole('textbox')).toBeNull()
    expect(within(rappel).queryByRole('checkbox')).toBeNull()
  })

  it('fiche : aucun rappel (la stat n’y a pas ce cadre)', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    // Tout déplié : replié, le panneau n'est pas monté et l'absence ne prouverait rien.
    await deplierTout()
    expect(screen.getAllByText('Méthode de calcul').length).toBeGreaterThan(1)
    expect(screen.queryByTestId('rappel-definition-patrimoniale')).toBeNull()
  })
})

// ─── Story backlog-admin-14a — « KPI dans l'en-tête territoire » rejoint Graphiques ────

describe('backlog-admin-14a — `show_header_kpis` réglé sur Territoires › Graphiques', () => {
  const interrupteur = () => screen.getByRole('switch', { name: /KPI dans l’en-tête territoire/ })

  it('territoire : l’interrupteur est rendu, à la valeur RÉSOLUE de la base (`!== false`)', async () => {
    loadAdminConfig.mockResolvedValue({ config: { stats_config: [], features: { show_header_kpis: false } }, updatedAt: {} })
    render(<StatistiquesPanel context="territoire" />)
    await screen.findByText('Graphiques des pages territoire')
    // L'en-tête paraît avant que l'effet de chargement n'applique la base : attendre l'état chargé.
    await vi.waitFor(() => expect(interrupteur()).toHaveAttribute('aria-checked', 'false'))
  })

  it('AC7 : basculer puis enregistrer met au lot `features_territoire` réduite à `show_header_kpis`, avec la version de `features`', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { stats_config: [], features: { share: true, show_header_kpis: true } },
      updatedAt: {},
      versions: { features: 'v-features' },
    })
    render(<StatistiquesPanel context="territoire" />)
    await screen.findByText('Graphiques des pages territoire')
    // Vider les effets avant le clic : sinon le chargement pouvait écraser le geste (course).
    await act(async () => {})
    fireEvent.click(interrupteur())
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    const e = entree('features_territoire')!
    expect(e.data, 'aucune autre feuille de `features` ne part').toEqual({ show_header_kpis: false })
    expect(e.version).toBe('v-features')
    // L'état de l'écran (fusionné sur les défauts d'écran), le réglage basculé compris.
    expect(e.options?.valeurComplete).toMatchObject({ share: true, show_header_kpis: false })
    expect(dernierLot().map((c) => c.key)).toEqual(['features_territoire'])
  })

  it('⛔ basculer puis revenir : rien à enregistrer pour ce réglage', async () => {
    loadAdminConfig.mockResolvedValue({ config: { stats_config: [], features: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="territoire" />)
    await screen.findByText('Graphiques des pages territoire')
    await act(async () => {})
    fireEvent.click(interrupteur())
    fireEvent.click(interrupteur())
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('fiche : aucun interrupteur (le réglage n’existe que pour la page territoire)', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    expect(screen.queryByRole('switch', { name: /KPI dans l’en-tête territoire/ })).toBeNull()
  })
})

// ─── Story backlog-admin-parite-personnaliser-icone-titre (Story B) ───────────

describe('StatistiquesPanel — décoration fiche : aller-retour et condition d’arrêt', () => {
  it('AC15/AC16 — un `visu_config` décoré est rechargé, réenregistré, et revient IDENTIQUE', async () => {
    // C'est la condition d'arrêt de la story, jouée au niveau du panneau : l'admin a posé
    // une icône et un titre, il recharge la page, il les revoit — et un enregistrement sans
    // modification ne les altère pas. Un `.strict()` oublié ou un champ non reconduit par le
    // writer se manifesterait ici, et NULLE PART ailleurs.
    const decore = {
      icone: { phenologie: 'Bird' },
      titre_alt: { phenologie: 'Quand les voir' },
      label: { phenologie: 'Saisonnalité' },
    }
    loadAdminConfig.mockResolvedValue({ config: { visu_config: decore }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)

    // Rechargé : le nom overridé est celui que porte la ligne éditable.
    expect(await screen.findByDisplayValue('Saisonnalité')).toBeTruthy()

    // Story backlog-admin-13b : un enregistrement suppose une modification ; on en fait une qui
    // ne touche pas la décoration, et la décoration doit revenir intacte.
    basculerLigne('Chiffres clés')
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    expect(entree('visu_config')?.data).toEqual(
      expect.objectContaining({
        icone: { phenologie: 'Bird' },
        titre_alt: { phenologie: 'Quand les voir' },
        label: { phenologie: 'Saisonnalité' },
      }),
    )
    await screen.findByText(/Modifié le/)
  })

  it('sans décoration, l’enregistrement n’en INVENTE aucune (pas de bruit JSONB)', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    basculerLigne('Chiffres clés')
    enregistrer()
    await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    // Égalité STRICTE, pas `objectContaining` : c'est l'ABSENCE des 3 clés qu'on prouve.
    // Le premier save ne doit pas figer tous les libellés du registre en base — une copie
    // morte masquerait pour toujours les évolutions ultérieures du registre.
    expect(entree('visu_config')?.data).toEqual({ hidden: { 'fiche.kpi': true } })
    await screen.findByText(/Modifié le/)
  })
})

// ─── Story backlog-admin-13b : la page au kit, les explications par la barre ─────────────────

describe('backlog-admin-13b (AC6) : structure des deux pages Graphiques', () => {
  it.each([
    ['Territoires › Graphiques', GraphiquesTerritoiresPage, 'territoire'],
    ['Espèces › Graphiques', GraphiquesEspecesPage, 'fiche'],
  ] as const)('%s : un h1, `max-w-5xl`, aucune grille de page, la date dans la carte qui écrit', async (_nom, Page, monde) => {
    loadAdminConfig.mockResolvedValue({
      config: { stats_config: [], visu_config: {} },
      updatedAt: { stats_config: '01/10/2026 à 09:00', visu_config: '02/10/2026 à 10:00' },
    })
    // La page Territoires est un Server Component ASYNCHRONE (inventaire des Listes rouges) : on
    // rend ce qu'elle renvoie.
    const { container } = render(<>{await (Page as () => React.ReactNode | Promise<React.ReactNode>)()}</>)
    await screen.findByText(monde === 'fiche' ? 'Graphiques des fiches espèce et taxon' : 'Graphiques des pages territoire')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Graphiques')
    // Les deux pages ont la même largeur, celle d'`AdminPage`.
    expect(container.querySelectorAll('.max-w-5xl').length).toBe(1)
    // Aucune grille de page (S3-D4) ; une grille interne à une carte (axes) reste permise.
    expect(container.querySelector('[class*="xl:grid-cols-2"]')).toBeNull()
    expect(screen.getByText(monde === 'fiche' ? 'Modifié le 02/10/2026 à 10:00' : 'Modifié le 01/10/2026 à 09:00')).toBeTruthy()
  })
})

describe('backlog-admin-13b (AC2) : les explications rejoignent la barre', () => {
  const monterTerritoire = async () => {
    loadAdminConfig.mockResolvedValue({ config: { stats_config: [], features: {} }, updatedAt: {}, versions: { stats_config: 'v-stats' } })
    render(<StatistiquesPanel context="territoire" />)
    await screen.findByText('Graphiques des pages territoire')
    await act(async () => {})
    await deplierPremiere()
  }
  const saisirMethode = (texte: string, rang = 0) =>
    fireEvent.change(screen.getAllByText('Méthode de calcul')[rang].nextElementSibling!, { target: { value: texte } })

  it('un réglage et une explication : le lot d’abord, puis l’explication, chacune avec son verdict', async () => {
    const ordre: string[] = []
    saveMany.mockImplementationOnce(async (changes) => {
      ordre.push('lot')
      return { updated_at: {}, versions: Object.fromEntries(changes.map((c) => [c.key, 'v2'])) }
    })
    vi.mocked(saveStatInfo).mockImplementationOnce(async () => { ordre.push('explication') })
    await monterTerritoire()
    fireEvent.click(screen.getByRole('switch', { name: /KPI dans l’en-tête territoire/ }))
    saisirMethode('Ma méthode')
    expect(screen.getByTestId('save-bar').textContent).toContain('2 modifications')
    enregistrer()
    await vi.waitFor(() => expect(vi.mocked(saveStatInfo)).toHaveBeenCalledTimes(1))
    expect(ordre).toEqual(['lot', 'explication'])
    expect(dernierLot().map((c) => c.key)).toEqual(['features_territoire'])
    expect(vi.mocked(saveStatInfo).mock.calls[0][2]).toBe('territoire')
    await vi.waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
  })

  it('l’écriture d’une explication échoue : elle est NOMMÉE, elle reste au brouillon, le reste est passé', async () => {
    vi.mocked(saveStatInfo).mockRejectedValueOnce(new Error('Erreur 500'))
    await monterTerritoire()
    fireEvent.click(screen.getByRole('switch', { name: /KPI dans l’en-tête territoire/ }))
    saisirMethode('Ma méthode')
    enregistrer()
    await vi.waitFor(() => expect(notify).toHaveBeenCalled())
    const [message, enErreur] = notify.mock.calls.at(-1)!
    expect(enErreur).toBe(true)
    expect(String(message)).toMatch(/^Le reste est enregistré, sauf l’explication de « .+ »/)
    expect(screen.getByTestId('save-bar').textContent).toContain('1 modification')
  })

  it('bac à sable : l’explication refusée n’est pas une panne (aucun message d’erreur)', async () => {
    vi.mocked(saveStatInfo).mockRejectedValueOnce(new RefusSandboxError())
    await monterTerritoire()
    saisirMethode('Ma méthode')
    enregistrer()
    await vi.waitFor(() => expect(notify).toHaveBeenCalledWith(MESSAGE_REFUS_SANDBOX, false))
    expect(notify.mock.calls.some(([, enErreur]) => enErreur === true)).toBe(false)
  })

  it('backlog-admin-accordeons-montage-paresseux (AC3) : une explication saisie puis repliée part quand même à l’enregistrement', async () => {
    await monterTerritoire()
    saisirMethode('Ma méthode')
    // Replier la ligne dépliée : le panneau reste monté, inerte ; le brouillon garde la saisie.
    fireEvent.click((await screen.findAllByLabelText(/^Réduire /, { selector: 'button' }))[0])
    expect(screen.getByTestId('save-bar').textContent).toContain('1 modification')
    enregistrer()
    await vi.waitFor(() => expect(vi.mocked(saveStatInfo)).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveStatInfo).mock.calls[0][1]).toMatchObject({ methode: 'Ma méthode' })
  })

  it('vider une explication jamais remplie ne compte rien', async () => {
    await monterTerritoire()
    saisirMethode('a')
    saisirMethode('')
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('la clé de brouillon d’une explication n’est jamais une clé de configuration', () => {
    expect(cleExplication('phenologie')).toBe('explication:phenologie')
  })
})

// ─── Story backlog-liste-patrimoniale-colonnes-lr (AC9) : colonnes de Listes rouges ────

describe('AC9 : « Colonnes de Listes rouges » dans le Personnaliser de la stat patrimoniale', () => {
  const LISTES = [
    { cle: 'LRR|INSEER32', libelle: 'Liste rouge Hauts-de-France', nbEspeces: 180 },
    { cle: 'LRN|TERFXFR', libelle: 'Liste rouge France métropolitaine', nbEspeces: 212 },
  ]
  const itemPatrimoniale = (extra: Record<string, unknown> = {}) => ({
    key: 'listePatrimoniale', label: 'Espèces patrimoniales', enabled: true, visible_by_default: true, order: 0, ...extra,
  })

  it('la rubrique n’apparaît que dans le panneau de « Espèces patrimoniales », listes nommées et chiffrées', async () => {
    loadAdminConfig.mockResolvedValue({ config: { stats_config: [itemPatrimoniale()] }, updatedAt: {} })
    render(<StatistiquesPanel context="territoire" listesColonnesLr={LISTES} />)
    await screen.findByText('Graphiques des pages territoire')
    await deplierTout()
    const rubriques = screen.getAllByTestId('reglage-colonnes-lr')
    expect(rubriques).toHaveLength(1)
    expect(rubriques[0].textContent).toContain('Liste rouge France métropolitaine : 212 espèces de l’observatoire')
    expect(rubriques[0].textContent).not.toMatch(/INSEE|TERFXFR|LRN/)
    expect(within(rubriques[0]).getByRole('link').getAttribute('href')).toBe('/admin/especes')
  })

  it('cocher une liste puis enregistrer : `colonnes_lr` part au lot dans l’item de la stat', async () => {
    loadAdminConfig.mockResolvedValue({ config: { stats_config: [itemPatrimoniale()] }, updatedAt: {} })
    render(<StatistiquesPanel context="territoire" listesColonnesLr={LISTES} />)
    await deplier('Espèces patrimoniales')
    const rubrique = await screen.findByTestId('reglage-colonnes-lr')
    fireEvent.click(within(rubrique).getByLabelText(/Liste rouge France métropolitaine/))
    fireEvent.click(within(rubrique).getByLabelText(/Liste rouge Hauts-de-France/))
    await act(async () => enregistrer())
    const items = entree('stats_config')?.data as { key: string; colonnes_lr?: string[] }[]
    expect(items.find((i) => i.key === 'listePatrimoniale')?.colonnes_lr).toEqual(['LRN|TERFXFR', 'LRR|INSEER32'])
  })

  it('un réglage enregistré survit à l’enregistrement d’un AUTRE changement de la page', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { stats_config: [itemPatrimoniale({ colonnes_lr: ['LRN|TERFXFR'] }), { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: true, order: 1 }] },
      updatedAt: {},
    })
    render(<StatistiquesPanel context="territoire" listesColonnesLr={LISTES} />)
    await screen.findByText('Graphiques des pages territoire')
    basculerLigne('Phénologie')
    await act(async () => enregistrer())
    const items = entree('stats_config')?.data as { key: string; colonnes_lr?: string[] }[]
    expect(items.find((i) => i.key === 'listePatrimoniale')?.colonnes_lr).toEqual(['LRN|TERFXFR'])
  })

  it('fiche : aucune rubrique', async () => {
    loadAdminConfig.mockResolvedValue({ config: { visu_config: {} }, updatedAt: {} })
    render(<StatistiquesPanel context="fiche" listesColonnesLr={LISTES} />)
    // Tout déplié : replié, le panneau n'est pas monté et l'absence ne prouverait rien.
    await deplierTout()
    expect(screen.getAllByText('Méthode de calcul').length).toBeGreaterThan(1)
    expect(screen.queryByTestId('reglage-colonnes-lr')).toBeNull()
  })
})
