// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Statuts listes rouges (story `backlog-vue-tableau-7`, T1 ; AC1, AC2) : la table compte les espèces
 * que les barres dessinent, filtres compris, et non plus tout le catalogue du territoire.
 */
import { describe, it, expect } from 'vitest'
import { construireListesRouges } from '../listesRouges'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import { CATALOGUE_CAPTURE, COMMUNE_CAPTURE, FILTRES_CAPTURE, OBSERVATIONS_CAPTURE } from './fixtureCapture'
import { filtres } from './fixturesTerritoire'

const stat = STATS_REGISTRY.find((s) => s.key === 'listesRouges')!

describe('construireListesRouges', () => {
  it('ne compte que les espèces du groupe filtré ; la catégorie LR posée surligne seulement', () => {
    const barres = construireListesRouges(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    // Chordés : six espèces CR (la sous-espèce repliée, le genre écarté), un passereau LC ;
    // l'Agrion (Arthropodes) et le taxon hors catalogue sont exclus. Ordre de NE à EX.
    expect(barres).toEqual([
      { id: 'Préoccupation mineure', category: 'Préoccupation mineure', value: 1 },
      { id: 'En danger critique', category: 'En danger critique', value: 6 },
    ])
  })

  it('sans filtre : toutes les espèces observées et au catalogue', () => {
    const barres = construireListesRouges(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, filtres())
    expect(barres.map((b) => [b.category, b.value])).toEqual([['Préoccupation mineure', 1], ['En danger critique', 7]])
  })
})

describe('Vue tableau des listes rouges (AC2)', () => {
  it('descripteur projeté, en espèces', () => {
    expect(stat.table).toMatchObject({ mode: 'projetee', mesure: 'nb_especes' })
  })

  it('table = barres : une ligne par barre, même somme, filtres compris', () => {
    const barres = construireListesRouges(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    const t = stat.dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(t.headers).toEqual(['Catégorie UICN', LIBELLE_MESURE.nb_especes])
    expect(t.rows).toEqual(barres.map((b) => [b.category, b.value]))
  })

  it('une seule ligne par catégorie : « Quasi menacé » et « Quasi menacée » fondus sous NT', () => {
    const lr = (label: string) => ({ 'Code Statut': 'NT', 'Label Statut': label }) as never
    const catalogue = new Map(CATALOGUE_CAPTURE)
    catalogue.set('3120', { ...catalogue.get('3120')!, listeRouge: lr('Quasi menacé') })
    catalogue.set('60636', { ...catalogue.get('60636')!, listeRouge: lr('Quasi menacée') })
    const t = stat.dataExtractor!(COMMUNE_CAPTURE, catalogue, filtres({ selectedGroupe: 'Chordés' }))
    expect(t.rows.filter((r) => r[0] === 'Quasi menacée')).toEqual([['Quasi menacée', 2]])
  })
})
