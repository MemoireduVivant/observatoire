// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Corpus `?stats=` (story `backlog-sommaire-6-ordonner-pour-affichage`, AC9 ; story
 * `backlog-sommaire-11b-affichage-replie-store-brut`, AC5). Les valeurs attendues sont des littéraux
 * de `fixtures/corpusStatsUrl.ts`, jamais recalculées ici.
 *
 * Depuis la bascule du store (11b, C3), le store garde l'ordre de clic brut : la ligne de base lit
 * `searchApresBascule` quand il existe, `search` sinon. `search` reste l'ancien lien, que la
 * propriété (2) rouvre.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store/useAppStore'
import { createFicheStore } from '@/store/ficheStore'
import { STATS_REGISTRY, type StatsKeys } from '@/lib/statsRegistry'
import { generateTerritoireShareLink } from '@/utils/urlUtils'
import { layoutTerritoireSansLigne } from '@/test/layoutMondeFixture'
import { ficheStatWidth } from '@/lib/fiches/registry'
import { EMPTY_FICHE_FILTERS } from '@/lib/fiches/filterEngine'
import { buildFicheRestoreOptions, serializeFicheShareState } from '@/lib/fiches/ficheShareState'
import { ficheOrderVisibleStats, ficheRenderableVisus, seedFicheVisibilityAdmin } from '@/lib/visu/ficheVisibility'
import { composerAffichage } from '../composerAffichage'
import { largeurTerritoire } from '@/lib/statsRegistry/largeurs'
import { largeurFiche } from '@/lib/fiches/largeurs'
import type { AdminConfig } from '@/lib/adminConfig'
import type { Bloc } from '@/lib/layoutConfig'
import { ordonnerPourAffichage, type ModeAffichage } from '../ordonnerPourAffichage'
import {
  CORPUS_FICHE,
  CORPUS_TERRITOIRE,
  ECARTS_ACCEPTES,
  type ScenarioFiche,
  type ScenarioTerritoire,
} from './fixtures/corpusStatsUrl'

const ETAT_INITIAL = useAppStore.getState()

function statsConfigAdmin(visibles: readonly string[], desactivees: readonly string[] = []): AdminConfig['stats_config'] {
  return STATS_REGISTRY.map((s, i) => {
    const rang = visibles.indexOf(s.key)
    return {
      key: s.key,
      label: s.title,
      enabled: !desactivees.includes(s.key),
      visible_by_default: rang >= 0,
      order: rang >= 0 ? rang : 100 + i,
    }
  })
}

/** Joue les gestes d'un scénario sur `useAppStore` et rend le `search` du lien partagé. */
function jouerTerritoire(scenario: ScenarioTerritoire): string {
  const store = useAppStore.getState
  for (const g of scenario.gestes) {
    switch (g.geste) {
      case 'toggle': store().toggleStatVisibility(g.cle as StatsKeys); break
      case 'set': store().setStatVisibility(g.cle as StatsKeys, g.visible); break
      case 'url': store().setStatsFromURL([...g.cles]); break
      case 'effacer': store().clearAllStats(); break
      case 'admin': {
        // Comme la page : le monde territoire résolu sans ligne `layout_config` (story backlog-sommaire-9).
        const statsConfig = statsConfigAdmin(g.visibles, g.desactivees)
        store().initFromAdminConfig(statsConfig, [], undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, layoutTerritoireSansLigne(statsConfig))
        break
      }
    }
  }
  return new URL(generateTerritoireShareLink('com', '80021', {}, store().statsOrder)).search
}

/** Construit le store fiche comme `FicheStoreProvider`, joue les gestes, rend le `search` du partage. */
function jouerFiche(scenario: ScenarioFiche): string {
  const { contexte } = scenario
  const restore = scenario.restauration ? buildFicheRestoreOptions(scenario.restauration, contexte) : {}
  const store = createFicheStore({
    ...seedFicheVisibilityAdmin(contexte, {}, []),
    reorderStats: (keys: string[]) => ficheOrderVisibleStats(contexte, {}, [], keys, null),
    ...restore,
  })
  for (const g of scenario.gestes) {
    switch (g.geste) {
      case 'toggle': store.getState().toggleStat(g.cle); break
      case 'effacer': store.getState().clearStats(); break
      case 'composer': store.getState().composeStats([...g.cles]); break
    }
  }
  const { statsDirty, statsOrder } = store.getState()
  // Même gate que `FicheActionsBar` : l'ordre n'est encodé que s'il a été modifié ou restauré.
  const params = serializeFicheShareState(EMPTY_FICHE_FILTERS, statsDirty ? statsOrder : undefined)
  return new URL(`http://localhost/espece/1?${params.toString()}`).search
}

