// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `projeterTable` (story `backlog-vue-tableau-1`, AC1 et AC2) : le projecteur commun aux deux
 * mondes, par famille de présentation, sur le contrat de colonnes C1 à C9
 * (`docs/tables/contrat-vue-tableau.md`).
 *
 * Reprend chaque cas de l'ancien `buildFicheTableData.test.ts` (story 19-3) avec les attendus du
 * contrat : en-têtes nommés par la mesure ou la dimension, mois en toutes lettres précédés de leur
 * numéro, forme longue des matrices, « Non renseigné » pour une cellule vide.
 */
import { describe, it, expect } from 'vitest'
import {
  projeterTable,
  LIBELLE_MESURE,
  NON_RENSEIGNE,
  NOM_FRANCAIS,
  numeroMois,
  type ContexteTable,
} from '../projeterTable'
import { FICHE_TABLE_PRESENTATION_KINDS, COMPONENT_TO_PRESENTATION_KIND } from '../presentationKind'
import type { ChartTableData } from '@/utils/chartDataExport'

/** Échantillon de props minimal et FIDÈLE par famille (forme réelle des sites de montage). */
const SAMPLE: Record<string, unknown> = {
  bar: { data: [{ year: '2020', Observations: 5 }, { year: '2021', Observations: 8 }], keys: ['Observations'] },
  redListBar: { data: [{ id: 'VU', category: 'Vulnérable', value: 3 }] },
  topEspeces: { bars: [{ cdRef: 1, nomVern: 'Merle noir', nomValide: 'Turdus merula', groupe: 'Oiseaux', nbObs: 42 }] },
  line: { data: [{ id: 'Observations', data: [{ x: 'Janvier', y: 5 }, { x: 'Février', y: 2 }] }] },
  radialBar: { data: [{ id: 'Observations', data: [{ x: 'Jan', y: 5 }, { x: 'Fév', y: 2 }] }] },
  pie: { data: [{ id: 'Oiseaux', value: 10 }, { id: 'Plantes', value: 4 }] },
  waffle: { data: [{ id: 'Vulnérable', label: 'Vulnérable (3)', value: 3 }], total: 3 },
  funnel: { data: { total_historique: 100, depuis_10_ans: 50, depuis_5_ans: 20, cette_annee: 5 }, metricType: 'observations' },
  radar: {
    data: [{ axe: 'nb_obs', Turdidae: 80 }],
    keys: ['Turdidae'],
    rawValuesByKey: { Turdidae: { nb_obs: 1200 } },
    axisLabels: { nb_obs: 'Abondance\n(nb obs)' },
  },
  marimekko: {
    data: [{ id: 'Oiseaux', thickness: 4, CR: 1, LC: 3, NA: 0 }],
    categories: ['CR', 'LC', 'NA'],
  },
  parallel: {
    data: [{ id: 'Turdidae', nb_esp: 1, nb_obs: 0.5, _raw: { nb_esp: 3, nb_obs: 120 } }],
    axes: [{ champ: 'nb_esp', mesure: 'nb_especes' }, { champ: 'nb_obs', mesure: 'nb_obs' }],
  },
  heatmap: { rows: [{ id: 'Oiseaux', data: [{ x: 'Jan', y: 0.5, rawY: 12 }, { x: 'Fév', y: 0.2, rawY: 4 }] }] },
  swarm: { data: [{ id: 1, groupe: 'Oiseaux', nbObs: 30, nomValide: 'Turdus merula', nomVern: 'Merle noir' }] },
  scatter: { points: [{ id: 'Turdidae', richesse: 5, nbObs: 120, groupe: 'Oiseaux' }] },
  bump: { series: [{ id: 'Turdidae', data: [{ x: 2020, y: 1 }, { x: 2021, y: null }] }] },
  sankey: { nodes: [], links: [{ source: 'Oiseaux', target: 'VU', value: 4 }] },
  chord: { matrix: [[0, 2], [2, 0]], keys: ['Oiseaux', 'VU'] },
  network: {
    data: {
      nodes: [{ id: 'groupe:Oiseaux', libelle: 'Oiseaux', nbObs: 12, depth: 0 }, { id: 'Oiseaux||Turdidae', libelle: 'Turdidae', nbObs: 12, depth: 1 }],
      links: [{ source: 'groupe:Oiseaux', target: 'Oiseaux||Turdidae' }],
    },
  },
  treemap: { data: { id: 'Toutes les observations', _level: 'root', children: [{ id: 'Aves|root', _level: 'classe', value: 10, nbEspeces: 4 }] } },
  sunburst: { data: { id: 'root', children: [{ id: 'Aves', level: 'classe', value: 10, nbEspeces: 4 }] } },
  tree: { data: { name: 'Vivant', level: 0, children: [{ name: 'Aves', level: 3, value: 4 }] } },
  calendar: { journalier: [{ date_iso: '2020-01-01', nb_obs: 3 }, { date_iso: '2020-01-02', nb_obs: 1 }] },
}

const OBS = LIBELLE_MESURE.nb_obs
const ESP = LIBELLE_MESURE.nb_especes

/** Invariant transverse : toute cellule est string|number, jamais vide (C6). */
function assertWellFormed(result: ChartTableData | null) {
  expect(result).not.toBeNull()
  const r = result!
  expect(r.headers.length).toBeGreaterThan(0)
  expect(r.rows.length).toBeGreaterThan(0)
  for (const row of r.rows) {
    expect(row.length).toBe(r.headers.length)
    for (const cell of row) {
      expect(['string', 'number']).toContain(typeof cell)
      if (typeof cell === 'string') expect(cell.trim()).not.toBe('')
    }
  }
}

