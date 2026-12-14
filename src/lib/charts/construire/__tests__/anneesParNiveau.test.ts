// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `construireObsAnnuelles`, `construireEvolutionGroupes`, `construireRichesseAnnuelle` (story
 * `backlog-vue-tableau-5`, D5-1, AC1 et AC2) : les séries « année × niveau affiché » partagées par le
 * graphique et par sa Vue tableau.
 */
import { describe, it, expect } from 'vitest'
import {
  construireEvolutionGroupes,
  construireObsAnnuelles,
  construireRichesseAnnuelle,
  type AnneesParNiveau,
} from '../anneesParNiveau'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import type { SyntheseInsee } from '@/types'
import { CATALOGUE_CAPTURE, FILTRES_CAPTURE } from './fixtureCapture'
import { commune, filtres, obs } from './fixturesTerritoire'

const OBS = LIBELLE_MESURE.nb_obs
const ESP = LIBELLE_MESURE.nb_especes

function en(an: number, o: SyntheseInsee): SyntheseInsee {
  return { ...o, 'An Obs': an }
}

/** La capture, étalée sur trois années. */
const OBSERVATIONS: SyntheseInsee[] = [
  en(2020, obs('3311', 40, '3311')),
  en(2021, obs('3312', 6, '3311')),
  en(2021, obs('3300', 3, null)),
  en(2020, obs('3120', 25, '3120')),
  en(2022, obs('4659', 90, '4659')),
  en(2021, obs('60636', 2, '60636')),
  en(2022, obs('69772', 12, '69772')),
  en(2022, obs('67361', 4, '67361')),
  en(2020, obs('65080', 8, '65080')),
  en(2020, obs('99999', 500, '99999')),
]
const COMMUNE = commune(OBSERVATIONS)

const extracteur = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!.dataExtractor!

/** Les segments dessinés : (année, valeur du niveau, mesure), zéros de remplissage exclus. */
function segments(c: AnneesParNiveau): [string, string, number][] {
  return c.data.flatMap((d) =>
    c.keys.filter((k) => Number(d[k]) > 0).map((k) => [String(d.year), k, Number(d[k])] as [string, string, number]),
  )
}

describe('construireObsAnnuelles : la capture « Chordés » (AC1)', () => {
  const c = construireObsAnnuelles(OBSERVATIONS, CATALOGUE_CAPTURE, filtres({ selectedGroupe: 'Chordés' }))

  it('des séries Poissons, Oiseaux, Mammifères, jamais « Chordés »', () => {
    expect(c.niveau.champ).toBe('group2')
    expect(c.keys).toEqual(['Mammifères', 'Oiseaux', 'Poissons'])
  })

  it('une ligne par année, les zéros remplis comme dans le graphique', () => {
    expect(c.data).toEqual([
      { year: '2020', Mammifères: 0, Oiseaux: 65, Poissons: 0 },
      { year: '2021', Mammifères: 2, Oiseaux: 9, Poissons: 0 },
      { year: '2022', Mammifères: 0, Oiseaux: 90, Poissons: 16 },
    ])
  })

  it('chaque série porte ses ancêtres', () => {
    for (const k of c.keys) expect(c.ancetres[k]).toEqual([{ libelle: 'Groupe', valeur: 'Chordés' }])
  })

  it('selectedAnnee ne retire aucune année (surlignage)', () => {
    const avec = construireObsAnnuelles(OBSERVATIONS, CATALOGUE_CAPTURE, filtres({ selectedGroupe: 'Chordés', selectedAnnee: 2021 }))
    expect(avec.data).toEqual(c.data)
  })
})

describe('construireEvolutionGroupes : même agrégat que les barres', () => {
  it('sans filtre : le niveau groupe', () => {
    const c = construireEvolutionGroupes(OBSERVATIONS, CATALOGUE_CAPTURE, filtres())
    expect(c.niveau.champ).toBe('groupe')
    expect(c.keys).toEqual(['Arthropodes', 'Chordés'])
    expect(segments(c)).toEqual([
      ['2020', 'Arthropodes', 8], ['2020', 'Chordés', 65],
      ['2021', 'Chordés', 11],
      ['2022', 'Chordés', 106],
    ])
  })
})

