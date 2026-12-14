// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Profil biodiversité (Radar) et Profil multi-axes familles (story `backlog-vue-tableau-7`, T4 ;
 * AC1, AC2) : les tables donnent les valeurs BRUTES derrière le dessin normalisé, filtres compris,
 * et le Profil multi-axes rend une ligne par famille dessinée, même une famille d'une espèce.
 */
import { describe, it, expect } from 'vitest'
import { valeursBrutesRadar } from '../radar'
import { construireProfilFamilles } from '../profilFamilles'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'
import { CATALOGUE_CAPTURE, COMMUNE_CAPTURE, FILTRES_CAPTURE, OBSERVATIONS_CAPTURE } from './fixtureCapture'
import { filtres } from './fixturesTerritoire'

const stat = (cle: string) => STATS_REGISTRY.find((s) => s.key === cle)!

describe('Profil biodiversité (Radar)', () => {
  it('valeurs brutes sur les observations filtrées (CR + Chordés), espèces repliées', () => {
    const v = valeursBrutesRadar(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)!
    // Six espèces comptables (la sous-espèce repliée, le genre hors richesse), 93 observations,
    // six familles, une année d'observation.
    expect(v).toMatchObject({ nb_esp: 6, nb_obs: 93, diversite_taxonomique: 6, anciennete_obs: 1 })
  })

  it('table = axes : [Axe, <territoire>], la valeur brute (pas la normalisée), l’unité dans l’axe', () => {
    const v = valeursBrutesRadar(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)!
    const t = stat('radarComparaison').dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(stat('radarComparaison').table.mode).toBe('projetee')
    expect(t.headers).toEqual(['Axe', 'Commune'])
    expect(t.rows).toEqual([
      ["Richesse spécifique (nb d'espèces)", v.nb_esp],
      ['Abondance (nb obs)', v.nb_obs],
      ['Espèces menacées (%)', v.taux_menacees],
      ['Diversité taxonomique (nb de familles)', v.diversite_taxonomique],
      ['Ancienneté (nb années)', v.anciennete_obs],
    ])
  })

  it('aucune espèce : rien à dessiner, table vide', () => {
    expect(valeursBrutesRadar([], CATALOGUE_CAPTURE, filtres())).toBeNull()
    expect(stat('radarComparaison').dataExtractor!({ ...COMMUNE_CAPTURE, observations: [] }, CATALOGUE_CAPTURE, filtres()).rows).toEqual([])
  })
})

describe('Profil multi-axes familles', () => {
  it('une ligne par famille dessinée, même d’une espèce (la capture : 6 familles d’une espèce)', () => {
    const p = construireProfilFamilles(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(p.data.map((d) => d.id)).toEqual(['Scolopacidae', 'Charadriidae', 'Mustelidae', 'Anguillidae', 'Alosidae', 'Pelobatidae'])
    expect(p.data.every((d) => d._raw.nb_esp === 1)).toBe(true)
  })

  it('la famille posée surligne seulement', () => {
    const avec = construireProfilFamilles(OBSERVATIONS_CAPTURE, CATALOGUE_CAPTURE, { ...FILTRES_CAPTURE, selectedFamille: 'Mustelidae' })
    expect(avec.data.map((d) => d.id)).toHaveLength(6)
  })

  it('table : [Famille, Nom français, une colonne par axe], valeurs brutes (non normalisées)', () => {
    const t = stat('parallelCoordFamilles').dataExtractor!(COMMUNE_CAPTURE, CATALOGUE_CAPTURE, FILTRES_CAPTURE)
    expect(stat('parallelCoordFamilles').table.mode).toBe('projetee')
    // backlog-noms-fr-4 (C4) : « Nom français » suit la famille, avant les axes (C2).
    expect(t.headers).toEqual([
      'Famille', 'Nom français', LIBELLE_MESURE.nb_especes, LIBELLE_MESURE.nb_obs, LIBELLE_MESURE.nb_statuts, LIBELLE_MESURE.nb_mois, LIBELLE_MESURE.nb_annees,
    ])
    expect(t.rows).toHaveLength(6)
    // Scolopacidae : une espèce (la sous-espèce repliée), 49 observations (genre compris).
    expect(t.rows[0]).toEqual(['Scolopacidae', 'Scolopacidés', 1, 49, 0, 0, 1])
  })
})
