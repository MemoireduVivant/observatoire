// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-10-bascule-lecteurs-fiches`, AC5 : le store et le sommaire des fiches sont
 * inchangés par la bascule. Pour le même `?stats=` restauré et les mêmes gestes, le seed et
 * `reorderStats` rendent le même `statsOrder`, le lien partagé le même `search` (octet pour octet),
 * et le catalogue du sommaire la même liste.
 *
 * Les valeurs attendues (`fixtures/ordreFicheAvantBascule.json`) ont été relevées le 2026-10-18 sur
 * le code d'AVANT la bascule (`2d461a65`, lecture directe de `visu_config.order.fiche`), en jouant
 * le corpus `?stats=` des fiches (`CORPUS_FICHE`) avec la `visu_config` réelle de bas-biodivhdf.
 * Jamais recalculées ici.
 */
import { describe, it, expect } from 'vitest'
import { createFicheStore } from '../ficheStore'
import { EMPTY_FICHE_FILTERS } from '@/lib/fiches/filterEngine'
import { buildFicheRestoreOptions, serializeFicheShareState } from '@/lib/fiches/ficheShareState'
import { ficheGetAdminOrder, ficheOrderVisibleStats, seedFicheVisibilityAdmin } from '@/lib/visu/ficheVisibility'
import { CORPUS_FICHE, type ScenarioFiche } from '@/lib/charts/__tests__/fixtures/corpusStatsUrl'
import { VISU_CONFIG_BAS_BIODIVHDF_2026_10_18 as BAS } from '@/test/visuConfigBasBiodivhdf'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'
import AVANT from './fixtures/ordreFicheAvantBascule.json'

// Comme la page sans ligne `layout_config` : le monde `espece` dérivé, aplati une fois.
const ORDRE = ordreHistoriqueFiche(BAS)

/** Construit le store comme `FicheStoreProvider` (seed, `reorderStats`, restauration), joue les gestes. */
function jouer(scenario: ScenarioFiche) {
  const { contexte } = scenario
  const rang = contexte === 'taxon' ? ('famille' as const) : null
  const restore = scenario.restauration ? buildFicheRestoreOptions(scenario.restauration, contexte) : {}
  const store = createFicheStore({
    ...seedFicheVisibilityAdmin(contexte, BAS, ORDRE, rang),
    reorderStats: (keys: string[]) => ficheOrderVisibleStats(contexte, BAS, ORDRE, keys, rang),
    ...restore,
  })
  for (const g of scenario.gestes) {
    if (g.geste === 'toggle') store.getState().toggleStat(g.cle)
    else if (g.geste === 'effacer') store.getState().clearStats()
    else if (g.geste === 'composer') store.getState().composeStats([...g.cles])
  }
  const { statsDirty, statsOrder } = store.getState()
  const params = serializeFicheShareState(EMPTY_FICHE_FILTERS, statsDirty ? statsOrder : undefined)
  return { statsOrder, search: new URL(`http://localhost/espece/1?${params.toString()}`).search }
}

/**
 * Story `backlog-sommaire-11b` (C3) : le store ne replie plus. Sur ce relevé, un seul scénario en
 * dépendait : après le retrait de `phenologie`, l'ajout de `groupes` faisait re-replier toute la
 * liste, et `decouvertesAnnuelles` (half) remontait combler `radialBarPheno`, orphelin. Il reste
 * désormais à son rang admin (derrière `effortRichesse`), l'affichage apparie. Littéral écrit depuis
 * l'ordre admin de bas-biodivhdf ; le relevé d'avant la bascule n'est pas réécrit.
 */
const APRES_11B: Partial<Record<string, { statsOrder: string[]; search: string }>> = {
  'taxon, retrait d’un half puis ajout d’un autre': {
    statsOrder: [
      'fiche.kpi', 'fiche.especes', 'radialBarPheno', 'fiche.accumulationObs', 'observationsAnnuelles', 'richesseAnnuelle',
      'calendarObs', 'fiche.map', 'effortRichesse', 'decouvertesAnnuelles', 'funnelFraicheur', 'groupes',
    ],
    search: '?stats=fiche.kpi%2Cfiche.especes%2CradialBarPheno%2Cfiche.accumulationObs%2CobservationsAnnuelles%2CrichesseAnnuelle%2CcalendarObs%2Cfiche.map%2CeffortRichesse%2CdecouvertesAnnuelles%2CfunnelFraicheur%2Cgroupes',
  },
}

describe('AC5, store et sommaire des fiches inchangés (visu_config de bas-biodivhdf)', () => {
  it('le relevé couvre tout le corpus', () => {
    expect(Object.keys(AVANT.out).sort()).toEqual(CORPUS_FICHE.map((s) => s.nom).sort())
  })

  it.each(CORPUS_FICHE.map((s) => [s.nom, s] as const))('%s : même statsOrder, même `?stats=`', (nom, scenario) => {
    expect(jouer(scenario)).toEqual(APRES_11B[nom] ?? AVANT.out[nom as keyof typeof AVANT.out])
  })

  it('story 11b : chaque exception nomme un scénario du relevé et le change vraiment, par permutation', () => {
    for (const [nom, apres] of Object.entries(APRES_11B)) {
      const avant = AVANT.out[nom as keyof typeof AVANT.out]
      expect(avant, nom).toBeDefined()
      expect(apres!.statsOrder).not.toEqual(avant.statsOrder)
      expect([...apres!.statsOrder].sort()).toEqual([...avant.statsOrder].sort())
    }
  })

  it('le catalogue du sommaire rend la même liste', () => {
    expect(ficheGetAdminOrder('espece', BAS, ORDRE, null)).toEqual(AVANT.sommaire.espece)
    expect(ficheGetAdminOrder('taxon', BAS, ORDRE, 'famille')).toEqual(AVANT.sommaire.taxon)
  })
})
