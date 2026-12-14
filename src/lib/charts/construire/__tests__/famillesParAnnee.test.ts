// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `construireBumpFamilles`, `construireAreaBumpFamilles` (story `backlog-vue-tableau-5`, D5-1, AC2) :
 * les séries des familles dessinées, partagées par les graphiques et leur Vue tableau.
 */
import { describe, it, expect } from 'vitest'
import { construireAreaBumpFamilles, construireBumpFamilles, ANNEES_MIN_BUMP } from '../famillesParAnnee'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE, NON_RENSEIGNE } from '@/lib/charts/projeterTable'
import type { SpeciesData } from '@/utils/dataJoiner'
import type { SyntheseInsee } from '@/types'
import { commune, espece, filtres, obs } from './fixturesTerritoire'

const OISEAU = { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes' }

/** Douze familles : la 12ᵉ (Fam12) est hors du top 10. */
const CATALOGUE = new Map<string, SpeciesData>(
  Array.from({ length: 12 }, (_, i) => {
    const cd = String(1000 + i)
    return [cd, espece(cd, `Sp ${i + 1}`, '', { ...OISEAU, famille: `Fam${String(i + 1).padStart(2, '0')}` })] as [string, SpeciesData]
  }),
)

const en = (an: number, o: SyntheseInsee): SyntheseInsee => ({ ...o, 'An Obs': an })

/** Fam01 domine, Fam02 la dépasse en 2021 ; Fam03 manque en 2021 ; Fam11 et Fam12 sont hors du top 10. */
const OBSERVATIONS: SyntheseInsee[] = Array.from({ length: 12 }, (_, i) => {
  const cd = String(1000 + i)
  const poids = 120 - i * 10
  return [2020, 2021, 2022]
    .filter((an) => !(i === 2 && an === 2021))
    .map((an) => en(an, obs(cd, poids + (an === 2021 && i === 1 ? 15 : 0), cd)))
}).flat()

const COMMUNE = commune(OBSERVATIONS)
const extracteur = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!.dataExtractor!

describe('construireBumpFamilles', () => {
  it('le top 10 des familles, rang par année ; une année sans observation n’a pas de rang', () => {
    const { series } = construireBumpFamilles(OBSERVATIONS, CATALOGUE, filtres())
    // Par total décroissant : Fam03 (deux années seulement) recule derrière Fam06.
    expect(series.map((s) => s.id)).toEqual(['Fam01', 'Fam02', 'Fam04', 'Fam05', 'Fam06', 'Fam03', 'Fam07', 'Fam08', 'Fam09', 'Fam10'])
    const parId = new Map(series.map((s) => [s.id, s.data]))
    expect(parId.get('Fam02')).toEqual([{ x: 2020, y: 2 }, { x: 2021, y: 1 }, { x: 2022, y: 2 }])
    expect(parId.get('Fam03')![1]).toEqual({ x: 2021, y: null })
  })

  it('la famille surlignée reste dessinée hors du top 10 ; le filtre de famille ne retire aucune famille', () => {
    const { series } = construireBumpFamilles(OBSERVATIONS, CATALOGUE, filtres({ selectedFamille: 'Fam12' }))
    expect(series.map((s) => s.id)).toContain('Fam12')
    expect(series.length).toBe(11)
  })
})

describe('construireAreaBumpFamilles', () => {
  it('le volume par année, zéro les années sans observation', () => {
    const { series } = construireAreaBumpFamilles(OBSERVATIONS, CATALOGUE, filtres())
    expect(series).toHaveLength(10)
    expect(series.find((s) => s.id === 'Fam03')).toEqual({ id: 'Fam03', data: [{ x: 2020, y: 100 }, { x: 2021, y: 0 }, { x: 2022, y: 100 }] })
  })
})

describe('Vue tableau des familles = graphique (AC2)', () => {
  it('Classement : [Année, Famille, Nom français, Rang, Nb d’observations], une ligne par point dessiné, par année puis rang', () => {
    const t = extracteur('bumpFamilles')(COMMUNE, CATALOGUE, filtres({ selectedFamille: 'Fam12' }))
    // backlog-noms-fr-4 (C4, AC3) : « Nom français » suit la famille ; « Fam01 » n'en a pas.
    expect(t.headers).toEqual(['Année', 'Famille', 'Nom français', LIBELLE_MESURE.rang, LIBELLE_MESURE.nb_obs])
    const { series } = construireBumpFamilles(OBSERVATIONS, CATALOGUE, filtres({ selectedFamille: 'Fam12' }))
    const points = series.flatMap((s) => s.data.filter((d) => d.y !== null))
    expect(t.rows).toHaveLength(points.length)
    expect(t.rows.slice(0, 3)).toEqual([[2020, 'Fam01', NON_RENSEIGNE, 1, 120], [2020, 'Fam02', NON_RENSEIGNE, 2, 110], [2020, 'Fam03', NON_RENSEIGNE, 3, 100]])
    expect(t.rows.filter((r) => r[1] === 'Fam12')).toHaveLength(3)
    expect(t.rows.filter((r) => r[1] === 'Fam11')).toHaveLength(0)
  })

  it('Évolution : [Année, Famille, Nom français, Nb d’observations], sans les zéros de remplissage, même somme', () => {
    const t = extracteur('areaBumpFamilles')(COMMUNE, CATALOGUE, filtres())
    expect(t.headers).toEqual(['Année', 'Famille', 'Nom français', LIBELLE_MESURE.nb_obs])
    const { series } = construireAreaBumpFamilles(OBSERVATIONS, CATALOGUE, filtres())
    const points = series.flatMap((s) => s.data.filter((d) => d.y > 0))
    expect(t.rows).toHaveLength(points.length)
    expect(t.rows.reduce((a, r) => a + Number(r[3]), 0)).toBe(points.reduce((a, d) => a + d.y, 0))
    expect(t.rows[0]).toEqual([2020, 'Fam01', NON_RENSEIGNE, 120])
  })

  it(`moins de ${ANNEES_MIN_BUMP} années : le graphique ne dessine rien, la table non plus`, () => {
    const deuxAns = OBSERVATIONS.filter((o) => o['An Obs'] !== 2022)
    for (const cle of ['bumpFamilles', 'areaBumpFamilles']) {
      expect(extracteur(cle)(commune(deuxAns), CATALOGUE, filtres()).rows).toEqual([])
    }
  })
})
