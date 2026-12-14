// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story `backlog-chargement-orbes` (D2) : le réglage de chargement RÉSOLU, côté client.
 *
 * Patron de `ProvenanceProvider` : le RootLayout lit déjà `getAdminConfigForRequest()`, il pose ici
 * `resolveChargement(resolveTheme(config.theme))`, zéro lecture de base de plus. Le `?preview=` y
 * passe avec le reste du thème (chaque champ de `themeSchema` est prévisualisable).
 *
 * L'aperçu de `/admin/couleurs` en pose un second autour de sa roue, alimenté par le BROUILLON
 * (même noyau) : le changement se voit avant l'enregistrement.
 *
 * Sans provider (tests isolés, `global-error.tsx`, qui remplace le RootLayout) : le défaut statu quo,
 * la roue, jamais une exception.
 */
import { createContext, useContext } from 'react'
import { REGLAGE_CHARGEMENT_DEFAUT } from '@/lib/chargement/defaut'
import type { ReglageChargement } from '@/lib/chargement/reglage'

const ChargementContext = createContext<ReglageChargement>(REGLAGE_CHARGEMENT_DEFAUT)

export function ChargementProvider({
  valeur,
  children,
}: {
  /** La valeur **RÉSOLUE** (`resolveChargement`), jamais la brute : les replis sont l'affaire du noyau. */
  valeur: ReglageChargement
  children: React.ReactNode
}) {
  return <ChargementContext.Provider value={valeur}>{children}</ChargementContext.Provider>
}

/** Le réglage de chargement du tenant, ou la roue statu quo hors provider. */
export function useChargement(): ReglageChargement {
  return useContext(ChargementContext)
}