describe('construireRichesseAnnuelle : espèces comptables (INV-004)', () => {
  it('la sous-espèce repliée sur son espèce, le genre exclu', () => {
    const c = construireRichesseAnnuelle(OBSERVATIONS, CATALOGUE_CAPTURE, filtres({ selectedGroupe: 'Chordés' }))
    expect(c.niveau.champ).toBe('group2')
    // 2021 : 3312 (repliée sur 3311) et 3300 (genre) ⇒ une espèce d'Oiseaux.
    expect(segments(c)).toEqual([
      ['2020', 'Oiseaux', 2],
      ['2021', 'Mammifères', 1], ['2021', 'Oiseaux', 1],
      ['2022', 'Oiseaux', 1], ['2022', 'Poissons', 2],
    ])
  })
})

describe('Vue tableau des stats « année × niveau » = graphique (AC2)', () => {
  it('Obs. par année en drill « Chordés » : en-têtes, valeurs égales aux segments', () => {
    const t = extracteur('observationsAnnuelles')(COMMUNE, CATALOGUE_CAPTURE, filtres({ selectedGroupe: 'Chordés' }))
    expect(t.headers).toEqual(['Groupe', 'Année', 'Sous-groupe', OBS])
    expect(t.rows).toEqual([
      ['Chordés', 2020, 'Oiseaux', 65],
      ['Chordés', 2021, 'Mammifères', 2],
      ['Chordés', 2021, 'Oiseaux', 9],
      ['Chordés', 2022, 'Oiseaux', 90],
      ['Chordés', 2022, 'Poissons', 16],
    ])
  })

  it('Richesse par année : la mesure dessinée est le nombre d’espèces', () => {
    const t = extracteur('richesseAnnuelle')(COMMUNE, CATALOGUE_CAPTURE, filtres({ selectedGroupe: 'Chordés' }))
    expect(t.headers).toEqual(['Groupe', 'Année', 'Sous-groupe', ESP])
    expect(t.rows.map((r) => r[1])).not.toContain('Chordés')
  })

  it('conservation : lignes = segments non nuls, somme = somme des props, pour les trois stats', () => {
    const cas = [
      ['observationsAnnuelles', construireObsAnnuelles],
      ['evolutionGroupes', construireEvolutionGroupes],
      ['richesseAnnuelle', construireRichesseAnnuelle],
    ] as const
    for (const [cle, construire] of cas) {
      for (const f of [filtres(), FILTRES_CAPTURE, filtres({ selectedGroup2: 'Poissons' }), filtres({ selectedAnnee: 2021 })]) {
        const c = construire(OBSERVATIONS, CATALOGUE_CAPTURE, f)
        const t = extracteur(cle)(COMMUNE, CATALOGUE_CAPTURE, f)
        const s = segments(c)
        const iMesure = t.headers.length - 1
        expect(t.rows.length, `${cle}`).toBe(s.length)
        expect(t.rows.reduce((a, r) => a + Number(r[iMesure]), 0)).toBe(s.reduce((a, [, , v]) => a + v, 0))
      }
    }
  })

  it('une seule série : la colonne du niveau reste (forme longue)', () => {
    const t = extracteur('observationsAnnuelles')(COMMUNE, CATALOGUE_CAPTURE, filtres({ selectedGroup2: 'Mammifères' }))
    // backlog-noms-fr-4 (C4) : l'ordre garde son latin, « Nom français » le suit.
    expect(t.headers).toEqual(['Groupe', 'Sous-groupe', 'Année', 'Ordre', 'Nom français', OBS])
    expect(t.rows).toEqual([['Chordés', 'Mammifères', 2021, 'Carnivora', 'Carnivores', 2]])
  })

  it('sans filtres (PDF, CSV hors carte) : le niveau groupe, sans ancêtre', () => {
    const t = extracteur('observationsAnnuelles')(COMMUNE, CATALOGUE_CAPTURE)
    expect(t.headers).toEqual(['Année', 'Groupe', OBS])
  })
})
