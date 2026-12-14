// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `construireDecouvertes` (story `backlog-vue-tableau-5`, D5-1, AC1 et AC2) : le Rythme de découverte
 * du territoire, partagé par le graphique et par sa Vue tableau.
 */
import { describe, it, expect } from 'vitest'
import { construireDecouvertes, DECOUVERTES_SERIE_KEY } from '../decouvertes'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import type { SyntheseInsee } from '@/types'
import { CATALOGUE_CAPTURE } from './fixtureCapture'
import { commune, filtres, obs } from './fixturesTerritoire'

const en = (an: number, o: SyntheseInsee): SyntheseInsee => ({ ...o, 'An Obs': an })

const OBSERVATIONS: SyntheseInsee[] = [
  en(2020, obs('3311', 40, '3311')),
  en(2022, obs('3312', 6, '3311')),
  en(2021, obs('3300', 3, null)),
  en(2020, obs('3120', 25, '3120')),
  en(2022, obs('3120', 2, '3120')),
  en(2022, obs('4659', 90, '4659')),
  en(2021, obs('60636', 2, '60636')),
  en(2022, obs('60636', 1, '60636')),
]
const extracteur = STATS_REGISTRY.find((s) => s.key === 'decouvertesAnnuelles')!.dataExtractor!

describe('construireDecouvertes (AC1)', () => {
  it('une espèce comptée l’année de sa première observation (INV-004 : sous-espèce repliée, genre exclu)', () => {
    expect(construireDecouvertes(OBSERVATIONS, CATALOGUE_CAPTURE, filtres())).toEqual([
      { année: '2020', [DECOUVERTES_SERIE_KEY]: 2 },
      { année: '2021', [DECOUVERTES_SERIE_KEY]: 1 },
      { année: '2022', [DECOUVERTES_SERIE_KEY]: 1 },
    ])
  })

  it('selectedAnnee = 2022 : la même première année qu’en l’absence de filtre (surlignage)', () => {
    expect(construireDecouvertes(OBSERVATIONS, CATALOGUE_CAPTURE, filtres({ selectedAnnee: 2022 })))
      .toEqual(construireDecouvertes(OBSERVATIONS, CATALOGUE_CAPTURE, filtres()))
  })
})

describe('Vue tableau du Rythme de découverte = graphique (AC2)', () => {
  it('[Année, Nb de nouvelles espèces], une ligne par barre, même somme', () => {
    const f = filtres({ selectedAnnee: 2022 })
    const t = extracteur(commune(OBSERVATIONS), CATALOGUE_CAPTURE, f)
    expect(t.headers).toEqual(['Année', LIBELLE_MESURE.nb_nouvelles_especes])
    expect(t.rows).toEqual([[2020, 2], [2021, 1], [2022, 1]])
  })
})