describe('LIBELLE_MESURE (D1-2)', () => {
  it('donne un en-tête avec son unité pour chaque mesure', () => {
    expect(LIBELLE_MESURE).toEqual({
      nb_obs: "Nb d'observations",
      nb_especes: "Nb d'espèces",
      part_pct: 'Part (%)',
      rang: 'Rang',
      nb_annees: "Nb d'années",
      nb_mois: 'Nb de mois',
      nb_statuts: 'Nb de statuts',
      taux_pct: 'Taux (%)',
      nb_nouvelles_especes: 'Nb de nouvelles espèces',
      nb_especes_cumule: "Nb cumulé d'espèces",
    })
  })
})

describe('numeroMois (C5) : lit MOIS_COURTS et MOIS_LONGS, n’en recopie aucune', () => {
  it('libellé long, libellé court ou nombre 1 à 12', () => {
    expect(numeroMois('Janvier')).toBe(1)
    expect(numeroMois('Jan')).toBe(1)
    expect(numeroMois('Août')).toBe(8)
    expect(numeroMois('Déc')).toBe(12)
    expect(numeroMois(3)).toBe(3)
  })
  it('hors mois ⇒ null', () => {
    expect(numeroMois('Oiseaux')).toBeNull()
    expect(numeroMois(13)).toBeNull()
    expect(numeroMois(2020)).toBeNull()
    expect(numeroMois(undefined)).toBeNull()
  })
})

