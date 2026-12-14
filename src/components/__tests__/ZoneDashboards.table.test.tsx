// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-2` : la Vue tableau du TERRITOIRE à l'ordinateur (1280 px).
 *
 *  - AC1 (D2-1) : une seule table ouverte sur tout le tableau de bord, comme sur une fiche ; Infos
 *    et Tableau s'excluent. Sous 1024, le calque garde déjà une surface par stat
 *    (`ZoneDashboards.calque.test.tsx`, inchangé).
 *  - AC2 (D2-2) : la table se calcule à l'ouverture ou au clic CSV, jamais table fermée.
 *  - AC4 (D2-3, C7) : la ligne de contexte reprend le texte de la ligne « Filtres » du CSV.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))
vi.mock('@/utils/chartDataExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/chartDataExport')>()
  return { ...actual, exportChartToCSV: vi.fn() }
})

import { useAppStore } from '@/store/useAppStore'
import { STATS_REGISTRY, type StatDefinition } from '@/lib/statsRegistry'
import { buildFiltersDescription } from '@/utils/filterHelpers'
import { exportChartToCSV } from '@/utils/chartDataExport'
import ZoneDashboards from '../ZoneDashboards'
import { DISPOSITIF_PROPOSE } from '@/test/dispositifFixture'

const CODE = '80021'

function largeur(px: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query)
    const min = /min-width:\s*(\d+)px/.exec(query)
    const matches = max ? px <= Number(max[1]) : min ? px >= Number(min[1]) : false
    return { matches, media: query, addEventListener: () => {}, removeEventListener: () => {} }
  })
}

function monter() {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    statsOrder: ['groupes', 'listesRouges'],
    // `chart_table` est OFF par défaut côté territoire (`adminConfig.ts`) : le test le monte ON.
    adminFeaturesConfig: { chart_table: true, chart_data_export: true } as never,
    visibleStats: { ...useAppStore.getState().visibleStats, kpiCards: false, cartePointages: false },
  })
  return render(<ZoneDashboards sectionDe={DISPOSITIF_PROPOSE.sectionDe} codeZone={CODE} type="com" />)
}

const carte = (container: HTMLElement, section: string) =>
  container.querySelector(`[data-section="${section}"]`) as HTMLElement

async function ouvrirTable(c: HTMLElement) {
  const chevron = await waitFor(() => {
    const b = c.querySelector('button[aria-label="Options d\'export"]') as HTMLElement
    expect(b).not.toBeNull()
    return b
  })
  fireEvent.click(chevron)
  const items = [...c.querySelectorAll('button')].filter((b) => b.textContent?.includes('Vue tableau'))
  expect(items).toHaveLength(1)
  fireEvent.click(items[0])
}

async function exporterCsv(c: HTMLElement) {
  fireEvent.click(c.querySelector('button[aria-label="Options d\'export"]')!)
  const item = [...c.querySelectorAll('button')].find((b) => b.textContent?.includes('Exporter les données'))!
  fireEvent.click(item)
}

const tableOuverte = (c: HTMLElement) => c.querySelector('table') !== null
const infosOuvertes = (c: HTMLElement) => c.querySelector('button[aria-label="Fermer"]') !== null

let filtresInitiaux: ReturnType<typeof useAppStore.getState>['filters']
beforeEach(() => {
  filtresInitiaux = useAppStore.getState().filters
  useAppStore.setState({ communeData: null, speciesData: null })
  largeur(1280)
})
afterEach(() => {
  vi.unstubAllGlobals()
  useAppStore.setState({ filters: filtresInitiaux })
})

describe('AC1 : une table à la fois sur le tableau de bord territoire', () => {
  it('ouvrir la table de B referme celle de A', async () => {
    const { container } = monter()
    const a = carte(container, 'taxonomie')
    const b = carte(container, 'conservation')
    await ouvrirTable(a)
    expect(tableOuverte(a)).toBe(true)
    await ouvrirTable(b)
    expect(tableOuverte(b)).toBe(true)
    expect(tableOuverte(a)).toBe(false)
  })

  it('Infos de A ferme le tableau de A, et inversement', async () => {
    const { container } = monter()
    const a = carte(container, 'taxonomie')
    await ouvrirTable(a)
    fireEvent.click(a.querySelector('button[title="Informations sur ce graphique"]')!)
    expect(infosOuvertes(a)).toBe(true)
    expect(tableOuverte(a)).toBe(false)

    await ouvrirTable(a)
    expect(tableOuverte(a)).toBe(true)
    expect(infosOuvertes(a)).toBe(false)
  })

  it('Infos de B ferme le tableau de A (une surface ouverte sur tout le tableau de bord)', async () => {
    const { container } = monter()
    const a = carte(container, 'taxonomie')
    const b = carte(container, 'conservation')
    await ouvrirTable(a)
    await waitFor(() => expect(b.querySelector('button[title="Informations sur ce graphique"]')).not.toBeNull())
    fireEvent.click(b.querySelector('button[title="Informations sur ce graphique"]')!)
    expect(infosOuvertes(b)).toBe(true)
    expect(tableOuverte(a)).toBe(false)
  })
})

