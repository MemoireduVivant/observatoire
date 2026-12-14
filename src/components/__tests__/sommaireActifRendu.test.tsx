// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-11a` (AC3, AC4 scène B, AC9) : sans section, aucun sommaire et l'encart
 * « Statistiques » d'origine, à plat, sur les trois gabarits ; avec des sections, le dispositif sur
 * tous les gabarits. Reprend, sur `sommaireActif`, les propriétés de `sectionsConfigRendu.test.tsx`
 * (AC12, AC13) et de `sectionsConfigAC11.test.tsx` (AC11), supprimés avec `sections_config`.
 *
 * ⚠️ Aucune de ces branches n'est couvrable par l'E2E principal : son serveur tourne sans base, donc
 * sans layout, donc toujours sans section.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import type { Gabarit } from '@/hooks/useGabarit'
import type { FicheContext } from '@/lib/fiches/types'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { aplatirMonde, deriverDispositif, type Bloc } from '@/lib/layoutMonde'
import { generateTerritoireShareLink } from '@/utils/urlUtils'
import { segmenterLayout } from '@/lib/charts/composerAffichage'
import { entreesDu, segmentsDu, affichageFicheDeTest } from '@/test/dispositifFixture'

/** ⚠️ `window.matchMedia` est `undefined` en jsdom : sans ce mock, `useGabarit` rend `null`. */
let gabaritCourant: Gabarit | null = 'large'
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))

/** Le store TERRITOIRE, avec des espions sur les mutateurs de composition. */
const toggleStatVisibility = vi.fn()
const clearAllStats = vi.fn()
const setStatsFromURL = vi.fn()
let storeState: Record<string, unknown>
// Sans sélecteur : l'objet complet (destructuring de StatsToggle) ; avec : sa valeur (le hook de
// l'ordre affiché, story backlog-sommaire-11b, sélectionne `statsOrder` et le monde).
vi.mock('../../store/useAppStore', () => ({
  useAppStore: vi.fn((selecteur?: (s: typeof storeState) => unknown) => (selecteur ? selecteur(storeState) : storeState)),
}))

import SectionTOC from '@/components/navigation/SectionTOC'
import ChipsetSections from '@/components/filters/ChipsetSections'
import StatsToggle from '../StatsToggle'
import FicheStatsToggle from '@/components/fiche-taxon/FicheStatsToggle'
import { FicheStoreProvider, useFicheStore } from '@/store/FicheStoreProvider'

const GABARITS = ['petit', 'moyen', 'large'] as const
const CATALOGUE_TERRITOIRE = STATS_REGISTRY.map((s) => s.key as string)
const CASES = CATALOGUE_TERRITOIRE.map((key) => ({ key, label: key }))
const STATS_ORDER = CATALOGUE_TERRITOIRE.slice(0, 10)

const stat = (cle: string): Bloc => ({ type: 'stat', cle })
/** Toute instance sans ligne `layout_config` : une racine plate dérivée, aucune section. */
const SANS_SECTION = deriverDispositif({ blocs: CATALOGUE_TERRITOIRE.map(stat) })
const AVEC_SECTIONS = deriverDispositif({
  blocs: [
    { type: 'section', id: 'sec-aaaaaa', titre: 'Ce qui vit ici', blocs: CATALOGUE_TERRITOIRE.slice(0, 15).map((cle) => ({ type: 'stat', cle })) },
    { type: 'section', id: 'sec-bbbbbb', titre: 'Dans le temps', blocs: CATALOGUE_TERRITOIRE.slice(15).map((cle) => ({ type: 'stat', cle })) },
  ],
})
const SEGMENTS = segmenterLayout<string>(AVEC_SECTIONS.blocs)
const MODES = [
  { nom: 'sans section', dispositif: SANS_SECTION, groupe: 'non' },
  { nom: 'avec sections', dispositif: AVEC_SECTIONS, groupe: 'oui' },
] as const

let io: ReturnType<typeof mockIntersectionObserver> | null = null

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  io = mockIntersectionObserver()
  gabaritCourant = 'large'
  storeState = {
    visibleStats: Object.fromEntries(CATALOGUE_TERRITOIRE.map((k) => [k, STATS_ORDER.includes(k)])),
    statsOrder: [...STATS_ORDER],
    adminEnabledStats: null,
    adminStatsLabels: {},
    toggleStatVisibility,
    clearAllStats,
    setStatsFromURL,
  }
})
afterEach(() => {
  cleanup()
  io?.restaurer()
  io = null
})

const sommaireDansLeDom = () => document.body.querySelector('[data-testid="section-toc-trigger"]') !== null

