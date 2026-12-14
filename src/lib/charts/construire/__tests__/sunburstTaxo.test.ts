// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-6` (T4 ; AC2, AC6 ; D6-1, D6-3) : le constructeur du Sunburst
 * taxonomique du territoire. Il remplace le test de l'ancien `extractSunburstTaxo` (une ligne par
 * espèce, sans mesure) : la table lit désormais les arcs dessinés, une ligne par famille.
 */
import { describe, it, expect } from 'vitest'
import { construireSunburstTaxo, proprietesTableSunburstTaxo } from '../sunburstTaxo'
import { projeterTable, LIBELLE_MESURE, NON_RENSEIGNE, type ContexteTable } from '../../projeterTable'
import type { SunburstNode } from '@/components/dashboards/presentation/SunburstTaxonomiquePresentation'
import { CATALOGUE, OBSERVATIONS, commune, filtres } from './fixturesTerritoire'

const CTX: ContexteTable = { mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] }
const OBS = LIBELLE_MESURE.nb_obs
const ESP = LIBELLE_MESURE.nb_especes

function tous(n: SunburstNode): SunburstNode[] {
  return [n, ...(n.children ?? []).flatMap(tous)]
}

describe('construireSunburstTaxo (T4, D6-3)', () => {
  const arbre = construireSunburstTaxo(commune(OBSERVATIONS), CATALOGUE, filtres(), ['#111111', '#222222'])!

  it('`level` sur TOUS les nœuds, racine comprise', () => {
    const niveaux = tous(arbre).map((n) => n.level)
    expect(niveaux.every((l) => l !== undefined)).toBe(true)
    expect(arbre.level).toBe('root')
    expect(new Set(niveaux)).toEqual(new Set(['root', 'regne', 'classe', 'ordre', 'famille']))
  })

  it('ids inchangés : ordre `ordre|classe|regne`, famille `famille|ordre|classe|regne`', () => {
    const ids = tous(arbre).map((n) => n.id)
    expect(ids).toContain('Passeriformes|Aves|Animalia')
    expect(ids).toContain('Turdidae|Passeriformes|Aves|Animalia')
  })

  it('mesure = Σ Nb Obs aux familles ; nbEspeces sur chaque nœud (especeComptable)', () => {
    const turdidae = tous(arbre).find((n) => n.id === 'Turdidae|Passeriformes|Aves|Animalia')!
    expect(turdidae.value).toBe(12)
    expect(turdidae.nbEspeces).toBe(1)
    expect(tous(arbre).find((n) => n.id === 'Aves')!.nbEspeces).toBe(3)
  })

  it('couleurs posées quand une rampe est fournie, absentes sinon (la table n’en a pas besoin)', () => {
    expect(tous(arbre).slice(1).every((n) => typeof n.color === 'string')).toBe(true)
    const sansCouleur = construireSunburstTaxo(commune(OBSERVATIONS), CATALOGUE, filtres())!
    expect(tous(sansCouleur).every((n) => n.color === undefined)).toBe(true)
  })

  it('aucune observation retenue ⇒ null', () => {
    expect(construireSunburstTaxo(commune([]), CATALOGUE, filtres())).toBeNull()
  })
})

describe('table du Sunburst territoire (AC2, AC6)', () => {
  it('une ligne par famille dessinée, mesure dessinée puis Nb d’espèces, total conservé', () => {
    const t = projeterTable('sunburst', proprietesTableSunburstTaxo(commune(OBSERVATIONS), CATALOGUE, filtres()), CTX)!
    expect(t.headers).toEqual(['Règne', 'Classe', 'Ordre', 'Famille', 'Nom français', OBS, ESP])
    expect(t.rows).toHaveLength(5)
    expect(t.rows.reduce((s, r) => s + (r[5] as number), 0)).toBe(32)
    expect(t.rows[0]).toEqual(['Animalia', 'Aves', 'Passeriformes', 'Turdidae', 'Turdidés', 12, 1])
  })

  it('classe vide (plante) ⇒ « Non renseigné » (C6, la colonne Classe vide du relevé)', () => {
    const t = projeterTable('sunburst', proprietesTableSunburstTaxo(commune(OBSERVATIONS), CATALOGUE, filtres()), CTX)!
    expect(t.rows.find((r) => r[0] === 'Plantae')![1]).toBe(NON_RENSEIGNE)
  })

  it('les filtres réduisent la table comme le graphique', () => {
    const t = projeterTable('sunburst', proprietesTableSunburstTaxo(commune(OBSERVATIONS), CATALOGUE, filtres({ selectedClasse: 'Aves' })), CTX)!
    expect(t.rows.every((r) => r[1] === 'Aves')).toBe(true)
    expect(t.rows).toHaveLength(3)
  })
})
