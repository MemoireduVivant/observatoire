// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-14a-ecriture-layout-admin-plomberie` : le câblage du lot de l'écran
 * Graphiques avec la clé logique `layout_config_monde` (AC2, AC3, AC6 à AC11, AC13).
 *
 * ⚠️ Coût : ce fichier ne prouve que le câblage du lot. Le modèle du brouillon et les versions sont
 * prouvés par `layoutEcran.test.ts`, `adminDraft.test.ts` et les tests de `useAdminDraft` (en-tête
 * de `StatistiquesPanel.test.tsx` : son délai ne se relève plus).
 *
 * Le mock de dnd-kit capture `onDragEnd` : un déplacement se joue comme le geste réel de la liste
 * (`arrayMove` réel), sans moteur de glisser.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'
import { aplatirMonde, catalogueDuMonde, resolveLayoutConfig } from '@/lib/layoutConfig'
import { STATS_REGISTRY } from '@/lib/statsRegistry'

vi.setConfig({ testTimeout: 15_000 })

let finDuGlisser: ((e: { active: { id: string }; over: { id: string } | null }) => void) | undefined
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children, onDragEnd }: { children: React.ReactNode; onDragEnd: typeof finDuGlisser }) => {
    finDuGlisser = onDragEnd
    return <div>{children}</div>
  },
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
  arrayMove: <T,>(liste: T[], de: number, vers: number): T[] => {
    const copie = [...liste]
    copie.splice(vers, 0, copie.splice(de, 1)[0])
    return copie
  },
}))
vi.mock('@dnd-kit/utilities', () => ({ CSS: { Transform: { toString: () => '' } } }))

/** Le serveur de la story 5 : une clé à portées rend le jeton de son monde, sous `<clé>.<monde>`. */
let jeton = 0
type SaveManyFn = (changes: ChangementAdmin[]) => Promise<ResultatLot | null>
const saveMany = vi.fn<SaveManyFn>(async (changes) => {
  const versions: Record<string, string> = {}
  for (const c of changes) {
    const mondes = (c.key as string) === 'layout_config_monde' ? Object.keys((c.data as { mondes: object }).mondes) : null
    if (mondes) for (const m of mondes) versions[`layout_config_monde.${m}`] = String(++jeton).padStart(32, '0')
    else versions[c.key] = `v2-${c.key}`
  }
  return { updated_at: {}, versions }
})
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    dernierRefusSandbox: () => false,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    dernierEchec: () => null,
    ouvrirPreview: vi.fn(),
  }),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/graphiques-layout',
  useRouter: () => ({ push: vi.fn() }),
}))
const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  loadStatInfo: vi.fn(async () => ({})),
  saveStatInfo: vi.fn(async () => {}),
}))

import { StatistiquesPanel } from '../StatistiquesPanel'

const T = catalogueDuMonde('territoire')
const E = catalogueDuMonde('espece')
const stat = (cle: string) => ({ type: 'stat', cle })
const titre = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!.title

/** `stats_config` historique : `order` inverse les deux premières stats, l'ordre du tableau non. */
const HISTORIQUE_T = [
  { key: T[0], label: titre(T[0]), enabled: true, visible_by_default: true, order: 1 },
  { key: T[1], label: titre(T[1]), enabled: true, visible_by_default: true, order: 0 },
]
const DERIVE_T = aplatirMonde(resolveLayoutConfig('territoire', undefined, { stats_config: HISTORIQUE_T, visu_config: {} }))

const lots = (): ChangementAdmin[][] => saveMany.mock.calls.map((c) => c[0])
const dernierLot = (): ChangementAdmin[] => lots().at(-1) ?? []
const entreeLayout = () => dernierLot().find((c) => (c.key as string) === 'layout_config_monde')
/** Le compteur visible de la barre (la région d'annonce répète le même texte). */
const compteur = () => within(screen.getByTestId('save-bar')).getAllByText(/modifications? non enregistrées?/)[0].textContent
const enregistrer = async (n: number) => {
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
  await vi.waitFor(() => expect(saveMany).toHaveBeenCalledTimes(n))
  await vi.waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
}
const basculer = (libelle: string) =>
  fireEvent.click(screen.getByDisplayValue(libelle).closest('div')!.parentElement!.querySelector('input[type="checkbox"]')!)
