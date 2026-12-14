// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les quatre stats qui n'avaient pas de tableau (story `backlog-vue-tableau-5`, AC4) : Fraîcheur des
 * connaissances, Accumulation d'espèces, Effort vs Richesse (constructeurs partagés avec le
 * graphique) et Calendrier (table projetée depuis les props que le conteneur publie, D5-3).
 */
import { describe, it, expect } from 'vitest'
import { construireFraicheur } from '../fraicheur'
import { construireAccumulation } from '../accumulation'
import { construireEffortRichesse } from '../effortRichesse'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import type { SyntheseInsee } from '@/types'
import { CATALOGUE_CAPTURE } from './fixtureCapture'
import { commune, filtres, obs } from './fixturesTerritoire'

const en = (an: number, o: SyntheseInsee): SyntheseInsee => ({ ...o, 'An Obs': an })
const OBS = LIBELLE_MESURE.nb_obs
const ESP = LIBELLE_MESURE.nb_especes

const OBSERVATIONS: SyntheseInsee[] = [
  en(2010, obs('3311', 40, '3311')),
  en(2024, obs('3312', 6, '3311')),
  en(2020, obs('3300', 3, null)),
  en(2020, obs('3120', 25, '3120')),
  en(2026, obs('4659', 90, '4659')),
  en(2024, obs('60636', 2, '60636')),
  en(2010, obs('99999', 500, '99999')),
]
const COMMUNE = commune(OBSERVATIONS)
const stat = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!

describe('Fraîcheur des connaissances', () => {
  it('quatre cohortes d’espèces comptables ; les filtres d’années ne découpent pas l’entonnoir', () => {
    const attendu = { total_historique: 4, depuis_10_ans: 4, depuis_5_ans: 3, cette_annee: 1 }
    expect(construireFraicheur(OBSERVATIONS, CATALOGUE_CAPTURE, filtres(), 2026)).toEqual(attendu)
    expect(construireFraicheur(OBSERVATIONS, CATALOGUE_CAPTURE, filtres({ anneeDebut: 2024, selectedAnnee: 2020 }), 2026)).toEqual(attendu)
  })

  it('table : [Période, Nb d’espèces], une ligne par étage', () => {
    const t = stat('funnelFraicheur').dataExtractor!(COMMUNE, CATALOGUE_CAPTURE, filtres())
    expect(t.headers).toEqual(['Période', ESP])
    expect(t.rows.map((r) => r[0])).toEqual(['Total historique', 'Depuis 10 ans', 'Depuis 5 ans', 'Cette année'])
    expect(t.rows[0][1]).toBe(4)
  })

  it('aucune observation : rien à dessiner', () => {
    expect(construireFraicheur([], CATALOGUE_CAPTURE, filtres(), 2026)).toBeNull()
  })
})

describe('Accumulation d’espèces', () => {
  it('cumul des premières observations par espèce comptable ; selectedAnnee surligne seulement', () => {
    const a = construireAccumulation(OBSERVATIONS, CATALOGUE_CAPTURE, filtres())
    expect(a!.data.map((p) => [p.x, p.y])).toEqual([[2010, 1], [2020, 2], [2024, 3], [2026, 4]])
    expect(construireAccumulation(OBSERVATIONS, CATALOGUE_CAPTURE, filtres({ selectedAnnee: 2024 }))).toEqual(a)
  })

  it('table : [Année, Nb cumulé d’espèces], une ligne par point', () => {
    const t = stat('accumulationCurve').dataExtractor!(COMMUNE, CATALOGUE_CAPTURE, filtres())
    expect(t.headers).toEqual(['Année', LIBELLE_MESURE.nb_especes_cumule])
    expect(t.rows).toEqual([[2010, 1], [2020, 2], [2024, 3], [2026, 4]])
  })
})

describe('Effort vs Richesse', () => {
  it('deux séries brutes, espèces puis observations', () => {
    const s = construireEffortRichesse(OBSERVATIONS, CATALOGUE_CAPTURE, filtres())
    expect(s.map((x) => x.id)).toEqual(['Espèces', 'Observations'])
    expect(s[0].data).toEqual([{ an_obs: 2010, value: 1 }, { an_obs: 2020, value: 1 }, { an_obs: 2024, value: 2 }, { an_obs: 2026, value: 1 }])
    expect(s[1].data.map((p) => p.value)).toEqual([40, 28, 8, 90])
  })

  it('table : [Année, Nb d’espèces, Nb d’observations], les en-têtes nommés par les séries', () => {
    const t = stat('effortRichesse').dataExtractor!(COMMUNE, CATALOGUE_CAPTURE, filtres())
    expect(t.headers).toEqual(['Année', ESP, OBS])
    expect(t.rows).toEqual([[2010, 1, 40], [2020, 1, 28], [2024, 2, 8], [2026, 1, 90]])
  })
})

describe('Calendrier (D5-3) : table projetée depuis les props publiées par le conteneur', () => {
  const calendrier = stat('calendarObs')

  it('descripteur projeté, source props, jamais dans le PDF', () => {
    expect(calendrier.table).toMatchObject({ mode: 'projetee', source: 'props' })
    expect(calendrier.exportProfile?.pdfLayout).not.toBe('viz+table')
  })

  it('les jours affichés, dans l’ordre ; la mesure suit la bascule observations / espèces', () => {
    const data = [{ day: '2024-05-02', value: 3 }, { day: '2024-05-01', value: 7 }]
    const obsT = calendrier.dataExtractor!(COMMUNE, CATALOGUE_CAPTURE, filtres(), { props: { data, metric: 'obs' } })
    expect(obsT.headers).toEqual(['Jour', OBS])
    expect(obsT.rows).toEqual([['2024-05-01', 7], ['2024-05-02', 3]])
    const espT = calendrier.dataExtractor!(COMMUNE, CATALOGUE_CAPTURE, filtres(), { props: { data, metric: 'especes' } })
    expect(espT.headers).toEqual(['Jour', ESP])
  })

  it('rien de publié (chargement, PDF) : une table vide', () => {
    expect(calendrier.dataExtractor!(COMMUNE, CATALOGUE_CAPTURE, filtres()).rows).toEqual([])
  })
})