describe('projeterTable : contrat par famille (AC1)', () => {
  it('bar mono-série : [Année, <mesure>], une ligne par barre, l’année en nombre (story 5)', () => {
    const r = projeterTable('bar', SAMPLE.bar, { mesure: 'nb_obs' })!
    expect(r.headers).toEqual(['Année', OBS])
    expect(r.rows).toEqual([[2020, 5], [2021, 8]])
  })

  it('bar mono-série : la mesure vient du contexte (Richesse ⇒ Nb d’espèces)', () => {
    const r = projeterTable('bar', { points: [{ année: '2020', 'Nouvelles espèces': 4 }] }, { mesure: 'nb_especes' })!
    expect(r.headers).toEqual(['Année', ESP])
    expect(r.rows).toEqual([[2020, 4]])
  })

  it('bar empilé : forme longue [Année, <dimension>, <mesure>], une ligne par segment non nul, ordre du graphique (C1, C8)', () => {
    const props = {
      data: [
        { year: '2020', Oiseaux: 3, Mammifères: 1 },
        { year: '2021', Oiseaux: 0, Mammifères: 2 },
      ],
      keys: ['Oiseaux', 'Mammifères'],
    }
    const r = projeterTable('bar', props, { mesure: 'nb_obs', dimension: 'Sous-groupe' })!
    expect(r.headers).toEqual(['Année', 'Sous-groupe', OBS])
    expect(r.rows).toEqual([
      [2020, 'Oiseaux', 3],
      [2020, 'Mammifères', 1],
      [2021, 'Mammifères', 2],
    ])
  })

  it('bar par niveau : les ancêtres de chaque série en tête, puis Année, la forme longue même à une série (story 5)', () => {
    const props = {
      data: [{ year: '2020', Carnivora: 2 }, { year: '2021', Carnivora: 0 }],
      keys: ['Carnivora'],
      ancetres: { Carnivora: [{ libelle: 'Groupe', valeur: 'Chordés' }, { libelle: 'Sous-groupe', valeur: 'Mammifères' }] },
    }
    const r = projeterTable('bar', props, { mesure: 'nb_obs', dimension: 'Ordre' })!
    // backlog-noms-fr-4 (C4) : la valeur supra garde son latin, « Nom français » la suit (C2).
    expect(r.headers).toEqual(['Groupe', 'Sous-groupe', 'Année', 'Ordre', NOM_FRANCAIS, OBS])
    expect(r.rows).toEqual([['Chordés', 'Mammifères', 2020, 'Carnivora', 'Carnivores', 2]])
  })

  it('bar par niveau : une série sans ancêtres porte « Non renseigné », les colonnes ne disparaissent pas', () => {
    const props = {
      data: [{ year: '2020', A: 1, B: 2 }],
      keys: ['A', 'B'],
      ancetres: { A: [], B: [{ libelle: 'Groupe', valeur: 'Chordés' }] },
    }
    const r = projeterTable('bar', props, { mesure: 'nb_obs', dimension: 'Sous-groupe' })!
    expect(r.headers).toEqual(['Groupe', 'Année', 'Sous-groupe', OBS])
    expect(r.rows).toEqual([[NON_RENSEIGNE, 2020, 'A', 1], ['Chordés', 2020, 'B', 2]])
  })

  it('line à x « Janvier » et radialBar à x « Jan » ⇒ mêmes lignes [1, Janvier, n] (C5)', () => {
    const ctx: ContexteTable = { mesure: 'nb_obs' }
    const line = projeterTable('line', SAMPLE.line, ctx)!
    const radial = projeterTable('radialBar', SAMPLE.radialBar, ctx)!
    expect(line.headers).toEqual(['N° du mois', 'Mois', OBS])
    expect(line.rows).toEqual([[1, 'Janvier', 5], [2, 'Février', 2]])
    expect(radial).toEqual(line)
  })

  it('line plat (accumulation) : [Année, <mesure>]', () => {
    const r = projeterTable('line', { data: [{ x: 2019, y: 3 }, { x: 2020, y: 7 }], serieId: 'Cumul' }, { mesure: 'nb_obs' })!
    expect(r.headers).toEqual(['Année', OBS])
    expect(r.rows).toEqual([[2019, 3], [2020, 7]])
  })

  it('line à séries de mesures (effort/richesse) : mesure dessinée puis annexes (C2)', () => {
    const r = projeterTable(
      'line',
      {
        series: [
          { id: 'Espèces', data: [{ an_obs: 2020, value: 4 }, { an_obs: 2021, value: 6 }] },
          { id: 'Observations', data: [{ an_obs: 2020, value: 40 }] },
        ],
      },
      { mesure: 'nb_especes', mesuresAnnexes: ['nb_obs'] },
    )!
    expect(r.headers).toEqual(['Année', ESP, OBS])
    expect(r.rows).toEqual([[2020, 4, 40], [2021, 6, NON_RENSEIGNE]])
  })

  it('line multi-séries de catégories : forme longue [<dimension>, Année, <mesure>]', () => {
    const r = projeterTable(
      'line',
      { data: [{ id: 'A', data: [{ x: 2020, y: 1 }] }, { id: 'B', data: [{ x: 2020, y: 2 }] }] },
      { mesure: 'nb_obs', dimension: 'Famille' },
    )!
    expect(r.headers).toEqual(['Famille', 'Année', OBS])
    expect(r.rows).toEqual([['A', 2020, 1], ['B', 2020, 2]])
  })

  it('heatmap : forme longue [<dimension>, N° du mois, Mois, <mesure>] avec rawY (C1, C5)', () => {
    const r = projeterTable('heatmap', SAMPLE.heatmap, { mesure: 'nb_obs', dimension: 'Sous-groupe' })!
    expect(r.headers).toEqual(['Sous-groupe', 'N° du mois', 'Mois', OBS])
    expect(r.rows).toEqual([
      ['Oiseaux', 1, 'Janvier', 12],
      ['Oiseaux', 2, 'Février', 4],
    ])
  })

  it('heatmap : les ancêtres portés par les lignes en tête, les tuiles vides omises (story 5)', () => {
    const r = projeterTable('heatmap', {
      rows: [
        { id: 'Oiseaux', ancetres: [{ libelle: 'Groupe', valeur: 'Chordés' }], data: [{ x: 'Avril', y: 1.2, rawY: 3 }, { x: 'Mai', y: 0, rawY: 0 }] },
      ],
    }, { mesure: 'nb_obs', dimension: 'Sous-groupe' })!
    expect(r.headers).toEqual(['Groupe', 'Sous-groupe', 'N° du mois', 'Mois', OBS])
    expect(r.rows).toEqual([['Chordés', 'Oiseaux', 4, 'Avril', 3]])
  })

  it('pie : [<dimension>, <mesure>], jamais « Nombre »', () => {
    const r = projeterTable('pie', SAMPLE.pie, { mesure: 'nb_obs', dimension: 'Sous-groupe' })!
    expect(r.headers).toEqual(['Sous-groupe', OBS])
    expect(r.rows).toEqual([['Oiseaux', 10], ['Plantes', 4]])
  })

  it('pie via bubbles (GroupBubble)', () => {
    const r = projeterTable('pie', { bubbles: [{ id: 'Oiseaux', value: 7 }] }, { mesure: 'nb_obs', dimension: 'Taxon' })!
    expect(r.headers).toEqual(['Taxon', OBS])
    expect(r.rows).toEqual([['Oiseaux', 7]])
  })

  it('waffle : [<dimension>, <mesure>] (id propre, pas le label avec effectif)', () => {
    const r = projeterTable('waffle', SAMPLE.waffle, { mesure: 'nb_especes', dimension: 'Catégorie UICN' })!
    expect(r.headers).toEqual(['Catégorie UICN', ESP])
    expect(r.rows).toEqual([['Vulnérable', 3]])
  })

  it('redListBar : [<dimension>, <mesure>]', () => {
    const r = projeterTable('redListBar', SAMPLE.redListBar, { mesure: 'nb_especes', dimension: 'Catégorie UICN' })!
    expect(r.headers).toEqual(['Catégorie UICN', ESP])
    expect(r.rows).toEqual([['Vulnérable', 3]])
  })

  it('topEspeces : Nom vernaculaire, Nom scientifique, puis Nom français (C4), la dimension, la mesure', () => {
    const r = projeterTable('topEspeces', SAMPLE.topEspeces, { mesure: 'nb_obs', dimension: 'Sous-groupe' })!
    expect(r.headers).toEqual(['Nom vernaculaire', 'Nom scientifique', NOM_FRANCAIS, 'Sous-groupe', OBS])
    expect(r.rows[0]).toEqual(['Merle noir', 'Turdus merula', 'Merle noir', 'Oiseaux', 42])
  })

  it('topEspeces : la colonne de grain de diffusion quand les barres le portent', () => {
    const r = projeterTable('topEspeces', { bars: [{ nomVern: 'Merle noir', nomValide: 'Turdus merula', groupe: 'Oiseaux', nbObs: 4, grainDiffusion: 'mixte' }] }, { mesure: 'nb_obs' })!
    expect(r.headers).toEqual(['Nom vernaculaire', 'Nom scientifique', NOM_FRANCAIS, 'Groupe', OBS, 'grain_diffusion'])
    expect(r.rows[0]).toEqual(['Merle noir', 'Turdus merula', 'Merle noir', 'Oiseaux', 4, 'mixte'])
  })

  it('swarm : le niveau qui range les points (C2), Nom scientifique, Nom vernaculaire, Nom français (C4), la mesure', () => {
    const r = projeterTable('swarm', SAMPLE.swarm, { mesure: 'nb_obs', dimension: 'Sous-groupe' })!
    expect(r.headers).toEqual(['Sous-groupe', 'Nom scientifique', 'Nom vernaculaire', NOM_FRANCAIS, OBS])
    expect(r.rows).toEqual([['Oiseaux', 'Turdus merula', 'Merle noir', 'Merle noir', 30]])
  })

  it('funnel : 4 périodes (story 5, D5-2), la mesure suit metricType des props', () => {
    const obs = projeterTable('funnel', SAMPLE.funnel, { mesure: 'nb_especes' })!
    expect(obs.headers).toEqual(['Période', OBS])
    expect(obs.rows.length).toBe(4)
    expect(obs.rows[0]).toEqual(['Total historique', 100])
    const esp = projeterTable('funnel', { ...(SAMPLE.funnel as object), metricType: 'especes' }, { mesure: 'nb_obs' })!
    expect(esp.headers).toEqual(['Période', ESP])
  })

  it('radar : [Axe, …familles] avec valeurs BRUTES + libellé nettoyé', () => {
    const r = projeterTable('radar', SAMPLE.radar, { mesure: 'taux_pct' })!
    expect(r.headers).toEqual(['Axe', 'Turdidae'])
    expect(r.rows).toEqual([['Abondance (nb obs)', 1200]])
  })

  it('parallel : [<dimension>, une colonne par axe], valeurs BRUTES, en-têtes par mesure (story 7, D7-2)', () => {
    const r = projeterTable('parallel', SAMPLE.parallel, { mesure: 'nb_especes', dimension: 'Famille' })!
    expect(r.headers).toEqual(['Famille', NOM_FRANCAIS, ESP, OBS])
    expect(r.rows).toEqual([['Turdidae', 'Turdidés', 3, 120]])
  })

  it('chord : les ancêtres de la source en tête, une ligne par corde (story 7)', () => {
    const r = projeterTable('chord', { ...SAMPLE.chord, ancetres: { Oiseaux: [{ libelle: 'Groupe', valeur: 'Chordés' }] } }, { mesure: 'nb_especes', dimension: 'Sous-groupe', dimensionCible: 'Catégorie UICN' })!
    expect(r.headers).toEqual(['Groupe', 'Sous-groupe', 'Catégorie UICN', ESP])
    expect(r.rows).toEqual([['Chordés', 'Oiseaux', 'VU', 2]])
  })

  it('waffle : la part sur le total dessiné en annexe (story 7, D7-2)', () => {
    const r = projeterTable('waffle', { data: [{ id: 'CR', value: 1 }, { id: 'LC', value: 3 }], total: 4 }, { mesure: 'nb_especes', mesuresAnnexes: ['part_pct'], dimension: 'Catégorie UICN' })!
    expect(r.rows).toEqual([['CR', 1, 25], ['LC', 3, 75]])
  })

  it('marimekko : une ligne par cellule non vide, la part dans la colonne (story 7, D7-2)', () => {
    const r = projeterTable('marimekko', SAMPLE.marimekko, { mesure: 'nb_especes', mesuresAnnexes: ['part_pct'], dimension: 'Sous-groupe', dimensionCible: 'Catégorie UICN' })!
    expect(r.headers).toEqual(['Sous-groupe', 'Catégorie UICN', ESP, LIBELLE_MESURE.part_pct])
    expect(r.rows).toEqual([['Oiseaux', 'CR', 1, 25], ['Oiseaux', 'LC', 3, 75]])
  })

  it('note du contexte : portée par la table (C7, story 7)', () => {
    expect(projeterTable('chord', SAMPLE.chord, { mesure: 'nb_especes', note: 'Les 10 groupes les plus observés sur 12' })!.note).toBe('Les 10 groupes les plus observés sur 12')
    expect(projeterTable('chord', SAMPLE.chord, { mesure: 'nb_especes' })!.note).toBeUndefined()
  })

  it('scatter : dimensions du plus général au plus fin, puis mesure dessinée et annexe (C2)', () => {
    const r = projeterTable('scatter', SAMPLE.scatter, { mesure: 'nb_especes', mesuresAnnexes: ['nb_obs'], dimension: 'Famille' })!
    expect(r.headers).toEqual(['Groupe', 'Famille', NOM_FRANCAIS, ESP, OBS])
    expect(r.rows).toEqual([['Oiseaux', 'Turdidae', 'Turdidés', 5, 120]])
  })

  it('bump : [Année, <dimension>, <mesure>] (omet les y null), jamais « Série »/« Valeur » (story 5, D5-2)', () => {
    const r = projeterTable('bump', SAMPLE.bump, { mesure: 'rang', dimension: 'Famille' })!
    expect(r.headers).toEqual(['Année', 'Famille', NOM_FRANCAIS, 'Rang'])
    expect(r.rows).toEqual([[2020, 'Turdidae', 'Turdidés', 1]])
  })

  it('bump : par année puis rang croissant, annexes lues sur le point ; aire : zéros omis, volume décroissant', () => {
    const rang = projeterTable('bump', {
      series: [
        { id: 'A', data: [{ x: 2021, y: 2, nbObs: 5 }, { x: 2020, y: 1, nbObs: 9 }] },
        { id: 'B', data: [{ x: 2020, y: 2, nbObs: 4 }, { x: 2021, y: 1, nbObs: 8 }] },
      ],
    }, { mesure: 'rang', mesuresAnnexes: ['nb_obs'], dimension: 'Famille' })!
    // Familles absentes du fichier des noms : « Non renseigné » (C6), jamais le latin recopié.
    expect(rang.headers).toEqual(['Année', 'Famille', NOM_FRANCAIS, 'Rang', OBS])
    expect(rang.rows).toEqual([
      [2020, 'A', NON_RENSEIGNE, 1, 9], [2020, 'B', NON_RENSEIGNE, 2, 4], [2021, 'B', NON_RENSEIGNE, 1, 8], [2021, 'A', NON_RENSEIGNE, 2, 5],
    ])
    const aire = projeterTable('bump', {
      series: [{ id: 'A', data: [{ x: 2020, y: 3 }, { x: 2021, y: 0 }] }, { id: 'B', data: [{ x: 2020, y: 7 }] }],
    }, { mesure: 'nb_obs', dimension: 'Famille' })!
    expect(aire.rows).toEqual([[2020, 'B', NON_RENSEIGNE, 7], [2020, 'A', NON_RENSEIGNE, 3]])
  })

  it('sankey : [<dimension>, <dimensionCible>, <mesure>], jamais « Source »/« Cible »', () => {
    const r = projeterTable('sankey', SAMPLE.sankey, { mesure: 'nb_especes', dimension: 'Sous-groupe', dimensionCible: 'Catégorie UICN' })!
    expect(r.headers).toEqual(['Sous-groupe', 'Catégorie UICN', ESP])
    expect(r.rows).toEqual([['Oiseaux', 'VU', 4]])
  })

  it('chord : [<dimension>, <dimensionCible>, <mesure>] (triangle supérieur non nul), jamais « De »/« Vers »', () => {
    const r = projeterTable('chord', SAMPLE.chord, { mesure: 'nb_especes', dimension: 'Sous-groupe', dimensionCible: 'Catégorie UICN' })!
    expect(r.headers).toEqual(['Sous-groupe', 'Catégorie UICN', ESP])
    expect(r.rows).toEqual([['Oiseaux', 'VU', 2]])
  })

  it('network : [<dimension>, <dimensionCible>, <mesure de la cible>], une ligne par lien', () => {
    const r = projeterTable('network', SAMPLE.network, { mesure: 'nb_obs', dimension: 'Groupe', dimensionCible: 'Famille' })!
    expect(r.headers).toEqual(['Groupe', 'Famille', `${NOM_FRANCAIS} (famille)`, OBS])
    expect(r.rows).toEqual([['Oiseaux', 'Turdidae', 'Turdidés', 12]])
  })

  it('treemap / sunburst / tree : une colonne par rang, Nom français, puis la mesure (story 6, plus de « Chemin »)', () => {
    const t = projeterTable('treemap', SAMPLE.treemap, { mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] })!
    expect(t.headers).toEqual(['Classe', 'Nom français', OBS, ESP])
    expect(t.rows).toEqual([['Aves', 'Oiseaux', 10, 4]])
    const s = projeterTable('sunburst', SAMPLE.sunburst, { mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] })!
    expect(s.headers).toEqual(['Classe', 'Nom français', OBS, ESP])
    expect(s.rows).toEqual([['Aves', 'Oiseaux', 10, 4]])
    const a = projeterTable('tree', SAMPLE.tree, { mesure: 'nb_especes' })!
    expect(a.headers).toEqual(['Classe', 'Nom français', ESP])
    expect(a.rows).toEqual([['Aves', 'Oiseaux', 4]])
  })

  it('calendar : [Jour, <mesure>]', () => {
    const r = projeterTable('calendar', SAMPLE.calendar, { mesure: 'nb_obs' })!
    expect(r.headers).toEqual(['Jour', OBS])
    expect(r.rows).toEqual([['2020-01-01', 3], ['2020-01-02', 1]])
  })

  it('calendar territoire : jours `{ day, value }` triés, la mesure suit `metric` (story 5, D5-3)', () => {
    const props = { data: [{ day: '2024-05-02', value: 2 }, { day: '2024-05-01', value: 5 }], metric: 'especes' }
    const r = projeterTable('calendar', props, { mesure: 'nb_obs' })!
    expect(r.headers).toEqual(['Jour', ESP])
    expect(r.rows).toEqual([['2024-05-01', 5], ['2024-05-02', 2]])
  })

  it('valeur absente ⇒ « Non renseigné » (C6)', () => {
    const top = projeterTable('topEspeces', { bars: [{ nomValide: 'Turdus merula', groupe: 'Oiseaux', nbObs: 2 }] }, { mesure: 'nb_obs' })!
    expect(top.rows[0]).toEqual([NON_RENSEIGNE, 'Turdus merula', NON_RENSEIGNE, 'Oiseaux', 2])
    const pie = projeterTable('pie', { data: [{ id: '', value: 3 }] }, { mesure: 'nb_obs' })!
    expect(pie.rows[0]).toEqual([NON_RENSEIGNE, 3])
    const red = projeterTable('redListBar', { data: [{ id: 'VU', category: 'Vulnérable' }] }, { mesure: 'nb_especes' })!
    expect(red.rows[0]).toEqual(['Vulnérable', NON_RENSEIGNE])
  })

  it('ancêtres du contexte : colonnes en tête, du plus général au plus fin (C2)', () => {
    const r = projeterTable('pie', SAMPLE.pie, {
      mesure: 'nb_obs',
      dimension: 'Sous-groupe',
      ancetres: [{ libelle: 'Règne', valeur: 'Animalia' }, { libelle: 'Groupe', valeur: 'Chordés' }],
    })!
    expect(r.headers).toEqual(['Règne', 'Groupe', 'Sous-groupe', OBS])
    expect(r.rows[0]).toEqual(['Animalia', 'Chordés', 'Oiseaux', 10])
  })

  it('aucun total de colonne ajouté (nb_especes ne s’additionne pas)', () => {
    const r = projeterTable('pie', SAMPLE.pie, { mesure: 'nb_especes' })!
    expect(r.rows.length).toBe(2)
  })

  it('toutes les sorties sont bien formées, avec et sans contexte', () => {
    for (const k of FICHE_TABLE_PRESENTATION_KINDS) {
      assertWellFormed(projeterTable(k, SAMPLE[k], { mesure: 'nb_obs' }))
      assertWellFormed(projeterTable(k, SAMPLE[k]))
    }
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D4-3, contrat C4 amendé) : le nom français d'un taxon, colonne
 * « Nom français » qui suit la colonne qu'elle nomme. Espèce : `nomAffichableTaxon` (surcharge par
 * `cd_ref`, sinon le premier nom TaxRef) ; supra : `nomAffichableValeur` au rang de la dimension.
 */
