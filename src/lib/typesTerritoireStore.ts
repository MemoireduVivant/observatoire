// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { useAppStore } from '@/store/useAppStore'
import { libelleType } from './typesTerritoire'

/**
 * Le libellé d'un type lu dans la liste résolue du store (story `backlog-territoires-5`, D5-8),
 * pour les rendus qui ne sont pas des composants abonnés : les documents PDF, générés au clic.
 * Store non initialisé : le libellé du code pour un historique, un repli neutre sinon, jamais
 * l'identifiant brut.
 */
export function libelleTypeDepuisStore(type: string, nombre: 'pluriel' | 'singulier'): string {
  return libelleType(type, useAppStore.getState().typesTerritoire ?? [], nombre)
}
