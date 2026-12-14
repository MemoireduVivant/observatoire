// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-14b` (AC9b) : les clés en conflit d'un 409 se nomment par `LIBELLE_SECTION`,
 * la table du bandeau du bac à sable, sans recopie.
 */
import { describe, it, expect } from 'vitest'
import { LIBELLE_SECTION, libellesSections } from '@/lib/previewCharge'

describe('libellesSections', () => {
  it('nomme chaque clé en langage produit, clés logiques comprises, dans l’ordre reçu', () => {
    expect(libellesSections(['layers_config', 'features_territoire'])).toEqual([
      LIBELLE_SECTION.layers_config,
      LIBELLE_SECTION.features_territoire,
    ])
  })

  it('deux clés au même nom ne le disent qu’une fois', () => {
    expect(libellesSections(['kpi_placement', 'kpi_placement_surface'])).toEqual([LIBELLE_SECTION.kpi_placement])
  })

  it('une clé de la chaîne de prototype ne rend jamais une fonction', () => {
    for (const l of libellesSections(['constructor', 'toString'])) expect(typeof l).toBe('string')
  })
})