/** Le chipset rendu : la carte sous `large`, la feuille ouverte sous `petit` et `moyen`. */
function chipsetRendu(): HTMLElement {
  const declencheur = screen.queryByTestId('stats-sheet-trigger')
  if (declencheur) fireEvent.click(declencheur)
  return screen.getByTestId('chipset-sections')
}

// ─── SectionTOC ──────────────────────────────────────────────────────────────

describe('AC3 : sans section, aucun sommaire, sur aucun gabarit', () => {
  it.each(GABARITS)('%s : ni déclencheur, ni portail, ni espaceur, ni observateur', (g) => {
    gabaritCourant = g
    render(<SectionTOC dispositif={SANS_SECTION} sections={entreesDu(SANS_SECTION, aplatirMonde(SANS_SECTION))} />)
    expect(sommaireDansLeDom()).toBe(false)
    expect(document.body.querySelector('[data-sommaire-reserve]')).toBeNull()
    expect(document.body.querySelector('[data-testid="section-toc-panel"]')).toBeNull()
    expect(io!.instances, 'aucun IntersectionObserver monté pour une page sans sommaire').toHaveLength(0)
  })

  it('le premier rendu ne dépend plus du gabarit : `null` (premier rendu client) ne change rien', () => {
    gabaritCourant = null
    render(<SectionTOC dispositif={SANS_SECTION} sections={entreesDu(SANS_SECTION, aplatirMonde(SANS_SECTION))} />)
    expect(sommaireDansLeDom()).toBe(false)
  })
})

describe('AC4, scène B : avec des sections, le sommaire sur tous les gabarits', () => {
  it.each(GABARITS)('%s : le déclencheur est rendu, ordinateur compris (D-S8)', (g) => {
    gabaritCourant = g
    render(<SectionTOC dispositif={AVEC_SECTIONS} sections={entreesDu(AVEC_SECTIONS, aplatirMonde(AVEC_SECTIONS))} />)
    expect(sommaireDansLeDom()).toBe(true)
  })

  it('aucun rendu transitoire : présent dès le premier rendu, gabarit encore inconnu', () => {
    gabaritCourant = null
    render(<SectionTOC dispositif={AVEC_SECTIONS} sections={entreesDu(AVEC_SECTIONS, aplatirMonde(AVEC_SECTIONS))} />)
    expect(sommaireDansLeDom()).toBe(true)
  })
})

describe('AC13 : le mode présentation ferme le sommaire, avec ou sans sections', () => {
  it.each(MODES)('$nom : `masquePresentation` l’emporte', ({ dispositif }) => {
    gabaritCourant = 'petit'
    render(<SectionTOC dispositif={dispositif} sections={entreesDu(dispositif, aplatirMonde(dispositif))} masquePresentation />)
    expect(sommaireDansLeDom()).toBe(false)
  })
})

// ─── Les deux chipsets, sur les trois gabarits ───────────────────────────────

describe('AC3 et scène B : l’encart « Statistiques » suit le layout, jamais le gabarit', () => {
  it.each(MODES.flatMap((m) => GABARITS.map((g) => [m.nom, g, m] as const)))(
    'territoire, %s, %s',
    (_nom, g, { dispositif, groupe }) => {
      gabaritCourant = g
      render(<StatsToggle dispositif={dispositif} segments={segmentsDu(dispositif)} />)
      expect(chipsetRendu().dataset.groupe).toBe(groupe)
    },
  )

  it.each(MODES.flatMap((m) => GABARITS.map((g) => [m.nom, g, m] as const)))(
    'fiche taxon, %s, %s',
    (_nom, g, { dispositif, groupe }) => {
      gabaritCourant = g
      render(
        <FicheStoreProvider ordreFiche={[]} context="taxon">
          <FicheStatsToggle ordreFiche={[]} context="taxon" rang="classe" dispositif={dispositif} affichage={affichageFicheDeTest('taxon', dispositif.blocs)} segments={segmentsDu(dispositif)} />
        </FicheStoreProvider>,
      )
      expect(chipsetRendu().dataset.groupe).toBe(groupe)
    },
  )

  it('sans section, les cases actives gardent l’ordre de statsOrder, puis les inactives', () => {
    render(<StatsToggle dispositif={SANS_SECTION} segments={segmentsDu(SANS_SECTION)} />)
    const cles = Array.from(chipsetRendu().querySelectorAll('[data-cle]')).map((e) => e.getAttribute('data-cle'))
    expect(cles.slice(0, STATS_ORDER.length)).toEqual(STATS_ORDER)
  })
})

// ─── AC12 : la rangée plate retire des TITRES, jamais une case ────────────────

