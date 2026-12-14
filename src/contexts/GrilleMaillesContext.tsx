// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext } from 'react'

/**
 * La base sert-elle la grille de mailles des fiches ? Lu côté serveur par
 * `grilleMailleServiePresente()` (`@/lib/grilleMaillesServeur`) et posé par `FicheTaxon`
 * (story `backlog-carte-fiche-sans-grille-maille`, D4).
 *
 * Un contexte de RENDU, pas un état : une valeur sérialisée par la page, jamais écrite par la
 * fiche. Il évite de percer la valeur à travers les étages qui séparent la page de `EspeceMap`.
 *
 * Hors fournisseur : `true`, le statu quo d'avant la story (embed, tests, tout rendu hors page).
 */
const GrilleMaillesContext = createContext<boolean>(true)
export const GrilleMaillesProvider = GrilleMaillesContext.Provider

export function useGrilleMailles(): boolean {
  return useContext(GrilleMaillesContext)
}