describe('corpus ?stats=, ligne de base après la bascule du store (ordre de clic brut)', () => {
  beforeEach(() => {
    useAppStore.setState(ETAT_INITIAL, true)
  })

  it.each(CORPUS_TERRITOIRE.map((s) => [s.nom, s] as const))('territoire : %s', (_nom, scenario) => {
    expect(jouerTerritoire(scenario)).toBe(scenario.searchApresBascule ?? scenario.search)
  })

  it.each(CORPUS_FICHE.map((s) => [s.nom, s] as const))('fiche : %s', (_nom, scenario) => {
    expect(jouerFiche(scenario)).toBe(scenario.searchApresBascule ?? scenario.search)
  })

  it('trois scénarios changent, chacun vraiment', () => {
    const changes = [...CORPUS_TERRITOIRE, ...CORPUS_FICHE].filter((s) => s.searchApresBascule !== undefined)
    expect(changes.map((s) => s.nom)).toEqual([
      'clics appariés par le store',
      'clés rendues hors grille (full, component null)',
      'taxon, retrait d’un half puis ajout d’un autre',
    ])
    for (const s of changes) expect(s.searchApresBascule).not.toBe(s.search)
  })

  it('les noms de scénario sont uniques par monde (les écarts s’y réfèrent)', () => {
    expect(new Set(CORPUS_TERRITOIRE.map((s) => s.nom)).size).toBe(CORPUS_TERRITOIRE.length)
    expect(new Set(CORPUS_FICHE.map((s) => s.nom)).size).toBe(CORPUS_FICHE.length)
  })
})

// ─── Propriété (2) : un ancien lien rouvre l'affichage d'avant ───────────────

/** Les clés d'un `search` historique, dans l'ordre du lien. */
const clesDuLien = (search: string): string[] => new URLSearchParams(search).get('stats')?.split(',') ?? []

/** Mode sommaire (deux ordres) et mode page sur une racine plate : tous replient globalement (AC2, AC3). */
const MODES_SANS_SECTION: readonly ModeAffichage[] = [
  { titres: 'sommaire', ordre: 'visiteur' },
  { titres: 'sommaire', ordre: 'admin' },
  { titres: 'page', ordre: 'admin' },
  { titres: 'page', ordre: 'visiteur' },
]

const LARGEURS_TERRITOIRE = new Map(STATS_REGISTRY.map((s) => [s.key, s.width] as const))
const RACINE_TERRITOIRE: readonly Bloc[] = STATS_REGISTRY.map((s) => ({ type: 'stat', cle: s.key }))
const racineFiche = (contexte: 'espece' | 'taxon'): readonly Bloc[] =>
  ficheRenderableVisus(contexte, {}, []).map((cle) => ({ type: 'stat', cle }))

function ecartDe(monde: 'territoire' | 'fiche', scenario: string) {
  return ECARTS_ACCEPTES.find((e) => e.monde === monde && e.scenario === scenario)
}

describe('corpus ?stats=, propriété (2) : ordonnerPourAffichage, sans section, rend l’ordre du lien', () => {
  it.each(CORPUS_TERRITOIRE.map((s) => [s.nom, s] as const))('territoire : %s', (nom, scenario) => {
    const lien = clesDuLien(scenario.search)
    const attendu = ecartDe('territoire', nom)?.affiche ?? lien
    for (const mode of MODES_SANS_SECTION) {
      const groupes = ordonnerPourAffichage(lien, RACINE_TERRITOIRE, mode, (k) => LARGEURS_TERRITOIRE.get(k))
      expect(groupes).toHaveLength(1)
      expect(groupes[0].cles).toEqual(attendu)
    }
  })

  it.each(CORPUS_FICHE.map((s) => [s.nom, s] as const))('fiche : %s', (nom, scenario) => {
    const lien = clesDuLien(scenario.search)
    const attendu = ecartDe('fiche', nom)?.affiche ?? lien
    for (const mode of MODES_SANS_SECTION) {
      const groupes = ordonnerPourAffichage(lien, racineFiche(scenario.contexte), mode, ficheStatWidth)
      expect(groupes).toHaveLength(1)
      expect(groupes[0].cles).toEqual(attendu)
    }
  })

  it('chaque écart accepté nomme un scénario du corpus, permute son lien, et le change vraiment', () => {
    for (const e of ECARTS_ACCEPTES) {
      const corpus: readonly { nom: string; search: string }[] = e.monde === 'territoire' ? CORPUS_TERRITOIRE : CORPUS_FICHE
      const scenario = corpus.find((s) => s.nom === e.scenario)
      expect(scenario, e.scenario).toBeDefined()
      const lien = clesDuLien(scenario!.search)
      expect([...e.affiche].sort()).toEqual([...lien].sort())
      expect(e.affiche).not.toEqual(lien)
    }
  })
})

