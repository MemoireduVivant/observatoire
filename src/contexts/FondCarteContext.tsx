// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext } from 'react'
import { fondCarteTenant, type FondCarteTenant } from '@/lib/basemapConfig'
import { MAPTILER_CONFIG } from '@/config/maptiler'

/**
 * Le fond de plan des cartes de fiche : celui du tenant, résolu côté serveur par
 * `fondCarteTenant(adminConfig.basemaps, MAPTILER_CONFIG.apiKey)` et posé par `FicheTaxon` (backlog-carte-credits-4, AC1).
 *
 * Un contexte de RENDU, pas un état : une valeur sérialisée par la page, jamais écrite par la
 * fiche. Il évite de percer `fondCarte` à travers les neuf composants qui séparent la page de
 * `EspeceMap` dans les deux branches (espèce et taxon supra).
 *
 * Hors fournisseur : le défaut du produit (`fondCarteTenant(null, …)`, Positron). ⚠️ Ce repli
 * est silencieux : la garde `fondCarteFicheCablage.test.ts` tient le câblage.
 */
const FondCarteContext = createContext<FondCarteTenant>(fondCarteTenant(null, MAPTILER_CONFIG.apiKey))
export const FondCarteProvider = FondCarteContext.Provider

export function useFondCarte(): FondCarteTenant {
  return useContext(FondCarteContext)
}
