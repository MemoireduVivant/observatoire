// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — store FACTORY fiche (Epic 15, story 15-8).
 *
 * Couvre :
 *  - AC1 : isolation entre deux instances `createFicheStore()` (états indépendants).
 *  - AC1/T3 : garde anti-singleton grep-style (aucun import de `useAppStore` ni d'une
 *    slice du store territoire dans les 3 fichiers livrés).
 *  - AC3 : délégation au moteur pur 15-6 (`reduceFicheFilterEvent`, `resetFicheFilters`) — aucune
 *    réimplémentation. Le face-à-face half/full n'est plus fait par le store (story
 *    `backlog-sommaire-11b`) : l'affichage replie.
 *  - AC4 : toggle intelligent / idempotence d'`applyFilterEvent`.
 *  - AC2 : `useFicheStore`/`useFicheFilters` throwent hors `<FicheStoreProvider>` ;
 *    le Provider crée l'instance 1× (état persistant au re-render).
 *
 * Pas de jsdom requis pour la couche store (vanilla) ; les tests Provider/hook utilisent
 * `renderHook` (jsdom global du setup Vitest) avec un wrapper `createElement` (fichier .ts).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement, type ReactNode } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { createFicheStore } from '../ficheStore'
import { FicheStoreProvider, useFicheStore } from '../FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import {
  reduceFicheFilterEvent,
  resetFicheFilters,
} from '@/lib/fiches/filterEngine'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { FicheFilterEvent } from '@/types/fiche'

function row(partial: Partial<TerritoireBreakdownRow>): TerritoireBreakdownRow {
  return {
    type_territoire: 'com',
    code_zone: '80001',
    nom_zone: 'Abbeville',
    an_obs: 2020,
    mois_obs: 6,
    nb_obs: 10,
    ...partial,
  }
}

describe('createFicheStore — AC1 isolation entre instances', () => {
  it('deux instances ont des filtres strictement indépendants', () => {
    const a = createFicheStore()
    const b = createFicheStore()

    a.getState().applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })

    expect(a.getState().filters.temporal).toBe(6)
    expect(b.getState().filters.temporal).toBeNull()
  })

  it('setRows sur une instance ne touche pas l’autre', () => {
    const a = createFicheStore()
    const b = createFicheStore()

    a.getState().setRows([row({ code_zone: '80001' })])

    expect(a.getState().rows).toHaveLength(1)
    expect(b.getState().rows).toHaveLength(0)
  })

  it('honore l’état initial passé en options sans le partager entre instances', () => {
    const a = createFicheStore({ filters: { temporal: 3, geographic: null } })
    const b = createFicheStore()

    expect(a.getState().filters.temporal).toBe(3)
    expect(b.getState().filters).toEqual(resetFicheFilters())
  })
})

describe('createFicheStore — défaut année admin à l’init (story 12-3)', () => {
  it('init VIERGE + défaut admin YYYY → « depuis YYYY » posé + pastille (AC2)', () => {
    const store = createFicheStore({ defautAnneeDebut: 2010 })

    expect(store.getState().filters.annee).toEqual({ min: 2010, max: null })
    expect(store.getState().adminDefaultAnneeDebut).toBe(2010)
  })

  it('init VIERGE sans défaut (null) → aucun filtre année (INV-E)', () => {
    const store = createFicheStore({ defautAnneeDebut: null })

    expect(store.getState().filters.annee).toBeNull()
    expect(store.getState().adminDefaultAnneeDebut).toBeNull()
  })

  it('init AVEC ÉTAT EXPLICITE (même sans année) → le défaut n’est JAMAIS injecté (AC3)', () => {
    const store = createFicheStore({
      filters: { temporal: 6, geographic: null, annee: null },
      defautAnneeDebut: 2010,
    })

    // L'état explicite prime : pas d'injection du défaut, mais le défaut reste connu
    // (point d'accroche Epic 14 + garde donneesLimitees).
    expect(store.getState().filters.annee).toBeNull()
    expect(store.getState().filters.temporal).toBe(6)
    expect(store.getState().adminDefaultAnneeDebut).toBe(2010)
  })

  it('« Tout effacer » (reset) efface aussi le défaut admin — il NE revient PAS (AC4)', () => {
    const store = createFicheStore({ defautAnneeDebut: 2010 })
    expect(store.getState().filters.annee).toEqual({ min: 2010, max: null })

    store.getState().reset()

    // Divergence ASSUMÉE vs territoire (qui réapplique le défaut au clear) : ici le défaut
    // ne revient qu'à la PROCHAINE init vierge (nouvelle visite), pas dans la session.
    expect(store.getState().filters).toEqual(resetFicheFilters())
    expect(store.getState().filters.annee).toBeNull()
  })
})

