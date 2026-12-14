// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `construirePieGroupes` (story `backlog-vue-tableau-4`, D4-1, D4-3, AC3) : les secteurs de
 * « Répartition groupes (Pie) » au niveau affiché, et une Vue tableau qui plie « Autres » comme le
 * graphique.
 */
import { describe, it, expect } from 'vitest'
import { construirePieGroupes } from '../pieGroupes'
import { STATS_REGISTRY, tableOuvrable } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import { regrouperAutres, SEUIL_AUTRES } from '@/lib/charts/regroupementAutres'
import { CATALOGUE_CAPTURE, COMMUNE_CAPTURE, FILTRES_CAPTURE, OBSERVATIONS_CAPTURE } from './fixtureCapture'
import { filtres } from './fixturesTerritoire'

const OBS = LIBELLE_MESURE.nb_obs
const PART = LIBELLE_MESURE.part_pct
const stat = STATS_REGISTRY.find((s) => s.key === 'pieGroupes')!

describe('construirePieGroupes', () => {
  it('capture « Chordés » : les sous-groupes, sans fratrie, ancêtres portés', () => {
    const { niveau, secteurs } = construirePieGroupes(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(niveau.champ).toBe('group2')
    expect(secteurs.map((s) => [s.id, s.value])).toEqual([['Oiseaux', 74], ['Poissons', 16], ['Mammifères', 2], ['Amphibiens', 1]])
    for (const s of secteurs) expect(s.ancetres).toEqual([{ libelle: 'Groupe', valeur: 'Chordés' }])
  })
})

describe('Vue tableau de « pieGroupes » (AC3)', () => {
  it('a un tableau : descripteur projeté et extracteur', () => {
    expect(tableOuvrable(stat.table)).toBe(true)
    expect(stat.dataExtractor).toBeTypeOf('function')
  })

  it('une ligne « Autres » quand le graphique en dessine une, la part sur le total dessiné', () => {
    const t = stat.dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, filtres({ selectedGroupe: 'Chordés' }))
    expect(t.headers).toEqual(['Groupe', 'Sous-groupe', OBS, PART])
    expect(t.rows).toEqual([
      ['Chordés', 'Oiseaux', 164, 89.6],
      ['Chordés', 'Poissons', 16, 8.7],
      ['Chordés', 'Autres', 3, 1.6],
    ])
  })

  it('conservation : une ligne par secteur dessiné, même somme', () => {
    for (const f of [filtres(), FILTRES_CAPTURE, filtres({ selectedGroupe: 'Chordés' })]) {
      const { secteurs } = construirePieGroupes(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, f)
      const dessines = regrouperAutres(secteurs, SEUIL_AUTRES)
      const t = stat.dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, f)
      const iObs = t.headers.indexOf(OBS)
      expect(t.rows.length).toBe(dessines.length)
      expect(t.rows.reduce((s, r) => s + Number(r[iObs]), 0)).toBe(dessines.reduce((s, d) => s + d.value, 0))
    }
  })
})
