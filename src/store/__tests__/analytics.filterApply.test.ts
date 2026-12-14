// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC1/AC2/AC5/AC6 (story analytics-4) — **émission** des events d'interaction interne
 * depuis les QUATRE choke-points de store (territoire singleton + fiche factory).
 *
 * Ce que ces tests protègent, et qui ne casse RIEN quand c'est faux :
 *  - un chemin **programmatique** instrumenté (`setFilter`, `setStatsFromURL`, `clearFilters`…)
 *    transforme la restauration d'un lien partagé en « dix filtres cliqués » : le chiffre est
 *    plausible, il est faux, et une fonctionnalité sera retirée sur sa foi ;
 *  - une émission posée **avant** la garde `isViewLocked` compte des filtres qui ne se sont
 *    jamais appliqués (vue figée `?lock=1`, embed, présentation) — même famille de faute que
 *    compter `/admin` (exclu en analytics-2) ou les bots (exclus en analytics-3) ;
 *  - une **valeur** de filtre dans le payload (nom d'espèce, territoire, année) violerait
 *    INV-006 en silence : seule la CLÉ de l'axe est mesurée.
 *
 * ⚠️ Ce fichier est ADDITIF : `useAppStore.test.ts` / `ficheStore.test.ts` / `filterReducer.test.ts`
 * restent INCHANGÉS (AC5). Ils passent naturellement — jsdom n'implémente pas
 * `navigator.sendBeacon`, donc le vrai `track()` y no-ope.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))

import { track } from '@/lib/analytics/track'
import { useAppStore } from '../useAppStore'
import { createFicheStore } from '../ficheStore'
import type { FicheFilterEvent } from '@/types/fiche'

const trackMock = vi.mocked(track)

/**
 * **TOUS** les appels à `track()` captés, sous la forme `[eventType, payload]` — pas seulement
 * les events B. C'est délibéré : un `expect(emissions()).toEqual([…])` doit rougir si un store
 * se met un jour à émettre autre chose (un `page_view` depuis une action de store serait une
 * faute, et un helper qui filtrerait la masquerait).
 */
function emissions() {
  return trackMock.mock.calls.map((c) => [c[0], c[1]] as const)
}

beforeEach(() => {
  trackMock.mockClear()
  useAppStore.setState({ isViewLocked: false })
  useAppStore.getState().clearFilters()
  trackMock.mockClear() // `clearFilters` ne doit rien émettre — vérifié plus bas, neutralisé ici.
})

// ─── AC1 — territoire : filtres ──────────────────────────────────────────────

describe('analytics-4 AC1 — filtersSlice.applyFilterEvent émet filter_apply', () => {
  it('émet EXACTEMENT un event, dont le target est la CLÉ de l’axe', () => {
    useAppStore
      .getState()
      .applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })

    expect(emissions()).toEqual([['filter_apply', { target: 'selectedMois' }]])
  })

  it('n’émet JAMAIS la valeur du filtre, ni aucun meta (INV-006)', () => {
    useAppStore
      .getState()
      .applyFilterEvent({ filterKey: 'selectedEspece', value: 'Vulpes vulpes', source: 'test' })

    const [[, payload]] = emissions()
    expect(payload).toEqual({ target: 'selectedEspece' })
    expect(JSON.stringify(payload)).not.toContain('Vulpes')
    expect(payload).not.toHaveProperty('meta')
  })

  it('un re-clic (toggle off) est un VRAI signal : il émet aussi', () => {
    // Aucun `useRef` anti-double-fire nulle part (AC2) — le dédoublonnage par personne
    // vit au rollup (`nb_visitors`), tranché en analytics-3.
    const s = useAppStore.getState()
    s.applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })
    s.applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })

    expect(emissions()).toHaveLength(2)
  })
})

// ─── AC2 — la garde qui mord le plus ─────────────────────────────────────────

