// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { expect } from 'vitest'
import { sqlRegistreTypes } from '@/lib/territoireConfigServeur'

/**
 * Un type hors whitelist n'approche pas le SQL des données (story `backlog-territoires-4`, AC7).
 *
 * Depuis la VM générique, un type bien formé qui n'est pas historique se cherche dans le registre
 * publié joint à l'accueil (`resolveTerritoireConfig`, lecture partagée avec la liste des types,
 * story `backlog-territoires-5`) : au plus UNE lecture du registre, mise en cache, dont ni le texte
 * ni les paramètres ne portent le type demandé. Aucune autre requête.
 */
export function attendreSeuleLaCarteDesTypes(mockQuery: { mock: { calls: unknown[][] } }, type: string): void {
  const appels = mockQuery.mock.calls as Array<[string, unknown[]?]>
  expect(appels.length, 'au plus la lecture de la carte des types').toBeLessThanOrEqual(1)
  for (const [sql, params] of appels) {
    expect(sql).toBe(sqlRegistreTypes())
    expect(sql).not.toContain(type)
    expect(JSON.stringify(params ?? [])).not.toContain(type)
  }
}