const glisser = (de: string, vers: string) => act(() => finDuGlisser!({ active: { id: de }, over: { id: vers } }))
/** Les clés des lignes, dans l'ordre de la liste affichée. */
const ordreAffiche = (cles: readonly string[]) =>
  cles
    .map((cle) => ({ cle, y: screen.queryByDisplayValue(titre(cle)) }))
    .filter((x) => x.y)
    .sort((a, b) => (a.y!.compareDocumentPosition(b.y!) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .map((x) => x.cle)

const monterTerritoire = async (config: Record<string, unknown> = {}, previewDisponible = false) => {
  loadAdminConfig.mockResolvedValue({
    config: { stats_config: HISTORIQUE_T, features: {}, ...config },
    updatedAt: {},
    versions: { stats_config: 'v-stats' },
  })
  render(<StatistiquesPanel context="territoire" previewDisponible={previewDisponible} />)
  await screen.findByDisplayValue(titre(T[0]))
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
  finDuGlisser = undefined
  jeton = 0
})

describe('AC6 : le premier enregistrement transfère l’ordre, une fois', () => {
  it('un interrupteur sur un monde dérivé : la dérivation part dans le même lot, la barre compte un, puis plus de transfert', async () => {
    await monterTerritoire()
    // La liste affiche l'ordre dérivé (celui de la page publique), pas l'ordre du tableau.
    expect(ordreAffiche(T.slice(0, 2))).toEqual([T[1], T[0]])
    basculer(titre(T[2]))
    expect(compteur()).toBe('1 modification non enregistrée')
    await enregistrer(1)
    expect(dernierLot().map((c) => c.key)).toEqual(['stats_config', 'layout_config_monde'])
    expect(entreeLayout()).toMatchObject({
      data: { mondes: { territoire: { blocs: DERIVE_T.map(stat) } } },
      version: null,
      cleVersion: 'layout_config_monde.territoire',
    })
    expect(entreeLayout()!.options?.valeurComplete).toEqual({ version: 1, mondes: { territoire: { blocs: DERIVE_T.map(stat) } } })

    // Second interrupteur : la référence et le jeton ont avancé, aucun second transfert.
    basculer(titre(T[3]))
    await enregistrer(2)
    expect(dernierLot().map((c) => c.key)).toEqual(['stats_config'])
    expect(ordreAffiche(T.slice(0, 2))).toEqual([T[1], T[0]])
  })

  it('un déplacement PENDANT l’écriture du transfert : la référence et le jeton avancent quand même, le lot suivant porte le jeton', async () => {
    await monterTerritoire()
    basculer(titre(T[2]))
    // Le premier lot reste en vol le temps du déplacement.
    let lacher!: () => void
    const enVol = new Promise<void>((r) => { lacher = r })
    const servir = saveMany.getMockImplementation()!
    saveMany.mockImplementationOnce(async (changes) => {
      await enVol
      return servir(changes)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    })
    expect(saveMany).toHaveBeenCalledTimes(1)
    const jetonTransfert = String(1).padStart(32, '0')
    glisser(T[1], T[2])
    // Le lot rendu, `saveMany` puis le brouillon se résolvent : tout dans le même `act`.
    await act(async () => {
      lacher()
      await new Promise((r) => setTimeout(r, 0))
    })
    // Le déplacement reste au brouillon, compté seul.
    await vi.waitFor(() => expect(compteur()).toBe('1 modification non enregistrée'))
    await enregistrer(2)
    // Sans rebase, le monde existant partait avec `version: null` : 409 `conflit_version`.
    expect(entreeLayout()!.version).toBe(jetonTransfert)
    const deplace = [...DERIVE_T]
    deplace.splice(DERIVE_T.indexOf(T[2]), 0, deplace.splice(DERIVE_T.indexOf(T[1]), 1)[0])
    expect(entreeLayout()!.data).toEqual({ mondes: { territoire: { blocs: deplace.map(stat) } } })
  })
})

describe('AC7 et AC8 : `order` n’est plus jamais écrit ; un lot, une entrée de layout', () => {
  it('un déplacement puis un interrupteur : aucune entrée ne porte `order`, le geste part seul, avec son jeton', async () => {
    await monterTerritoire({ layout_config: { version: 1, mondes: { territoire: { blocs: T.map(stat) } } } })
    glisser(T[0], T[2])
    basculer(titre(T[3]))
    expect(compteur()).toBe('2 modifications non enregistrées')
    await enregistrer(1)
    const lot = dernierLot()
    expect(lot.filter((c) => (c.key as string) === 'layout_config_monde')).toHaveLength(1)
    for (const item of lot.find((c) => c.key === 'stats_config')!.data as object[]) expect(item).not.toHaveProperty('order')
    // Champ par champ : ni `order`, ni les champs d'affichage de la liste.
    expect(Object.keys((lot.find((c) => c.key === 'stats_config')!.data as object[])[0]).sort()).toEqual(['enabled', 'key', 'label', 'visible_by_default'])
    const deplace = [T[1], T[2], T[0], ...T.slice(3)]
    expect(entreeLayout()!.data).toEqual({ mondes: { territoire: { blocs: deplace.map(stat) } } })
    // Le jeton chargé est `null` (le monde ne portait pas de version servie) : il part tel quel.
    expect(entreeLayout()!.version).toBeNull()
  })

  it('fiche : `visu_config` sans `order`, et le fragment ne porte que le monde `espece` (AC9)', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { visu_config: { order: { fiche: [...E].reverse(), territoire: ['carte'] } }, layout_config: { version: 1, mondes: { territoire: { blocs: [] } } } },
      updatedAt: {},
      versions: {},
    })
    render(<StatistiquesPanel context="fiche" />)
    await screen.findByDisplayValue('Détail des statuts')
    basculer('Chiffres clés')
    await enregistrer(1)
    expect(dernierLot().find((c) => c.key === 'visu_config')!.data).not.toHaveProperty('order')
    expect(Object.keys((entreeLayout()!.data as { mondes: object }).mondes)).toEqual(['espece'])
    // La dérivation transférée est celle que la page publique affichait (`order.fiche` historique).
    const derive = aplatirMonde(resolveLayoutConfig('espece', undefined, { stats_config: undefined, visu_config: { order: { fiche: [...E].reverse() } } }))
    expect(entreeLayout()!.data).toEqual({ mondes: { espece: { blocs: derive.map(stat) } } })
  })
})

