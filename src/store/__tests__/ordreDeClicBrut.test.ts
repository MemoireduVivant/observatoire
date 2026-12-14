// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le store ne replie jamais, l'affichage replie (story `backlog-sommaire-11b-affichage-replie-store-brut`,
 * AC2, R6-5).
 *
 * `statsOrder` est l'ordre de clic brut sur le territoire, l'ordre admin non replié des stats visibles
 * sur la fiche (le tri par rang admin de la story 18-14 est gardé, Q1 de la story 6). Chaque attente
 * est un littéral écrit depuis les gestes : une mutation qui réintroduit `insertStatIntoOrder` (ou
 * `ficheFaceToFacePack`) dans un chemin d'écriture du store remonte un `half` et fait rougir le cas.
 *
 * Largeurs utilisées : territoire `groupes`, `topEspeces`, `phenologie` en `half`,
 * `accumulationCurve`, `kpiCards`, `listeEspeces`, `cartePointages` en `full` ; fiche `phenologie`,
 * `radialBarPheno`, `groupes` en `half`, `fiche.kpi`, `fiche.map`, `observationsAnnuelles`,
 * `richesseAnnuelle`, `fiche.especes` en `full`.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store/useAppStore'
import { createFicheStore } from '@/store/ficheStore'
import type { StatsKeys } from '@/lib/statsRegistry'
import { ficheComposeStatsOrder, ficheOrderVisibleStats, seedFicheVisibilityAdmin } from '@/lib/visu/ficheVisibility'

const ETAT_INITIAL = useAppStore.getState()

describe('territoire : statsOrder garde l’ordre de clic brut', () => {
  beforeEach(() => {
    useAppStore.setState(ETAT_INITIAL, true)
    useAppStore.getState().clearAllStats()
  })

  const ordre = () => useAppStore.getState().statsOrder

  it('toggleStatVisibility ajoute en fin : un half cliqué après un full ne remonte pas', () => {
    const { toggleStatVisibility } = useAppStore.getState()
    toggleStatVisibility('groupes')
    toggleStatVisibility('accumulationCurve')
    toggleStatVisibility('topEspeces')
    expect(ordre()).toEqual(['groupes', 'accumulationCurve', 'topEspeces'])
  })

  it('setStatVisibility ajoute en fin, sans doublon', () => {
    const { setStatVisibility } = useAppStore.getState()
    setStatVisibility('groupes', true)
    setStatVisibility('accumulationCurve', true)
    setStatVisibility('topEspeces', true)
    setStatVisibility('groupes', true)
    expect(ordre()).toEqual(['groupes', 'accumulationCurve', 'topEspeces'])
  })

  it('scène du retrait (AC3) : clics H1, H2, F, H3, retrait de H2', () => {
    const { toggleStatVisibility } = useAppStore.getState()
    for (const cle of ['groupes', 'phenologie', 'accumulationCurve', 'topEspeces', 'phenologie'] as StatsKeys[]) {
      toggleStatVisibility(cle)
    }
    expect(ordre()).toEqual(['groupes', 'accumulationCurve', 'topEspeces'])
  })

  it('un half éteint puis rallumé repart en fin', () => {
    const { toggleStatVisibility } = useAppStore.getState()
    for (const cle of ['groupes', 'accumulationCurve', 'phenologie', 'groupes', 'groupes'] as StatsKeys[]) {
      toggleStatVisibility(cle)
    }
    expect(ordre()).toEqual(['accumulationCurve', 'phenologie', 'groupes'])
  })
})

describe('fiche : statsOrder garde l’ordre admin, non replié', () => {
  /** Un ordre admin qui pose un `full` entre deux `half` : le repli les rapprocherait. */
  const ORDRE_ADMIN = ['phenologie', 'fiche.kpi', 'radialBarPheno']

  it('graine : l’ordre admin tel quel', () => {
    expect(seedFicheVisibilityAdmin('taxon', {}, ORDRE_ADMIN).statsOrder).toEqual([
      'phenologie', 'fiche.kpi', 'radialBarPheno', 'observationsAnnuelles', 'richesseAnnuelle', 'fiche.map', 'fiche.especes',
    ])
  })

  it('activation (reorderStats du Provider) : tri par rang admin, sans repli', () => {
    const store = createFicheStore({
      ...seedFicheVisibilityAdmin('taxon', {}, []),
      reorderStats: (keys: string[]) => ficheOrderVisibleStats('taxon', {}, [], keys, null),
    })
    store.getState().toggleStat('phenologie')
    store.getState().toggleStat('groupes')
    // `groupes` (rang 17) reste derrière `fiche.map` (rang 16), il ne remonte pas à côté de
    // `radialBarPheno`, l'orphelin que le retrait de `phenologie` a laissé.
    expect(store.getState().statsOrder).toEqual([
      'fiche.kpi', 'radialBarPheno', 'observationsAnnuelles', 'richesseAnnuelle', 'fiche.map', 'groupes', 'fiche.especes',
    ])
  })

  it('ficheOrderVisibleStats : tri par rang admin, dédoublonné, sans repli', () => {
    expect(ficheOrderVisibleStats('taxon', {}, ORDRE_ADMIN, ['radialBarPheno', 'fiche.kpi', 'phenologie', 'fiche.kpi'], null)).toEqual([
      'phenologie', 'fiche.kpi', 'radialBarPheno',
    ])
  })

  it('recomposition taxon (cubes arrivés) : l’ordre admin, sans repli', () => {
    const cube = { statutsEspeces: [], structureEspeces: [], structureSaison: [] }
    expect(ficheComposeStatsOrder('taxon', {}, ORDRE_ADMIN, cube)).toEqual([
      'phenologie', 'fiche.kpi', 'radialBarPheno', 'observationsAnnuelles', 'richesseAnnuelle', 'fiche.map', 'fiche.especes',
    ])
  })

  it('repli de secours (store nu, sans reorderStats) : ajout en fin, sans doublon', () => {
    const store = createFicheStore()
    store.getState().toggleStat('phenologie')
    store.getState().toggleStat('fiche.kpi')
    store.getState().toggleStat('radialBarPheno')
    expect(store.getState().statsOrder).toEqual(['phenologie', 'fiche.kpi', 'radialBarPheno'])
  })
})

describe('territoire : un lien `?stats=` avec doublons', () => {
  it('ne garde chaque graphique qu’une fois, dans l’ordre de première apparition', () => {
    useAppStore.setState(ETAT_INITIAL, true)
    useAppStore.getState().setStatsFromURL(['groupes', 'topEspeces', 'groupes'] as StatsKeys[])
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'topEspeces'])
  })
})