describe('analytics-4 AC2 — rien n’est émis quand rien ne change', () => {
  it('territoire : isViewLocked ⇒ le filtre n’est pas appliqué, donc rien n’est compté', () => {
    useAppStore.setState({ isViewLocked: true })

    useAppStore
      .getState()
      .applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })

    expect(useAppStore.getState().filters.selectedMois).toBeNull()
    expect(trackMock).not.toHaveBeenCalled()
  })

  // ── Garde ajoutée en revue de code : la prémisse de la story était FAUSSE ────────────────
  // La story affirmait qu'« une action qui atteint `ficheStore.applyFilterEvent` a par
  // construction changé l'état » (la fiche n'a pas de lock au niveau du store). Le chemin
  // réel qui la contredit : `YearRangeInputs` commit au `onBlur` INCONDITIONNEL ⇒ traverser
  // l'input au clavier sans rien taper pose `setAnnee(null, null)` sur un axe déjà vide, et
  // le réducteur rend un objet NEUF au contenu IDENTIQUE. `annee` deviendrait le champion
  // artificiel de la table « Filtres les plus utilisés » sur les fiches très visitées.
  it('fiche : une plage année no-op (blur clavier sur un axe vide) n’émet RIEN', () => {
    const store = createFicheStore()

    store
      .getState()
      .applyFilterEvent({ axis: 'annee', value: { min: null, max: null }, source: 'test' })

    expect(store.getState().filters.annee ?? null).toBeNull()
    expect(trackMock).not.toHaveBeenCalled()
  })

  it('fiche : re-poser la MÊME plage année n’émet qu’une fois (la 2ᵉ ne change rien)', () => {
    const store = createFicheStore()
    const evt = { axis: 'annee', value: { min: 2000, max: 2020 }, source: 'test' } as const

    store.getState().applyFilterEvent(evt)
    store.getState().applyFilterEvent(evt)

    expect(emissions()).toEqual([['filter_apply', { target: 'annee' }]])
  })

  it('fiche : un axe hors des branches du réducteur (fall-through) n’émet RIEN', () => {
    // Mode d'échec le plus SILENCIEUX du store fiche : un axe ajouté au type `FicheFilterEvent`
    // sans branche dans `reduceFicheFilterEvent` ⇒ le réducteur rend `state` tel quel, l'écran
    // ne bouge pas, et la table compterait un filtre qui n'existe pas. Simulé ici par un axe
    // inconnu (cast : le type l'interdit, la réalité d'un futur refactor non).
    const store = createFicheStore()

    store
      .getState()
      .applyFilterEvent({ axis: 'axeFutur', value: 'x', source: 'test' } as unknown as FicheFilterEvent)

    expect(trackMock).not.toHaveBeenCalled()
  })

  it('fiche : un vrai changement émet bien (la garde ne mange pas le signal)', () => {
    // Symétrie obligatoire : une garde trop zélée créerait un TROU de mesure, plus coûteux
    // qu'un doublon. Toggle-off compris — c'est un vrai changement d'état.
    const store = createFicheStore()
    store.getState().applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })
    store.getState().applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })

    expect(store.getState().filters.temporal).toBeNull()
    expect(emissions()).toEqual([
      ['filter_apply', { target: 'temporal' }],
      ['filter_apply', { target: 'temporal' }],
    ])
  })
})

// ─── AC1 — territoire : visus ────────────────────────────────────────────────

describe('analytics-4 AC1 — statsSlice.toggleStatVisibility émet stat_toggle', () => {
  it('émet à l’ACTIVATION comme à la DÉSACTIVATION (on mesure l’intérêt, pas l’état)', () => {
    const s = useAppStore.getState()
    const avant = useAppStore.getState().visibleStats.phenologie

    s.toggleStatVisibility('phenologie')
    // ⚠️ Assertion d'ÉTAT indispensable : sans elle, ce test resterait vert sur une
    // implémentation dont la branche de désactivation ne désactive plus rien (le `track()`
    // vivant après un `set` devenu no-op). On vérifie donc que les deux appels ont bien
    // basculé la visu dans les DEUX sens, puis qu'ils ont bien émis DEUX fois.
    expect(useAppStore.getState().visibleStats.phenologie).toBe(!avant)
    s.toggleStatVisibility('phenologie')
    expect(useAppStore.getState().visibleStats.phenologie).toBe(avant)

    expect(emissions()).toEqual([
      ['stat_toggle', { target: 'phenologie' }],
      ['stat_toggle', { target: 'phenologie' }],
    ])
  })
})

// ─── AC1 — fiche (store FACTORY, Epic 15) ────────────────────────────────────