describe('garde anti-singleton territoire — AC1/T3 (grep-style)', () => {
  const FILES = [
    '../ficheStore.ts',
    '../FicheStoreProvider.tsx',
    '../../hooks/useFicheFilters.ts',
  ]

  it('aucun fichier livré n’importe le singleton territoire `useAppStore` ni une slice', () => {
    // Match les VRAIES instructions `import … from '…'` (pas les mentions en commentaire,
    // où `useAppStore` apparaît volontairement dans le rappel de l'interdiction AD1/CS4).
    for (const rel of FILES) {
      const src = readFileSync(join(__dirname, rel), 'utf8')
      expect(src, `${rel} ne doit pas importer useAppStore`).not.toMatch(
        /from\s+['"][^'"]*useAppStore['"]/,
      )
      expect(src, `${rel} ne doit pas importer une slice du store territoire`).not.toMatch(
        /from\s+['"][^'"]*store\/slices/,
      )
    }
  })
})

describe('délégation au moteur pur 15-6 — AC3', () => {
  it('applyFilterEvent délègue à reduceFicheFilterEvent (résultat identique)', () => {
    const store = createFicheStore()
    const event: FicheFilterEvent = { axis: 'temporal', value: 5, source: 'test' }

    store.getState().applyFilterEvent(event)

    expect(store.getState().filters).toEqual(
      reduceFicheFilterEvent(resetFicheFilters(), event),
    )
  })

  it('applyFilterEvent géographique route vers l’axe geographic', () => {
    const store = createFicheStore()
    store.getState().applyFilterEvent({ axis: 'geographic', value: '80001', source: 'test' })

    expect(store.getState().filters.geographic).toBe('80001')
    expect(store.getState().filters.temporal).toBeNull()
  })

  it('toggleStat sans reorderStats ajoute en fin, sans repli face-à-face (story backlog-sommaire-11b)', () => {
    const store = createFicheStore({
      visibleStats: { phenologie: true, 'fiche.kpi': true },
      statsOrder: ['phenologie', 'fiche.kpi'],
    })

    // `radialBarPheno` (half) activé alors qu'un half est orphelin : il reste en fin. Avant la
    // story 11b, le store le remontait après `phenologie` ; c'est désormais l'affichage qui apparie.
    store.getState().toggleStat('radialBarPheno')

    expect(store.getState().statsOrder).toEqual(['phenologie', 'fiche.kpi', 'radialBarPheno'])
    expect(store.getState().visibleStats.radialBarPheno).toBe(true)
  })

  it('toggleStat avec reorderStats injecté (18-14) insère à la POSITION ADMIN, pas en fin', () => {
    // Résolveur d'ordre admin fictif (a<b<c<d, tous full → pas de packing) — découplé du catalogue réel.
    const adminRank: Record<string, number> = { a: 0, b: 1, c: 2, d: 3 }
    const reorderStats = (keys: string[]) =>
      Array.from(new Set(keys)).sort((x, y) => adminRank[x] - adminRank[y])
    const store = createFicheStore({
      visibleStats: { a: true, c: true },
      statsOrder: ['a', 'c'],
      reorderStats,
    })

    // activer 'b' (rang admin ENTRE a et c) → inséré au milieu, JAMAIS appendé en fin (le bug 18-14).
    store.getState().toggleStat('b')
    expect(store.getState().statsOrder).toEqual(['a', 'b', 'c'])

    // activer 'd' (rang admin après c) → en fin parce que c'est SA position admin (pas par hasard).
    store.getState().toggleStat('d')
    expect(store.getState().statsOrder).toEqual(['a', 'b', 'c', 'd'])
    expect(store.getState().statsDirty).toBe(true)
  })

  it('toggleStat désactive et retire de l’ordre', () => {
    const store = createFicheStore({
      visibleStats: { a: true, b: true },
      statsOrder: ['a', 'b'],
    })

    store.getState().toggleStat('a')

    expect(store.getState().visibleStats.a).toBe(false)
    expect(store.getState().statsOrder).toEqual(['b'])
  })

  it('clearStats vide la famille analytique (visibleStats + statsOrder)', () => {
    const store = createFicheStore({
      visibleStats: { a: true, b: true },
      statsOrder: ['a', 'b'],
    })

    store.getState().clearStats()

    expect(store.getState().visibleStats).toEqual({})
    expect(store.getState().statsOrder).toEqual([])
  })

  it('reset délègue à resetFicheFilters (état non contraint)', () => {
    const store = createFicheStore({ filters: { temporal: 6, geographic: '80001' } })

    store.getState().reset()

    expect(store.getState().filters).toEqual(resetFicheFilters())
  })

  it('resetGeographic efface le seul axe géographique et préserve le temporel (15-10a)', () => {
    const store = createFicheStore({ filters: { temporal: 6, geographic: '80001' } })

    store.getState().resetGeographic()

    expect(store.getState().filters.geographic).toBeNull()
    expect(store.getState().filters.temporal).toBe(6)
  })
})

describe('applyFilterEvent — toggle intelligent / idempotence (AC4)', () => {
  it('même valeur deux fois → toggle off (retour à null)', () => {
    const store = createFicheStore()
    store.getState().applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })
    store.getState().applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })

    expect(store.getState().filters.temporal).toBeNull()
  })

  it('deux valeurs distinctes → tableau (OR intra-axe)', () => {
    const store = createFicheStore()
    store.getState().applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })
    store.getState().applyFilterEvent({ axis: 'temporal', value: 7, source: 'test' })

    expect(store.getState().filters.temporal).toEqual([6, 7])
  })
})