describe('projeterTable : colonne « Nom français » (C4, backlog-noms-fr-4)', () => {
  const CITRON_VERN = 'Citron (Le), Limon (Le), Piéride du Nerprun (La)'

  it('espèce « Citron » : la liste TaxRef reste en Nom vernaculaire, « Citron » en Nom français (top, swarm)', () => {
    const top = projeterTable('topEspeces', { bars: [{ cdRef: '54383', nomVern: CITRON_VERN, nomValide: 'Gonepteryx rhamni', groupe: 'Insectes', nbObs: 9 }] }, { mesure: 'nb_obs', dimension: 'Sous-groupe' })!
    expect(top.rows[0]).toEqual([CITRON_VERN, 'Gonepteryx rhamni', 'Citron', 'Insectes', 9])
    const swarm = projeterTable('swarm', { data: [{ id: '54383', groupe: 'Pieridae', nbObs: 9, nomValide: 'Gonepteryx rhamni', nomVern: CITRON_VERN }] }, { mesure: 'nb_obs', dimension: 'Famille' })!
    expect(swarm.headers).toEqual(['Famille', 'Nom scientifique', 'Nom vernaculaire', NOM_FRANCAIS, OBS])
    expect(swarm.rows[0]).toEqual(['Pieridae', 'Gonepteryx rhamni', CITRON_VERN, 'Citron', 9])
  })

  it('espèce sans nom : jamais le latin dans deux colonnes (D-N1), même quand le constructeur y replie nomVern', () => {
    // `buildTopEspecesData` pose `nomVern = nomValide` faute de nom ; `topEspecesFromRows` y ajoute le `cd_ref`.
    const top = projeterTable('topEspeces', { bars: [
      { cdRef: '999999', nomVern: 'Xus yus', nomValide: 'Xus yus', groupe: 'Insectes', nbObs: 3 },
      { cdRef: '888888', nomVern: '888888', nomValide: '', groupe: 'Insectes', nbObs: 1 },
    ] }, { mesure: 'nb_obs' })!
    expect(top.rows[0]).toEqual([NON_RENSEIGNE, 'Xus yus', NON_RENSEIGNE, 'Insectes', 3])
    expect(top.rows[1]).toEqual([NON_RENSEIGNE, NON_RENSEIGNE, NON_RENSEIGNE, 'Insectes', 1])
    const swarm = projeterTable('swarm', { data: [{ id: '999999', groupe: 'Oiseaux', nbObs: 3, nomValide: 'Xus yus', nomVern: '' }] }, { mesure: 'nb_obs' })!
    expect(swarm.rows[0]).toEqual(['Oiseaux', 'Xus yus', NON_RENSEIGNE, NON_RENSEIGNE, 3])
    for (const r of [...top.rows, ...swarm.rows]) expect(r.filter((c) => c === 'Xus yus').length).toBeLessThanOrEqual(1)
  })

  it('supra « Oiseaux » : la valeur latine, puis son nom français, sur chaque projection qui écrit une valeur de rang', () => {
    const ctx = (dimension: string, extra: Partial<ContexteTable> = {}): ContexteTable => ({ mesure: 'nb_obs', dimension, ...extra })
    const pie = projeterTable('pie', { data: [{ id: 'Aves', value: 10 }, { id: 'Succineidae', value: 2 }] }, ctx('Classe'))!
    expect(pie.headers).toEqual(['Classe', NOM_FRANCAIS, OBS])
    expect(pie.rows).toEqual([['Aves', 'Oiseaux', 10], ['Succineidae', NON_RENSEIGNE, 2]])
    const barres = projeterTable('bar', { data: [{ year: '2020', Aves: 3, Mammalia: 1 }], keys: ['Aves', 'Mammalia'] }, ctx('Classe'))!
    expect(barres.headers).toEqual(['Année', 'Classe', NOM_FRANCAIS, OBS])
    expect(barres.rows).toEqual([[2020, 'Aves', 'Oiseaux', 3], [2020, 'Mammalia', 'Mammifères', 1]])
    const heatmap = projeterTable('heatmap', { rows: [{ id: 'Aves', data: [{ x: 'Avril', y: 1, rawY: 4 }] }] }, ctx('Classe'))!
    expect(heatmap.headers).toEqual(['Classe', NOM_FRANCAIS, 'N° du mois', 'Mois', OBS])
    expect(heatmap.rows).toEqual([['Aves', 'Oiseaux', 4, 'Avril', 4]])
    const marimekko = projeterTable('marimekko', { data: [{ id: 'Aves', thickness: 4, CR: 1, LC: 3 }], categories: ['CR', 'LC'] }, ctx('Classe', { mesure: 'nb_especes', dimensionCible: 'Catégorie UICN' }))!
    expect(marimekko.headers).toEqual(['Classe', NOM_FRANCAIS, 'Catégorie UICN', ESP])
    expect(marimekko.rows).toEqual([['Aves', 'Oiseaux', 'CR', 1], ['Aves', 'Oiseaux', 'LC', 3]])
    const sankey = projeterTable('sankey', { links: [{ source: 'Aves', target: 'VU', value: 4 }] }, ctx('Classe', { mesure: 'nb_especes', dimensionCible: 'Catégorie UICN' }))!
    expect(sankey.headers).toEqual(['Classe', `${NOM_FRANCAIS} (classe)`, 'Catégorie UICN', ESP])
    expect(sankey.rows).toEqual([['Aves', 'Oiseaux', 'VU', 4]])
    const bump = projeterTable('bump', { series: [{ id: 'Aves', data: [{ x: 2020, y: 1 }] }] }, ctx('Classe', { mesure: 'rang' }))!
    expect(bump.rows).toEqual([[2020, 'Aves', 'Oiseaux', 1]])
  })

  it('radar de la fiche : les familles sont des colonnes, latines, et aucune ligne « Nom français » (décision du 2026-10-22)', () => {
    // Le nom français des familles vit dans l'infobulle et la légende ; une ligne de noms parmi
    // les axes serait une ligne de données qui n'en est pas une.
    const r = projeterTable('radar', SAMPLE.radar, { mesure: 'taux_pct', dimension: 'Famille' })!
    expect(r.headers).toEqual(['Axe', 'Turdidae'])
    expect(r.rows).toEqual([['Abondance (nb obs)', 1200]])
    expect(projeterTable('radar', SAMPLE.radar, { mesure: 'nb_especes', dimension: 'Axe' })!.rows).toEqual([['Abondance (nb obs)', 1200]])
  })

  it('flux (sankey, réseau) : l’origine ET la cible nommées, chacune sous un en-tête qui dit son rang (décision du 2026-10-22)', () => {
    const ctx = (dimension: string, dimensionCible: string): ContexteTable => ({ mesure: 'nb_obs', dimension, dimensionCible })
    const deuxRangs = projeterTable('sankey', { links: [{ source: 'Aves', target: 'Turdidae', value: 4 }, { source: 'Aves', target: 'Mixtidae', value: 1 }] }, ctx('Classe', 'Famille'))!
    expect(deuxRangs.headers).toEqual(['Classe', `${NOM_FRANCAIS} (classe)`, 'Famille', `${NOM_FRANCAIS} (famille)`, OBS])
    expect(deuxRangs.rows).toEqual([['Aves', 'Oiseaux', 'Turdidae', 'Turdidés', 4], ['Aves', 'Oiseaux', 'Mixtidae', NON_RENSEIGNE, 1]])
    // C3 : jamais deux colonnes de même en-tête.
    expect(new Set(deuxRangs.headers).size).toBe(deuxRangs.headers.length)
    // Réseau de la Galaxie : l'origine est un groupe INPN, déjà français ; seule la cible est nommée.
    const galaxie = projeterTable('network', {
      data: { nodes: [{ id: 'groupe:Oiseaux', libelle: 'Oiseaux' }, { id: 'Oiseaux||Turdidae', libelle: 'Turdidae', nbObs: 7 }], links: [{ source: 'groupe:Oiseaux', target: 'Oiseaux||Turdidae' }] },
    }, ctx('Groupe', 'Famille'))!
    expect(galaxie.headers).toEqual(['Groupe', 'Famille', `${NOM_FRANCAIS} (famille)`, OBS])
    expect(galaxie.rows).toEqual([['Oiseaux', 'Turdidae', 'Turdidés', 7]])
    // Un réseau de classes vers des familles : les deux côtés nommés.
    const reseau = projeterTable('network', {
      data: { nodes: [{ id: 'Aves' }, { id: 'Turdidae', nbObs: 7 }], links: [{ source: 'Aves', target: 'Turdidae' }] },
    }, ctx('Classe', 'Famille'))!
    expect(reseau.rows).toEqual([['Aves', 'Oiseaux', 'Turdidae', 'Turdidés', 7]])
  })

  it('dimension « Taxon » (fiche) : la colonne apparaît si une valeur a un nom ; des groupes INPN, déjà français, n’en ont pas', () => {
    const latins = projeterTable('pie', { data: [{ id: 'Aves', value: 5 }, { id: 'Oiseaux', value: 1 }] }, { mesure: 'nb_obs', dimension: 'Taxon' })!
    expect(latins.headers).toEqual(['Taxon', NOM_FRANCAIS, OBS])
    expect(latins.rows).toEqual([['Aves', 'Oiseaux', 5], ['Oiseaux', NON_RENSEIGNE, 1]])
    const inpn = projeterTable('pie', { data: [{ id: 'Oiseaux', value: 5 }, { id: 'Plantes', value: 1 }] }, { mesure: 'nb_obs', dimension: 'Taxon' })!
    expect(inpn.headers).toEqual(['Taxon', OBS])
  })

  it('dimension sans taxon supra (groupe INPN, catégorie UICN, statut) : aucune colonne « Nom français »', () => {
    expect(projeterTable('pie', SAMPLE.pie, { mesure: 'nb_obs', dimension: 'Sous-groupe' })!.headers).not.toContain(NOM_FRANCAIS)
    expect(projeterTable('sankey', SAMPLE.sankey, { mesure: 'nb_especes', dimension: 'Sous-groupe', dimensionCible: 'Catégorie UICN' })!.headers).not.toContain(NOM_FRANCAIS)
    expect(projeterTable('waffle', SAMPLE.waffle, { mesure: 'nb_especes', dimension: 'Catégorie UICN' })!.headers).not.toContain(NOM_FRANCAIS)
  })

  it('D-N2 : la valeur latine reste dans sa colonne, seul le nom français s’ajoute', () => {
    const r = projeterTable('pie', { data: [{ id: 'Aves', value: 10 }] }, { mesure: 'nb_obs', dimension: 'Classe' })!
    expect(r.rows[0][0]).toBe('Aves')
  })
})

