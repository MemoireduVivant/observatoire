// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-13-retours-2026-10-29` (retours du 2026-10-30) : la visite précharge les
 * données de la page où elle va, avec les chargeurs de cette page (mêmes adresses, donc le cache du
 * navigateur les sert à l'arrivée).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const appels = vi.hoisted(() => ({ liste: [] as string[], enVol: 0, maxEnVol: 0 }))
function charger(nom: string) {
  return async (...args: unknown[]) => {
    appels.liste.push(`${nom}(${args.filter((a) => typeof a === 'string').join(',')})`)
    appels.enVol++
    appels.maxEnVol = Math.max(appels.maxEnVol, appels.enVol)
    await new Promise((r) => setTimeout(r, 5))
    appels.enVol--
    if (nom === 'pheno') throw new Error('réseau')
    return []
  }
}
vi.mock('@/utils/csvLoader', () => ({
  loadTerritoireSynthese: charger('synthese'),
  loadTerritoireTaxonomie: charger('taxonomie'),
  loadTerritoirePheno: charger('pheno'),
  loadTerritoireStatuts: charger('statuts'),
  loadTerritoireStats: charger('stats'),
}))

import { prechargerDonnees, reinitialiserPrechargements } from '../prechargement'

beforeEach(() => {
  appels.liste = []
  appels.enVol = 0
  appels.maxEnVol = 0
  reinitialiserPrechargements()
})

describe('visites · prechargerDonnees', () => {
  it('territoire : les cinq données de la page, par les chargeurs de la page, deux à la fois au plus', async () => {
    await prechargerDonnees({ type: 'territoire', typeZone: 'pnr', code: 'PNR_X' })
    expect([...appels.liste].sort()).toEqual([
      'pheno(pnr,PNR_X)',
      'stats(pnr)',
      'statuts(pnr,PNR_X)',
      'synthese(pnr,PNR_X)',
      'taxonomie(pnr,PNR_X)',
    ])
    // Les plus lentes d'abord.
    expect(appels.liste.slice(0, 2).sort()).toEqual(['synthese(pnr,PNR_X)', 'taxonomie(pnr,PNR_X)'])
    expect(appels.maxEnVol).toBeLessThanOrEqual(2)
  })

  it('une seule fois par territoire et par page ; une erreur est tue', async () => {
    await prechargerDonnees({ type: 'territoire', typeZone: 'pnr', code: 'PNR_X' })
    await prechargerDonnees({ type: 'territoire', typeZone: 'pnr', code: 'PNR_X' })
    expect(appels.liste).toHaveLength(5)
  })
})