describe('opt-in interactivité runtime (story opt-in #3)', () => {
  it('naît DÉSARMÉ (false) — lecture seule stricte par défaut', () => {
    expect(createFicheStore().getState().interactiviteOptIn).toBe(false)
  })

  it('setInteractiviteOptIn(true) arme l’opt-in ; (false) le désarme', () => {
    const store = createFicheStore()
    store.getState().setInteractiviteOptIn(true)
    expect(store.getState().interactiviteOptIn).toBe(true)
    store.getState().setInteractiviteOptIn(false)
    expect(store.getState().interactiviteOptIn).toBe(false)
  })

  it('reset() (« Tout effacer ») PRÉSERVE l’opt-in armé (mode d’interactivité ≠ filtre)', () => {
    const store = createFicheStore()
    store.getState().setInteractiviteOptIn(true)
    store.getState().applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })
    store.getState().reset()
    expect(store.getState().filters.temporal).toBeNull() // filtres vidés
    expect(store.getState().interactiviteOptIn).toBe(true) // mais l’opt-in tient
  })

  it('l’option de création (échappatoire test) seed l’état initial', () => {
    expect(createFicheStore({ interactiviteOptIn: true }).getState().interactiviteOptIn).toBe(true)
  })
})

describe('Provider context-scoped — AC2', () => {
  function wrapper({ children }: { children: ReactNode }) {
    return createElement(FicheStoreProvider, null, children)
  }

  it('useFicheStore throw hors Provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useFicheStore((s) => s.filters))).toThrow(
      /FicheStoreProvider/,
    )
    spy.mockRestore()
  })

  it('useFicheFilters throw hors Provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useFicheFilters())).toThrow(/FicheStoreProvider/)
    spy.mockRestore()
  })

  it('useFicheFilters lit le Context et dispatch applyFilterEvent', () => {
    const { result } = renderHook(() => useFicheFilters(), { wrapper })

    expect(result.current.isEmpty).toBe(true)

    act(() => {
      result.current.applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })
    })

    expect(result.current.filters.temporal).toBe(6)
    expect(result.current.isEmpty).toBe(false)
  })

  it('crée l’instance 1× : l’état persiste au re-render du Provider', () => {
    const { result, rerender } = renderHook(() => useFicheFilters(), { wrapper })

    act(() => {
      result.current.applyFilterEvent({ axis: 'geographic', value: '80001', source: 'test' })
    })
    expect(result.current.filters.geographic).toBe('80001')

    rerender()

    // Si l'instance était recréée à chaque render, le filtre serait perdu.
    expect(result.current.filters.geographic).toBe('80001')
  })

  it('deux Providers montés en parallèle → états indépendants (D4)', () => {
    const first = renderHook(() => useFicheFilters(), { wrapper })
    const second = renderHook(() => useFicheFilters(), { wrapper })

    act(() => {
      first.result.current.applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })
    })

    expect(first.result.current.filters.temporal).toBe(6)
    expect(second.result.current.filters.temporal).toBeNull()
  })
})