/**
 * AC2 : garde d'en-têtes. Aucune famille, avec ou sans contexte, ne rend un en-tête générique.
 * Cliquet décroissant des exceptions nommées : vide depuis la story 6 (« Chemin » des arbres levé,
 * colonnes par rang). Il ne se rouvre pas.
 */
const ENTETES_INTERDITS = ['Valeur', 'Nombre', 'Chemin', 'Série', 'Source', 'Cible', 'De', 'Vers']
const EXCEPTIONS_ENTETES: Record<string, string[]> = {}

describe('projeterTable : garde d’en-têtes (AC2)', () => {
  it('aucun en-tête générique, hors exceptions nommées', () => {
    const fautes: string[] = []
    for (const k of FICHE_TABLE_PRESENTATION_KINDS) {
      for (const ctx of [undefined, { mesure: 'nb_obs' } as ContexteTable]) {
        const r = projeterTable(k, SAMPLE[k], ctx)
        for (const h of r?.headers ?? []) {
          if (ENTETES_INTERDITS.includes(h) && !(EXCEPTIONS_ENTETES[k] ?? []).includes(h)) {
            fautes.push(`${k} : « ${h} »`)
          }
        }
      }
    }
    expect(fautes).toEqual([])
  })

  it('le cliquet ne compte que des exceptions encore réelles', () => {
    for (const [k, entetes] of Object.entries(EXCEPTIONS_ENTETES)) {
      const r = projeterTable(k, SAMPLE[k], { mesure: 'nb_obs' })!
      for (const h of entetes) expect(r.headers, `exception ${k}/${h} levée : la retirer`).toContain(h)
    }
    expect(Object.keys(EXCEPTIONS_ENTETES).length).toBe(0)
  })
})