function rendreChipset(groupementAutorise: boolean) {
  return render(
    <ChipsetSections
      actifs={CASES.slice(0, 10)}
      inactifs={CASES.slice(10)}
      onRetirer={() => {}}
      onAfficher={() => {}}
      groupesOuvertsParDefaut
      groupementAutorise={groupementAutorise}
      segments={SEGMENTS}
    />,
  )
}
const clesRendues = () => Array.from(document.querySelectorAll('[data-cle]')).map((e) => e.getAttribute('data-cle'))

describe('AC12 (repris) : groupé ou plat, les mêmes cases dans le même ordre', () => {
  it('groupé : titres de groupe ; plat : ni titre, ni saut', () => {
    rendreChipset(true)
    expect(screen.getByTestId('chipset-sections').dataset.groupe).toBe('oui')
    expect(screen.getAllByTestId('filter-group').length).toBeGreaterThan(1)
    cleanup()
    rendreChipset(false)
    expect(screen.getByTestId('chipset-sections').dataset.groupe).toBe('non')
    expect(screen.queryAllByTestId('filter-group')).toHaveLength(0)
    expect(screen.queryAllByTestId('chipset-saut')).toHaveLength(0)
  })

  it('les mêmes cases ; à plat, dans l’ordre d’avant le groupement (actives puis inactives)', () => {
    rendreChipset(false)
    const plat = clesRendues()
    cleanup()
    rendreChipset(true)
    const groupe = clesRendues()
    expect([...plat].sort()).toEqual([...groupe].sort())
    expect(plat).toEqual(CASES.map((c) => c.key))
  })
})

// ─── AC11 (repris) : le dispositif est une VUE, jamais une composition ─────────

const FILTRES = { selectedMois: [], selectedRedListCategory: [], selectedStatutReglementaire: [] }

function Sonde({ vers }: { vers: { visibleStats?: unknown; statsOrder?: unknown } }) {
  vers.visibleStats = useFicheStore((s) => s.visibleStats)
  vers.statsOrder = useFicheStore((s) => s.statsOrder)
  return null
}

describe('AC10 et AC11 (repris) : `?stats=` et la composition ne bougent pas', () => {
  it('territoire : `?stats=` est identique avec et sans sections, aucun mutateur appelé', () => {
    const liens: string[] = []
    for (const { dispositif } of MODES) {
      cleanup()
      render(<StatsToggle dispositif={dispositif} segments={segmentsDu(dispositif)} />)
      liens.push(generateTerritoireShareLink('epci', '200070936', FILTRES, storeState.statsOrder as string[]))
    }
    expect(liens[0]).toBe(liens[1])
    expect(liens[0]).toContain('stats=')
    expect(toggleStatVisibility).not.toHaveBeenCalled()
    expect(clearAllStats).not.toHaveBeenCalled()
    expect(setStatsFromURL).not.toHaveBeenCalled()
  })

  it.each(['espece', 'taxon'] as FicheContext[])('fiche %s : visibleStats et statsOrder identiques avec et sans sections', (context) => {
    const vus: { visibleStats?: unknown; statsOrder?: unknown }[] = []
    for (const { dispositif } of MODES) {
      cleanup()
      const sonde: { visibleStats?: unknown; statsOrder?: unknown } = {}
      render(
        <FicheStoreProvider ordreFiche={[]} context={context}>
          {/* Une fiche taxon porte son rang (requis au typage, revue de la story 7). */}
          {context === 'taxon' ? (
            <FicheStatsToggle ordreFiche={[]} context="taxon" rang="classe" dispositif={dispositif} affichage={affichageFicheDeTest('taxon', dispositif.blocs, 'sommaire', 'classe')} segments={segmentsDu(dispositif)} />
          ) : (
            <FicheStatsToggle ordreFiche={[]} context="espece" dispositif={dispositif} affichage={affichageFicheDeTest('espece', dispositif.blocs)} segments={segmentsDu(dispositif)} />
          )}
          <Sonde vers={sonde} />
        </FicheStoreProvider>,
      )
      vus.push(sonde)
    }
    expect(vus[0].statsOrder).toEqual(vus[1].statsOrder)
    expect(vus[0].visibleStats).toEqual(vus[1].visibleStats)
    expect(Object.keys(vus[0].visibleStats as object).length).toBeGreaterThan(0)
  })

  it('anti-tautologie : l’encodeur réel distingue deux ordres', () => {
    const a = generateTerritoireShareLink('epci', '200070936', FILTRES, ['kpiCards', 'groupes'])
    const b = generateTerritoireShareLink('epci', '200070936', FILTRES, ['groupes', 'kpiCards'])
    expect(a).not.toBe(b)
  })
})