describe('analytics-4 AC1 — ficheStore : les deux choke-points du fork Epic 15', () => {
  it('applyFilterEvent émet filter_apply avec l’AXE en target', () => {
    createFicheStore().getState().applyFilterEvent({ axis: 'temporal', value: 6, source: 'test' })

    expect(emissions()).toEqual([['filter_apply', { target: 'temporal' }]])
  })

  it('un axe grain-ligne émet son propre nom d’axe (vocabulaire fermé, jamais la valeur)', () => {
    createFicheStore()
      .getState()
      .applyFilterEvent({ axis: 'listeRouge', value: 'EN', source: 'test' })

    expect(emissions()).toEqual([['filter_apply', { target: 'listeRouge' }]])
  })

  it('toggleStat émet stat_toggle avec la clé de registre fiche', () => {
    const store = createFicheStore()
    store.getState().toggleStat('fiche.kpi')

    expect(emissions()).toEqual([['stat_toggle', { target: 'fiche.kpi' }]])
    expect(store.getState().visibleStats['fiche.kpi']).toBe(true)
  })

  it('deux instances de store émettent indépendamment (isolation AC1 d’Epic 15 intacte)', () => {
    const a = createFicheStore()
    const b = createFicheStore()
    a.getState().applyFilterEvent({ axis: 'geographic', value: '80001', source: 'test' })

    expect(emissions()).toEqual([['filter_apply', { target: 'geographic' }]])
    expect(b.getState().filters.geographic).toBeNull()
  })
})

// ─── AC1 — la liste HORS périmètre (les chemins programmatiques) ─────────────

describe('analytics-4 AC1 — aucun chemin programmatique n’émet', () => {
  it('territoire : setFilter / removeFilter / clearFilters / setTaxoFocus / setLineageFocus / applyYearRangeEvent / clearTaxoLineage', () => {
    const s = useAppStore.getState()
    s.setFilter('selectedMois', 3)
    s.removeFilter('selectedMois')
    s.clearFilters()
    s.setTaxoFocus('selectedRegne', 'Animalia')
    // ⚠️ `setLineageFocus` était le chemin MANQUANT : c'est l'action sœur de `setTaxoFocus`,
    // celle qu'un futur développeur instrumenterait « par symétrie » — et rien n'aurait rougi.
    s.setLineageFocus('selectedFamille', 'Canidae')
    s.clearTaxoLineage()
    s.applyYearRangeEvent(2000)
    s.resetFiltersOnCommuneChange()

    expect(trackMock).not.toHaveBeenCalled()
  })

  it('territoire stats : setStatVisibility / setStatsFromURL / clearAllStats / masquerStats', () => {
    const s = useAppStore.getState()
    s.setStatVisibility('phenologie', true)
    s.setStatsFromURL(['groupes', 'phenologie'])
    // Story backlog-sommaire-11a (AC7) : « tout effacer » une section n'est pas un clic.
    s.masquerStats(['groupes', 'phenologie'])
    s.clearAllStats()

    expect(trackMock).not.toHaveBeenCalled()
  })

  it('fiche : reset / resetGeographic / clearSelectedAnnees / clearStats / masquerStats / composeStats / popDrillChain', () => {
    const store = createFicheStore()
    const s = store.getState()
    s.reset()
    s.resetGeographic()
    s.clearSelectedAnnees()
    s.clearStats()
    s.masquerStats(['fiche.kpi'])
    s.composeStats(['fiche.kpi', 'fiche.map'])
    // ⚠️ `popDrillChain` était le second chemin MANQUANT : action sœur d'`applyFilterEvent`
    // dans la MÊME factory (remontée d'un cran de la chaîne de drill). C'est le candidat le
    // plus probable à une instrumentation « par symétrie » — or c'est un retour en arrière de
    // navigation, pas l'application d'un filtre.
    s.popDrillChain('famille')

    expect(trackMock).not.toHaveBeenCalled()
  })

  it('fiche : la restauration d’un lien partagé (`?stats=`) n’est pas une interaction', () => {
    // `statsOrder` seedé à la CRÉATION (chemin `FicheStoreProvider` / restore URL 17-7) :
    // un visiteur qui ouvre un lien partagé ne « clique » aucune visu.
    createFicheStore({ statsOrder: ['fiche.kpi'], statsDirty: true })

    expect(trackMock).not.toHaveBeenCalled()
  })
})
