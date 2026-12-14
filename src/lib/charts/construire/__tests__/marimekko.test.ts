// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Marimekko Groupes × Statuts (story `backlog-vue-tableau-7`, T5 ; AC2, AC3) : la table, neuve,
 * suit le niveau, les filtres et les cellules du graphique ; la part se lit dans le groupe.
 */
import { describe, it, expect } from 'vitest'
import { construireMarimekko } from '../marimekko'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import { COMPONENT_TO_PRESENTATION_KIND } from '@/lib/charts/presentationKind'
import { CATALOGUE_CAPTURE, COMMUNE_CAPTURE, FILTRES_CAPTURE, OBSERVATIONS_CAPTURE } from './fixtureCapture'
import { filtres } from './fixturesTerritoire'

const stat = STATS_REGISTRY.find((s) => s.key === 'marimekkoGroupesStatuts')!
const ESP = LIBELLE_MESURE.nb_especes
const PART = LIBELLE_MESURE.part_pct

describe('construireMarimekko', () => {
  it('groupe posé : niveau sous-groupe, la LR posée surligne ; colonnes par largeur décroissante', () => {
    const m = construireMarimekko(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)!
    expect(m.niveau.libelle).toBe('Sous-groupe')
    expect(m.entries.map((e) => [e.id, e.thickness, e.CR, e.LC])).toEqual([
      ['Oiseaux', 3, 2, 1],
      ['Poissons', 2, 2, 0],
      ['Mammifères', 1, 1, 0],
      ['Amphibiens', 1, 1, 0],
    ])
  })

  it('aucune espèce : rien à dessiner', () => {
    expect(construireMarimekko([], CATALOGUE_CAPTURE, filtres())).toBeNull()
  })
})

describe('Vue tableau du Marimekko (AC3)', () => {
  it('famille de présentation marimekko, descripteur projeté', () => {
    expect(COMPONENT_TO_PRESENTATION_KIND.MarimekkoGroupesStatuts).toBe('marimekko')
    expect(stat.table).toMatchObject({ mode: 'projetee', mesure: 'nb_especes', mesuresAnnexes: ['part_pct'] })
  })

  it('table = cellules : une ligne par cellule non vide, le groupe posé en ancêtre, la part dans la colonne', () => {
    const m = construireMarimekko(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)!
    const t = stat.dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(t.headers).toEqual(['Groupe', 'Sous-groupe', 'Catégorie UICN', ESP, PART])
    expect(t.rows).toEqual([
      ['Chordés', 'Oiseaux', 'CR', 2, 66.7],
      ['Chordés', 'Oiseaux', 'LC', 1, 33.3],
      ['Chordés', 'Poissons', 'CR', 2, 100],
      ['Chordés', 'Mammifères', 'CR', 1, 100],
      ['Chordés', 'Amphibiens', 'CR', 1, 100],
    ])
    expect(t.rows.reduce((s, r) => s + Number(r[3]), 0)).toBe(m.entries.reduce((s, e) => s + e.thickness, 0))
  })

  it('sans filtre : niveau groupe, aucune colonne ancêtre', () => {
    const t = stat.dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, filtres())
    expect(t.headers).toEqual(['Groupe', 'Catégorie UICN', ESP, PART])
    expect(t.rows[0]).toEqual(['Chordés', 'CR', 6, 85.7])
  })
})