describe('AC2 : calcul paresseux côté territoire', () => {
  let groupes: StatDefinition
  let original: StatDefinition['dataExtractor']
  let espion: ReturnType<typeof vi.fn>

  beforeEach(() => {
    groupes = STATS_REGISTRY.find((s) => s.key === 'groupes')!
    original = groupes.dataExtractor
    espion = vi.fn(original!)
    groupes.dataExtractor = espion as StatDefinition['dataExtractor']
    vi.mocked(exportChartToCSV).mockClear()
  })
  afterEach(() => { groupes.dataExtractor = original })

  it('0 appel table fermée, même au changement de filtre', async () => {
    const { container } = monter()
    await waitFor(() => expect(carte(container, 'taxonomie').querySelector('button[aria-label="Options d\'export"]')).not.toBeNull())
    expect(espion).not.toHaveBeenCalled()
    act(() => { useAppStore.getState().setFilter('selectedGroupe', 'Oiseaux') })
    expect(espion).not.toHaveBeenCalled()
  })

  it('1 appel à l’ouverture, 1 de plus au changement de filtre table ouverte', async () => {
    const { container } = monter()
    await ouvrirTable(carte(container, 'taxonomie'))
    expect(espion).toHaveBeenCalledTimes(1)
    act(() => { useAppStore.getState().setFilter('selectedGroupe', 'Oiseaux') })
    expect(espion).toHaveBeenCalledTimes(2)
    expect(espion.mock.calls[1][2]).toMatchObject({ selectedGroupe: 'Oiseaux' })
  })

  it('le clic CSV calcule une fois, table fermée', async () => {
    // La zone de test n'a aucune observation, et un CSV vide n'est plus exporté
    // (`backlog-vue-tableau`, garde `rows.length === 0`) : l'extracteur rend ici une ligne.
    espion.mockImplementation(() => ({ headers: ['Groupe'], rows: [['Oiseaux']] }))
    const { container } = monter()
    const a = carte(container, 'taxonomie')
    await waitFor(() => expect(a.querySelector('button[aria-label="Options d\'export"]')).not.toBeNull())
    await exporterCsv(a)
    expect(espion).toHaveBeenCalledTimes(1)
    expect(exportChartToCSV).toHaveBeenCalledTimes(1)
  })
})

describe('AC4 : ligne de contexte de la table territoire', () => {
  it('avec un filtre posé, le texte de buildFiltersDescription s’affiche au-dessus de la table', async () => {
    useAppStore.getState().setFilter('selectedGroupe', 'Oiseaux')
    const attendu = buildFiltersDescription(useAppStore.getState().filters)!
    expect(attendu).toBeTruthy()
    const { container } = monter()
    const a = carte(container, 'taxonomie')
    await ouvrirTable(a)
    const ligne = a.querySelector('[data-contexte-table]')
    expect(ligne?.textContent).toBe(attendu)
  })

  it('sans filtre, aucune ligne', async () => {
    const { container } = monter()
    const a = carte(container, 'taxonomie')
    await ouvrirTable(a)
    expect(a.querySelector('[data-contexte-table]')).toBeNull()
  })
})

describe('Story backlog-vue-tableau-6 (D6-5, AC5) : l’état de vue du graphique arrive à l’extracteur', () => {
  let arbre: StatDefinition
  let original: StatDefinition['dataExtractor']
  let espion: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    arbre = STATS_REGISTRY.find((s) => s.key === 'treeTaxo')!
    original = arbre.dataExtractor
    espion = vi.fn(original!)
    arbre.dataExtractor = espion as StatDefinition['dataExtractor']
    vi.mocked(exportChartToCSV).mockClear()
  })
  afterEach(() => { arbre.dataExtractor = original })

  it('le chemin de drill de l’Arbre du vivant est le 4ᵉ argument, table et CSV', async () => {
    // Une seule espèce : la chaîne est linéaire, l'auto-drill descend jusqu'à la famille.
    const merle = {
      cdRef: '4117', nomValide: 'Turdus merula', nomComplet: 'Turdus merula', nomVern: 'Merle noir',
      groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
      ordre: 'Passeriformes', famille: 'Turdidae', lrParListe: {}, statuts: [], patrimoniale: false, observations: [],
    }
    useAppStore.setState({
      communeData: new Map([[CODE, { insee: CODE, nom: 'Zone de test', observations: [{ 'Insee (Synthese!Insee)': CODE, 'Cd Ref': '4117', 'Nb Obs': 3, 'An Obs': 2022 }], phenologie: [], totalObs: 3, totalEsp: 1 } as unknown as CommuneData]]),
      speciesData: new Map([['4117', merle]]) as never,
      statsOrder: ['treeTaxo'],
      adminFeaturesConfig: { chart_table: true, chart_data_export: true } as never,
      visibleStats: { ...useAppStore.getState().visibleStats, kpiCards: false, cartePointages: false, treeTaxo: true },
    })
    const { container } = render(<ZoneDashboards sectionDe={DISPOSITIF_PROPOSE.sectionDe} codeZone={CODE} type="com" />)
    const c = await waitFor(() => {
      const el = container.querySelector('[data-chart-key="treeTaxo"]')?.closest('[data-section]') as HTMLElement | null
      expect(el).not.toBeNull()
      return el!
    })
    const chemin = ['Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Turdidae']
    await ouvrirTable(c)
    await waitFor(() => expect(espion.mock.calls.at(-1)?.[3]).toEqual({ chemin }))
    expect(c.querySelector('table')?.textContent).toContain('Turdidae')

    await exporterCsv(c)
    expect(espion.mock.calls.at(-1)?.[3]).toEqual({ chemin })
  })
})
