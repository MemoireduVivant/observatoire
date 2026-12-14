// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-6` (T5 ; AC2, AC5 ; D6-5) : l'Arbre du vivant du territoire. Son drill
 * est LOCAL (`drillPath`) : le conteneur le publie, `ChartCard` le passe à l'extracteur en état de
 * vue. Sans état de vue (PDF), la table part de la racine. Mesure : Nb d'espèces.
 */
import { describe, it, expect } from 'vitest'
import { construireArbreDuVivant, proprietesTableTreeTaxo } from '../treeTaxo'
import { projeterTable, LIBELLE_MESURE, NON_RENSEIGNE, type ContexteTable } from '../../projeterTable'
import { CATALOGUE, OBSERVATIONS, commune, filtres } from './fixturesTerritoire'

const CTX: ContexteTable = { mesure: 'nb_especes' }
const ESP = LIBELLE_MESURE.nb_especes

describe('construireArbreDuVivant', () => {
  it('nombre d’espèces distinctes, racine « Vivant » agrégée (computeAggregates)', () => {
    const arbre = construireArbreDuVivant(commune(OBSERVATIONS), CATALOGUE, filtres())!
    expect(arbre.name).toBe('Vivant')
    // 4117 (merle, sous-espèce repliée), 3967, 1966, 60015, 80000 ; le genre Anas n'entre pas.
    expect(arbre.value).toBe(5)
  })

  it('aucune observation ⇒ null', () => {
    expect(construireArbreDuVivant(commune([]), CATALOGUE, filtres())).toBeNull()
  })
})

describe('table de l’Arbre du vivant (AC5)', () => {
  it('sans état de vue : la racine, une ligne par feuille, mesure Nb d’espèces', () => {
    const t = projeterTable('tree', proprietesTableTreeTaxo(commune(OBSERVATIONS), CATALOGUE, filtres()), CTX)!
    expect(t.headers).toEqual(['Règne', 'Embranchement', 'Classe', 'Ordre', 'Famille', 'Nom français', ESP])
    expect(t.rows).toHaveLength(5)
    // AC2 : conservation, la somme des lignes vaut la racine.
    expect(t.rows.reduce((s, r) => s + (r[6] as number), 0)).toBe(5)
  })

  it('au drillPath courant : seules les feuilles sous le nœud, ancêtres en colonnes', () => {
    const t = projeterTable(
      'tree',
      proprietesTableTreeTaxo(commune(OBSERVATIONS), CATALOGUE, filtres(), { chemin: ['Animalia', 'Chordata', 'Aves'] }),
      CTX,
    )!
    expect(t.rows.map((r) => r[4])).toEqual(['Turdidae', 'Muscicapidae', 'Anatidae'])
    expect(t.rows.every((r) => r[0] === 'Animalia' && r[1] === 'Chordata' && r[2] === 'Aves')).toBe(true)
    expect(t.rows.reduce((s, r) => s + (r[6] as number), 0)).toBe(3)
  })

  it('chemin introuvable (filtres changés) : la racine, comme le reset F3 du graphique', () => {
    const t = projeterTable('tree', proprietesTableTreeTaxo(commune(OBSERVATIONS), CATALOGUE, filtres(), { chemin: ['Fungi'] }), CTX)!
    expect(t.rows).toHaveLength(5)
  })

  it('rangs sautés (plante sans embranchement ni classe) ⇒ « Non renseigné »', () => {
    const t = projeterTable('tree', proprietesTableTreeTaxo(commune(OBSERVATIONS), CATALOGUE, filtres()), CTX)!
    const plante = t.rows.find((r) => r[0] === 'Plantae')!
    expect(plante.slice(1, 3)).toEqual([NON_RENSEIGNE, NON_RENSEIGNE])
    expect(plante[3]).toBe('Equisetales')
  })
})