describe('projeterTable : cohérence avec l’ensemble fermé des familles', () => {
  it('chaque famille de FICHE_TABLE_PRESENTATION_KINDS a une branche (non-null)', () => {
    for (const k of FICHE_TABLE_PRESENTATION_KINDS) {
      expect(SAMPLE[k], `échantillon manquant pour « ${k} »`).toBeDefined()
      expect(projeterTable(k, SAMPLE[k]), `pas de branche pour « ${k} »`).not.toBeNull()
    }
  })

  it('toute valeur de COMPONENT_TO_PRESENTATION_KIND ∈ FICHE_TABLE_PRESENTATION_KINDS', () => {
    const set = new Set(FICHE_TABLE_PRESENTATION_KINDS)
    for (const kind of Object.values(COMPONENT_TO_PRESENTATION_KIND)) expect(set.has(kind)).toBe(true)
  })

  it('famille inconnue ⇒ null', () => {
    expect(projeterTable('familleInexistante', SAMPLE.bar)).toBeNull()
    expect(projeterTable('', SAMPLE.bar)).toBeNull()
  })
})

describe('projeterTable : cas null', () => {
  it('props vides / data vide ⇒ null', () => {
    expect(projeterTable('bar', {})).toBeNull()
    expect(projeterTable('bar', { data: [] })).toBeNull()
    expect(projeterTable('pie', { data: [] })).toBeNull()
    expect(projeterTable('calendar', { journalier: [] })).toBeNull()
  })

  it('arbre vide / racine null ⇒ null', () => {
    expect(projeterTable('treemap', { data: null })).toBeNull()
    expect(projeterTable('sunburst', { data: null })).toBeNull()
    expect(projeterTable('tree', { data: null })).toBeNull()
  })

  it('racine seule ⇒ null : la racine n’est jamais une ligne (D6-1)', () => {
    expect(projeterTable('treemap', { data: { id: 'Toutes les observations', _level: 'root', value: 3 } })).toBeNull()
  })

  it('funnel dégénéré (4 cohortes à 0) ⇒ null', () => {
    expect(
      projeterTable('funnel', { data: { total_historique: 0, depuis_10_ans: 0, depuis_5_ans: 0, cette_annee: 0 } }),
    ).toBeNull()
  })

  it('bar empilé tout à zéro ⇒ null (aucun segment dessiné)', () => {
    expect(projeterTable('bar', { data: [{ year: '2020', A: 0, B: 0 }], keys: ['A', 'B'] })).toBeNull()
  })

  it('chord matrice nulle / sans paire non nulle ⇒ null', () => {
    expect(projeterTable('chord', { matrix: null, keys: ['A'] })).toBeNull()
    expect(projeterTable('chord', { matrix: [[0, 0], [0, 0]], keys: ['A', 'B'] })).toBeNull()
  })

  it('props non-objet ⇒ null (jamais de crash)', () => {
    expect(projeterTable('bar', undefined)).toBeNull()
    expect(projeterTable('bar', null)).toBeNull()
    expect(projeterTable('bar', 42)).toBeNull()
  })
})

describe('projeterTable : sortie sérialisable (C9)', () => {
  it('un simple { headers, rows } (pas de Blob/fonction)', () => {
    const r = projeterTable('bar', SAMPLE.bar, { mesure: 'nb_obs' })!
    expect(Object.keys(r).sort()).toEqual(['headers', 'rows'])
    expect(JSON.parse(JSON.stringify(r))).toEqual(r)
  })
})