describe('AC1, AC2, AC3 : la liste plate', () => {
  it('un aller-retour ne laisse aucune barre', async () => {
    await monterTerritoire()
    glisser(T[1], T[2])
    expect(compteur()).toBe('1 modification non enregistrée')
    glisser(T[1], T[0])
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('une stat du catalogue absente du layout est en fin de liste, sans modification au chargement', async () => {
    await monterTerritoire({ layout_config: { version: 1, mondes: { territoire: { blocs: T.slice(1).map(stat) } } } })
    expect(ordreAffiche([T[0], T[1], T.at(-1)!])).toEqual([T[1], T.at(-1)!, T[0]])
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('story 14b : un monde à sections se modifie par l’éditeur, et aucune section n’est aplatie', async () => {
    const faune = { type: 'section', id: 'sec-aaaaaa', titre: 'Faune', blocs: T.slice(1, 3).map(stat) }
    await monterTerritoire({ layout_config: { version: 1, mondes: { territoire: { blocs: [stat(T[0]), faune] } } } })
    // Glissé sur un graphique de la section : il y entre, juste avant lui.
    glisser(T[0], T[2])
    await enregistrer(1)
    expect(entreeLayout()!.data).toEqual({
      mondes: { territoire: { blocs: [{ ...faune, blocs: [T[1], T[0], T[2]].map(stat) }, ...T.slice(3).map(stat)] } },
    })
  })
})

describe('AC10, AC11 : le monde illisible', () => {
  const illisible = { blocs: [stat(T[0]), { type: 'carrousel' }], presentation: { titres: 'page', disposition: 'mosaique' } }

  it('lecture seule nommée ; les attributs restent modifiables et n’écrivent pas le monde', async () => {
    await monterTerritoire({ layout_config: { version: 1, mondes: { territoire: illisible } } })
    expect(screen.getByTestId('monde-illisible').textContent).toContain(
      'Ces sections contiennent des réglages que cette version de l’observatoire ne connaît pas : un bloc de type « carrousel » hors section et la disposition « mosaique ».',
    )
    // Les chemins bruts ne vivent que dans « Détail technique ».
    const detail = screen.getByText('Détail technique').closest('details')!
    expect([...detail.querySelectorAll('code')].map((c) => c.textContent)).toEqual([
      'mondes.territoire.blocs[1]',
      'mondes.territoire.presentation.disposition',
    ])
    expect(screen.queryByLabelText(`Réordonner ${titre(T[0])}`)).toBeNull()
    basculer(titre(T[2]))
    await enregistrer(1)
    expect(dernierLot().map((c) => c.key)).toEqual(['stats_config'])
  })

  it('« Retirer les réglages inconnus » : confirmation, Échap garde ; confirmé, `ecraser_illisible` et les deux feuilles', async () => {
    await monterTerritoire({ layout_config: { version: 1, mondes: { territoire: illisible } } })
    fireEvent.click(screen.getByRole('button', { name: 'Retirer les réglages inconnus' }))
    const dialogue = screen.getByRole('alertdialog')
    expect(dialogue.textContent).toContain('Retirer les réglages inconnus des sections des pages territoire ?')
    expect(dialogue.textContent).toContain('Seront retirés : un bloc de type « carrousel » hors section et la disposition « mosaique ».')
    expect(document.activeElement?.textContent).toBe('Garder')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.queryByTestId('save-bar')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Retirer les réglages inconnus' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retirer les réglages inconnus' }))
    await enregistrer(1)
    expect(entreeLayout()).toMatchObject({
      ecraser_illisible: true,
      data: { mondes: { territoire: { blocs: [stat(T[0])], presentation: { titres: 'page' } } } },
    })
    // Le monde relu n'est plus illisible : le bandeau part.
    expect(screen.queryByTestId('monde-illisible')).toBeNull()
  })

  it('une ligne de version inconnue : bandeau sans bouton, aucune écriture du monde', async () => {
    await monterTerritoire({ layout_config: { version: 2, mondes: { territoire: { blocs: [stat(T[0])] } } } })
    expect(screen.getByTestId('monde-illisible').textContent).toContain('Cet écran ne peut pas les retirer')
    expect(screen.queryByRole('button', { name: 'Retirer les réglages inconnus' })).toBeNull()
    basculer(titre(T[2]))
    await enregistrer(1)
    expect(dernierLot().map((c) => c.key)).toEqual(['stats_config'])
  })
})

describe('AC13 : l’aperçu', () => {
  const previsualiser = () => screen.getByRole('button', { name: 'Prévisualiser' }) as HTMLButtonElement

  it('disponible pour un transfert ordinaire', async () => {
    await monterTerritoire({}, true)
    basculer(titre(T[2]))
    expect(previsualiser().disabled).toBe(false)
  })

  it('indisponible, avec sa raison, tant que le retrait est au brouillon', async () => {
    await monterTerritoire({ layout_config: { version: 1, mondes: { territoire: { blocs: [{ type: 'carrousel' }] } } } }, true)
    fireEvent.click(screen.getByRole('button', { name: 'Retirer les réglages inconnus' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retirer les réglages inconnus' }))
    expect(previsualiser().disabled).toBe(true)
    expect(screen.getByText('L’aperçu n’est pas disponible tant que le retrait des réglages inconnus n’est pas enregistré.')).toBeTruthy()
  })

  it('indisponible quand l’autre monde est illisible et que le lot porte ce monde', async () => {
    await monterTerritoire({ layout_config: { version: 1, mondes: { espece: { carrousel: true } } } }, true)
    basculer(titre(T[2]))
    expect(previsualiser().disabled).toBe(true)
    expect(
      screen.getByText('L’aperçu n’est pas disponible : les sections des fiches espèce et taxon contiennent des réglages que cette version de l’observatoire ne connaît pas.'),
    ).toBeTruthy()
  })
})

describe('story 14b : le câblage de l’éditeur à sections', () => {
  const ajouter = () => fireEvent.click(document.querySelector<HTMLButtonElement>('[data-commande="ajouter"]')!)
  const champTitre = () => document.querySelector<HTMLInputElement>('[data-titre-section]')!

  it('AC17 : titre de la carte et phrase-contrat, dans les deux mondes', async () => {
    await monterTerritoire()
    expect(screen.getByRole('heading', { level: 2, name: 'Graphiques des pages territoire' })).toBeTruthy()
    expect(
      screen.getByText('Ce que vos visiteurs voient : les graphiques des pages territoire, les sections qui les rangent, ceux qui s’ouvrent d’office, et leurs explications.'),
    ).toBeTruthy()
  })

  it('AC16 : un geste de la 14b part en UNE entrée `layout_config_monde`, ce monde seul ; « Par défaut » n’écrit jamais `accent`', async () => {
    await monterTerritoire({ layout_config: { version: 1, mondes: { territoire: { blocs: T.map(stat) } } } })
    ajouter()
    // Le focus est dans le champ Titre de la section créée.
    expect(document.activeElement).toBe(champTitre())
    fireEvent.change(champTitre(), { target: { value: 'Oiseaux' } })
    fireEvent.click(screen.getByLabelText('Couleur primaire'))
    fireEvent.click(screen.getByLabelText('Par défaut'))
    await enregistrer(1)
    const lot = dernierLot()
    expect(lot.filter((c) => (c.key as string) === 'layout_config_monde')).toHaveLength(1)
    const data = entreeLayout()!.data as { mondes: Record<string, { blocs: { type: string; style?: unknown; titre?: string }[] }> }
    expect(Object.keys(data.mondes)).toEqual(['territoire'])
    const section = data.mondes.territoire.blocs.find((b) => b.type === 'section')!
    expect(section).toMatchObject({ type: 'section', titre: 'Oiseaux', blocs: [] })
    expect(section).not.toHaveProperty('style')
    expect(JSON.stringify(lot)).not.toContain('"accent"')
  })

  it('AC7 : un titre vide bloque la barre, avec sa raison ; le double aussi', async () => {
    await monterTerritoire({ layout_config: { version: 1, mondes: { territoire: { blocs: T.map(stat) } } } })
    ajouter()
    fireEvent.change(champTitre(), { target: { value: '  ' } })
    const barre = within(screen.getByTestId('save-bar'))
    expect(barre.getByText('Donnez un titre à chaque section.')).toBeTruthy()
    expect((barre.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(true)
    expect(champTitre().getAttribute('aria-invalid')).toBe('true')
    // La section reste à l'écran pendant que son titre est vide (jamais aplatie par la résolution).
    expect(document.querySelectorAll('[data-editeur-section]')).toHaveLength(1)
    fireEvent.change(champTitre(), { target: { value: 'Faune' } })
    ajouter()
    const champs = document.querySelectorAll<HTMLInputElement>('[data-titre-section]')
    fireEvent.change(champs[1], { target: { value: ' faune ' } })
    expect(barre.getByText('Donnez un titre différent à chaque section.')).toBeTruthy()
  })

  it('AC13 : l’éditeur n’ajoute aucune région `aria-live` ; son annonce passe par celle de la barre', async () => {
    await monterTerritoire({ layout_config: { version: 1, mondes: { territoire: { blocs: T.map(stat) } } } })
    // La région de la barre et celle de son toast (antérieures à la story), rien de plus. Celle des
    // liens d'aperçu de la carte « Affichage des sections » n'est pas de l'éditeur : depuis la story
    // `backlog-bandeau-6`, la carte la rend aussi sans section (la disposition s'y règle).
    const regions = () => [...document.querySelectorAll('[aria-live]')].filter((r) => r.getAttribute('data-testid') !== 'affichage-sections-annonce')
    expect(regions()).toHaveLength(2)
    fireEvent.click(screen.getByLabelText(`Descendre « ${titre(T[0])} » dans l’ordre`))
    expect(regions()).toHaveLength(2)
    expect(screen.getByRole('status').textContent).toContain(`« ${titre(T[0])} » : position 2 sur ${T.length} hors section.`)
    expect(document.activeElement?.getAttribute('aria-label')).toBe(`Descendre « ${titre(T[0])} » dans l’ordre`)
  })
})