// ─── Propriété (1) : la même URL dans tous les modes (story 11b, AC5) ────────

/** Un layout à deux sections et une racine : le mode page y découperait en trois groupes. */
const BLOCS_TERRITOIRE: readonly Bloc[] = [
  { type: 'stat', cle: 'kpiCards' },
  { type: 'section', id: 'sec-taxonomie', titre: 'Taxonomie', blocs: ['groupes', 'topEspeces', 'sunburstTaxo', 'accumulationCurve'].map((cle) => ({ type: 'stat', cle })) },
  { type: 'section', id: 'sec-temps', titre: 'Temps', blocs: ['phenologie', 'effortRichesse', 'listesRouges', 'richesseAnnuelle'].map((cle) => ({ type: 'stat', cle })) },
]
const BLOCS_FICHE: readonly Bloc[] = [
  { type: 'section', id: 'sec-temps', titre: 'Temps', blocs: ['fiche.kpi', 'phenologie', 'radialBarPheno', 'calendarObs'].map((cle) => ({ type: 'stat', cle })) },
  { type: 'section', id: 'sec-carte', titre: 'Carte', blocs: ['fiche.map', 'groupes', 'fiche.statutsDetail'].map((cle) => ({ type: 'stat', cle })) },
]

/** Les quatre combinaisons du territoire, les deux de la fiche (son ordre est toujours `'admin'`). */
const MODES_TERRITOIRE: readonly ModeAffichage[] = [
  { titres: 'sommaire', ordre: 'visiteur' },
  { titres: 'sommaire', ordre: 'admin' },
  { titres: 'page', ordre: 'visiteur' },
  { titres: 'page', ordre: 'admin' },
]
const MODES_FICHE: readonly ModeAffichage[] = [
  { titres: 'sommaire', ordre: 'admin' },
  { titres: 'page', ordre: 'admin' },
]

describe('corpus ?stats=, propriété (1) : une suite de gestes, la même URL dans tous les modes', () => {
  beforeEach(() => {
    useAppStore.setState(ETAT_INITIAL, true)
  })

  it.each(CORPUS_TERRITOIRE.map((s) => [s.nom, s] as const))('territoire : %s', (_nom, scenario) => {
    const attendu = scenario.searchApresBascule ?? scenario.search
    for (const mode of MODES_TERRITOIRE) {
      useAppStore.setState(ETAT_INITIAL, true)
      const search = jouerTerritoire(scenario)
      const brut = [...useAppStore.getState().statsOrder]
      // L'affichage compose une vue, dans ce mode ; il n'écrit rien dans le store.
      composerAffichage({ statsOrder: brut, blocs: BLOCS_TERRITOIRE, mode, getWidth: largeurTerritoire })
      expect(useAppStore.getState().statsOrder).toEqual(brut)
      expect(search).toBe(attendu)
    }
  })

  it.each(CORPUS_FICHE.map((s) => [s.nom, s] as const))('fiche : %s', (_nom, scenario) => {
    const attendu = scenario.searchApresBascule ?? scenario.search
    for (const mode of MODES_FICHE) {
      const search = jouerFiche(scenario)
      composerAffichage({ statsOrder: clesDuLien(search), blocs: BLOCS_FICHE, mode, getWidth: largeurFiche })
      expect(search).toBe(attendu)
    }
  })

  it('?stats= porte l’ordre de clic brut, jamais l’ordre affiché (Q6-1)', () => {
    const scenario = CORPUS_TERRITOIRE.find((s) => s.nom === 'clics appariés par le store')!
    const search = jouerTerritoire(scenario)
    const [groupe] = composerAffichage({
      statsOrder: useAppStore.getState().statsOrder,
      blocs: [],
      mode: { titres: 'sommaire', ordre: 'visiteur' },
      getWidth: largeurTerritoire,
    }).groupes
    // Ce que le visiteur voit : la paire de `half`, puis le `full`.
    expect(groupe.cles).toEqual(['groupes', 'topEspeces', 'accumulationCurve'])
    // Ce que le lien porte : l'ordre des clics.
    expect(clesDuLien(search)).toEqual(['groupes', 'accumulationCurve', 'topEspeces'])
  })
})
