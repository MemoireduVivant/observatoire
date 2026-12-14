// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Groupes × Statuts LR (Chord) et Sankey Groupes → Statuts (story `backlog-vue-tableau-7`, T3 ;
 * AC2, AC3) : la table suit le niveau que le graphique affiche, ses filtres, son top 10 et son
 * bouton « Non évalué ».
 */
import { describe, it, expect } from 'vitest'
import { construireChordStatuts } from '../chordStatuts'
import { construireSankeyStatuts } from '../sankeyStatuts'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import type { SpeciesData } from '@/utils/dataJoiner'
import { CATALOGUE_CAPTURE, COMMUNE_CAPTURE, FILTRES_CAPTURE, OBSERVATIONS_CAPTURE } from './fixtureCapture'
import { commune, filtres, obs } from './fixturesTerritoire'

const stat = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!
const ESP = LIBELLE_MESURE.nb_especes

/** Somme des liens / cordes dessinés. */
const sommeMatrice = (m: number[][], nbGroupes: number) =>
  m.slice(0, nbGroupes).reduce((s, ligne) => s + ligne.slice(nbGroupes).reduce((a, b) => a + b, 0), 0)

describe('construireChordStatuts', () => {
  it('un groupe posé : sous-groupes de TOUS les groupes (le groupe surligne), la LR posée aussi', () => {
    const c = construireChordStatuts(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)!
    expect(c.niveau.libelle).toBe('Sous-groupe')
    // Top par observations : Oiseaux 164 (40+6+3+25+90), Poissons 16, Insectes 8, Mammifères 2, Amphibiens 1.
    expect(c.keys.slice(0, 5)).toEqual(['Oiseaux', 'Poissons', 'Insectes', 'Mammifères', 'Amphibiens'])
  })

  it('table = cordes : [Groupe, Sous-groupe, Catégorie UICN, Nb d’espèces], même somme', () => {
    const c = construireChordStatuts(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)!
    const t = stat('chordStatuts').dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(stat('chordStatuts').table).toMatchObject({ mode: 'projetee', mesure: 'nb_especes' })
    expect(t.headers).toEqual(['Groupe', 'Sous-groupe', 'Catégorie UICN', ESP])
    expect(t.rows).toContainEqual(['Chordés', 'Oiseaux', 'CR', 2])
    expect(t.rows).toContainEqual(['Chordés', 'Oiseaux', 'LC', 1])
    expect(t.rows).toContainEqual(['Arthropodes', 'Insectes', 'CR', 1])
    expect(t.rows.reduce((s, r) => s + Number(r[3]), 0)).toBe(sommeMatrice(c.matrix, 5))
    expect(t.note).toBeUndefined()
  })

  it('sans groupe posé : niveau groupe, aucune colonne ancêtre', () => {
    const t = stat('chordStatuts').dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, filtres())
    expect(t.headers).toEqual(['Groupe', 'Catégorie UICN', ESP])
    expect(t.rows).toEqual([['Chordés', 'CR', 6], ['Chordés', 'LC', 1], ['Arthropodes', 'CR', 1]])
  })

  it('top 10 des groupes : la table garde les mêmes et le dit (C7)', () => {
    const catalogue = new Map<string, SpeciesData>(CATALOGUE_CAPTURE)
    const observations = [...OBSERVATIONS_CAPTURE]
    for (let i = 0; i < 11; i++) {
      catalogue.set(`g${i}`, { ...CATALOGUE_CAPTURE.get('65080')!, cdRef: `g${i}`, groupe: `Groupe ${i}` })
      observations.push(obs(`g${i}`, 100 + i, `g${i}`))
    }
    const c = construireChordStatuts(observations, catalogue, filtres())!
    expect(c.keys.filter((k) => k.startsWith('Groupe ') || k === 'Chordés' || k === 'Arthropodes')).toHaveLength(10)
    const t = stat('chordStatuts').dataExtractor!(commune(observations), catalogue, filtres())
    expect(new Set(t.rows.map((r) => r[0])).size).toBe(10)
    expect(t.rows.map((r) => r[0])).not.toContain('Arthropodes')
    expect(t.note).toBe('Les 10 groupes les plus observés sur 13')
  })
})

describe('construireSankeyStatuts', () => {
  it('groupe posé : niveau classe ; liens par classe et nœud LR, la LR posée surligne', () => {
    const s = construireSankeyStatuts(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)!
    expect(s.niveau.libelle).toBe('Classe')
    expect(s.links).toEqual([
      { source: 'Aves', target: 'CR', value: 2 },
      { source: 'Aves', target: 'LC', value: 1 },
      { source: 'Mammalia', target: 'CR', value: 1 },
      { source: 'Actinopterygii', target: 'CR', value: 2 },
      { source: 'Amphibia', target: 'CR', value: 1 },
    ])
  })

  it('table = liens : [Groupe, Classe, Nom français (classe), Catégorie UICN, Nb d’espèces], le groupe posé en ancêtre', () => {
    const t = stat('sankeyGroupesStatuts').dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(stat('sankeyGroupesStatuts').table).toMatchObject({ mode: 'projetee', mesure: 'nb_especes' })
    // backlog-noms-fr-4 (C4, AC3) : la classe garde son latin, son nom français la suit.
    expect(t.headers).toEqual(['Groupe', 'Classe', 'Nom français (classe)', 'Catégorie UICN', ESP])
    expect(t.rows[0]).toEqual(['Chordés', 'Aves', 'Oiseaux', 'CR', 2])
    expect(t.rows).toHaveLength(5)
  })

  it('« Non évalué » masqué par le bouton : la table le masque aussi', () => {
    const catalogue = new Map(CATALOGUE_CAPTURE)
    catalogue.set('4659', { ...catalogue.get('4659')!, listeRouge: undefined })
    const avec = stat('sankeyGroupesStatuts').dataExtractor!(COMMUNE_CAPTURE, catalogue, filtres())
    const sans = stat('sankeyGroupesStatuts').dataExtractor!(COMMUNE_CAPTURE, catalogue, filtres(), { masquerNonEvalue: true })
    expect(avec.rows.map((r) => r[1])).toContain('Non évalué')
    expect(sans.rows.map((r) => r[1])).not.toContain('Non évalué')
    expect(sans.rows).toHaveLength(avec.rows.length - 1)
  })
})
