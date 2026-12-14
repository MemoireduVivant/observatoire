// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `construirePhenologie`, `construireRosePheno`, `construireHeatmapGroupeMois` (story
 * `backlog-vue-tableau-5`, D5-1, AC1 à AC3) : la phénologie du territoire, partagée par les
 * graphiques et leur Vue tableau.
 */
import { describe, it, expect } from 'vitest'
import { construirePhenologie, construireRosePheno } from '../phenologie'
import { construireHeatmapGroupeMois } from '../heatmapGroupeMois'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import { MOIS_COURTS, MOIS_LONGS } from '@/lib/moisLibelles'
import type { SyntheseInsee } from '@/types'
import { CATALOGUE_CAPTURE, FILTRES_CAPTURE } from './fixtureCapture'
import { commune, filtres, obs } from './fixturesTerritoire'

const OBS = LIBELLE_MESURE.nb_obs
const au = (mois: number, o: SyntheseInsee): SyntheseInsee => ({ ...o, 'Mois Obs': mois })

const OBSERVATIONS: SyntheseInsee[] = [
  au(4, obs('3311', 40, '3311')),
  au(5, obs('3312', 6, '3311')),
  au(4, obs('3120', 25, '3120')),
  au(1, obs('4659', 90, '4659')),
  au(5, obs('60636', 2, '60636')),
  au(3, obs('69772', 12, '69772')),
  au(6, obs('65080', 8, '65080')),
  au(4, obs('99999', 500, '99999')),
  obs('67361', 4, '67361'), // sans mois : ni point ni tuile
]
const COMMUNE = commune(OBSERVATIONS)
const extracteur = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!.dataExtractor!

describe('construirePhenologie (AC1)', () => {
  it('applique les filtres taxonomiques ; douze mois en toutes lettres', () => {
    const { data } = construirePhenologie(OBSERVATIONS, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(data).toHaveLength(1)
    expect(data[0].data.map((d) => d.x)).toEqual([...MOIS_LONGS])
    // CR + Chordés : l'insecte (juin) et Emberiza (LC, janvier) sont écartés.
    expect(data[0].data.map((d) => d.y)).toEqual([0, 0, 12, 65, 8, 0, 0, 0, 0, 0, 0, 0])
  })

  it('selectedMois est un surlignage : aucun mois retiré', () => {
    const avec = construirePhenologie(OBSERVATIONS, CATALOGUE_CAPTURE, filtres({ ...FILTRES_CAPTURE, selectedMois: 4 }))
    expect(avec.data).toEqual(construirePhenologie(OBSERVATIONS, CATALOGUE_CAPTURE, FILTRES_CAPTURE).data)
  })
})

describe('construireRosePheno', () => {
  it('mois courts (la présentation retrouve le mois par ce libellé), mêmes valeurs que la courbe', () => {
    const rose = construireRosePheno(OBSERVATIONS, CATALOGUE_CAPTURE, FILTRES_CAPTURE)!
    expect(rose[0].data.map((d) => d.x)).toEqual([...MOIS_COURTS])
    expect(rose[0].data.map((d) => d.y)).toEqual(construirePhenologie(OBSERVATIONS, CATALOGUE_CAPTURE, FILTRES_CAPTURE).data[0].data.map((d) => d.y))
  })

  it('aucune observation : rien à dessiner', () => {
    expect(construireRosePheno(OBSERVATIONS, CATALOGUE_CAPTURE, filtres({ selectedGroupe: 'Plantes' }))).toBeNull()
  })
})

describe('construireHeatmapGroupeMois', () => {
  it('le niveau du graphique (sous-groupes de Chordés), rawY brut, ancêtres par ligne', () => {
    const h = construireHeatmapGroupeMois(OBSERVATIONS, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(h.niveau.champ).toBe('group2')
    expect(h.rows.map((r) => r.id)).toEqual(['Oiseaux', 'Poissons', 'Mammifères'])
    expect(h.rows[0].data[3]).toEqual({ x: 'Avril', y: Math.log1p(65), rawY: 65 })
    expect(h.ancetres.Oiseaux).toEqual([{ libelle: 'Groupe', valeur: 'Chordés' }])
  })
})

describe('Vue tableau de la phénologie = graphique (AC2, AC3)', () => {
  it('Phénologie et Rose : [N° du mois, Mois, Nb d’observations], douze lignes chronologiques, les mêmes', () => {
    const pheno = extracteur('phenologie')(COMMUNE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    const rose = extracteur('radialBarPheno')(COMMUNE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(pheno.headers).toEqual(['N° du mois', 'Mois', OBS])
    expect(pheno.rows.map((r) => r[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(pheno.rows[3]).toEqual([4, 'Avril', 65])
    expect(rose).toEqual(pheno)
  })

  it('Heatmap : [ancêtres, niveau, N° du mois, Mois, Nb d’observations], une ligne par tuile non nulle (rawY)', () => {
    const t = extracteur('heatmapGroupe')(COMMUNE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(t.headers).toEqual(['Groupe', 'Sous-groupe', 'N° du mois', 'Mois', OBS])
    expect(t.rows).toEqual([
      ['Chordés', 'Oiseaux', 4, 'Avril', 65],
      ['Chordés', 'Oiseaux', 5, 'Mai', 6],
      ['Chordés', 'Poissons', 3, 'Mars', 12],
      ['Chordés', 'Mammifères', 5, 'Mai', 2],
    ])
  })

  it('conservation : somme de la table = somme des props, dans plusieurs états', () => {
    for (const f of [filtres(), FILTRES_CAPTURE, filtres({ selectedGroup2: 'Oiseaux' }), filtres({ selectedMois: 4 })]) {
      const somme = (t: { headers: string[]; rows: (string | number)[][] }) => t.rows.reduce((a, r) => a + Number(r[t.headers.length - 1]), 0)
      const pheno = construirePhenologie(OBSERVATIONS, CATALOGUE_CAPTURE, f).data[0].data.reduce((a, d) => a + d.y, 0)
      expect(somme(extracteur('phenologie')(COMMUNE, CATALOGUE_CAPTURE, f))).toBe(pheno)
      const h = construireHeatmapGroupeMois(OBSERVATIONS, CATALOGUE_CAPTURE, f)
      const tuiles = h.rows.flatMap((r) => r.data.filter((d) => d.rawY > 0))
      const t = extracteur('heatmapGroupe')(COMMUNE, CATALOGUE_CAPTURE, f)
      expect(t.rows).toHaveLength(tuiles.length)
      expect(somme(t)).toBe(tuiles.reduce((a, d) => a + d.rawY, 0))
    }
  })
})
