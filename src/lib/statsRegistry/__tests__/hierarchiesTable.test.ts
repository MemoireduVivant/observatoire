// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-6` (AC7, D6-6) : les trois hiérarchies du territoire passent en
 * `projetee`, leur extracteur de registre est la projection de leur constructeur avec le contexte
 * de leur descripteur, et l'aide dit la mesure que le graphique dessine.
 */
import { describe, it, expect } from 'vitest'
import { STATS_REGISTRY } from '..'
import { CATALOGUE, OBSERVATIONS, commune, filtres } from '@/lib/charts/construire/__tests__/fixturesTerritoire'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'

const stat = (k: string) => STATS_REGISTRY.find((s) => s.key === k)!

describe('hiérarchies du territoire : descripteurs et extracteurs (AC7)', () => {
  it('treemapTaxo et sunburstTaxo : projetee, Nb d’observations dessiné, Nb d’espèces en annexe', () => {
    for (const k of ['treemapTaxo', 'sunburstTaxo']) {
      expect(stat(k).table).toEqual({ mode: 'projetee', mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] })
      const t = stat(k).dataExtractor!(commune(OBSERVATIONS), CATALOGUE, filtres())
      expect(t.headers.slice(-2)).toEqual([LIBELLE_MESURE.nb_obs, LIBELLE_MESURE.nb_especes])
    }
  })

  it('treeTaxo : projetee en Nb d’espèces, avec extracteur (fin de « absente »)', () => {
    expect(stat('treeTaxo').table).toEqual({ mode: 'projetee', mesure: 'nb_especes' })
    const t = stat('treeTaxo').dataExtractor!(commune(OBSERVATIONS), CATALOGUE, filtres(), { chemin: ['Animalia'] })
    expect(t.headers.at(-1)).toBe(LIBELLE_MESURE.nb_especes)
    expect(t.rows.every((r) => r[0] === 'Animalia')).toBe(true)
  })

  it('aucune donnée : une table vide, jamais null (le contrat DataExtractorFn)', () => {
    for (const k of ['treemapTaxo', 'sunburstTaxo', 'treeTaxo']) {
      expect(stat(k).dataExtractor!(commune([]), CATALOGUE, filtres())).toEqual({ headers: [], rows: [] })
    }
  })
})

describe('aides du registre (D6-6)', () => {
  it('Treemap et Sunburst sont proportionnels au nombre d’observations, plus d’espèces', () => {
    for (const k of ['treemapTaxo', 'sunburstTaxo']) {
      expect(stat(k).info!.method).toContain("proportionnelle au nombre d'observations")
      expect(stat(k).info!.method).not.toContain("proportionnelle au nombre d'espèces")
    }
  })
})