describe('seed registre-driven via context (prep-postEpic15-3 — C6)', () => {
  function wrapperEspece({ children }: { children: ReactNode }) {
    return createElement(FicheStoreProvider, { context: 'espece', ordreFiche: [] }, children)
  }
  function wrapperTaxon({ children }: { children: ReactNode }) {
    return createElement(FicheStoreProvider, { context: 'taxon', ordreFiche: [] }, children)
  }

  // Story 16-11 : bascule du seed vers les nouveaux défauts. Espèce : 5 clés non-cube.
  // Story 18-3 (wahoo) : Taxon → 6 clés non-cube au montage (kpi + 3 temporelles seedées + carte ;
  // le cluster cube — composition/statuts — est filtré par seedFicheVisibilityAdmin, anti-saut C.4,
  // et rejoint statsOrder après ficheComposeStatsOrder une fois le cube arrivé).
  it('context="espece" seed les 5 analytiques defaultVisible (incl. détail des statuts)', () => {
    const { result } = renderHook(() => useFicheStore((s) => s.statsOrder), {
      wrapper: wrapperEspece,
    })
    expect(result.current).toEqual([
      'fiche.kpi',
      'phenologie',
      'calendarObs',
      'fiche.map',
      'fiche.statutsDetail',
    ])
  })

  it('context="taxon" seed de montage 7 clés non-cube (cube-dependent différé C.4)', () => {
    // Story 18-3 (wahoo) : les 4 temporelles seedées (radialBarPheno/observationsAnnuelles/
    // richesseAnnuelle non-cube) rejoignent le montage dans l'ordre A.8 ; le cluster cube
    // (sunburstTaxo/treemapTaxo/statuts…) reste différé jusqu'à l'arrivée du cube structure/statuts.
    // Story 18-26 : fiche.especes (table descendante, non cube-dependent, readingOrder 999) rejoint
    // le seed en dernier — rendue hors grille (slot séparé), gatée au rendu par visibleStats.
    const { result } = renderHook(() => useFicheStore((s) => s.statsOrder), {
      wrapper: wrapperTaxon,
    })
    expect(result.current).toEqual([
      'fiche.kpi', 'phenologie', 'radialBarPheno', 'observationsAnnuelles', 'richesseAnnuelle', 'fiche.map',
      'fiche.especes',
    ])
    expect(result.current).not.toContain('fiche.statutsDetail')
    expect(result.current).not.toContain('listesRouges')
    expect(result.current).not.toContain('waffleStatuts')
    expect(result.current).not.toContain('heatmapGroupe')
    expect(result.current).not.toContain('sunburstTaxo')
  })

  it('visibleStats seed cohérent avec statsOrder (tous visibles au montage initial)', () => {
    const { result } = renderHook(() => useFicheStore((s) => s.visibleStats), {
      wrapper: wrapperEspece,
    })
    expect(result.current).toEqual({
      'fiche.kpi': true,
      'phenologie': true,
      'calendarObs': true,
      'fiche.map': true,
      'fiche.statutsDetail': true,
    })
  })

  it('options explicites priment sur le seed registre (échappatoire test)', () => {
    function wrapperOverride({ children }: { children: ReactNode }) {
      return createElement(
        FicheStoreProvider,
        { context: 'espece', ordreFiche: [], statsOrder: ['x'], visibleStats: { x: true } },
        children,
      )
    }
    const { result } = renderHook(() => useFicheStore((s) => s.statsOrder), {
      wrapper: wrapperOverride,
    })
    expect(result.current).toEqual(['x'])
  })
})
