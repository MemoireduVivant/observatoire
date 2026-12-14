// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story `backlog-arbre-couleurs-3` (D3-8) : les réglages de couleur de l'arbre du vivant RÉSOLUS,
 * côté client.
 *
 * Patron de `ChargementProvider` : le RootLayout lit déjà `getAdminConfigForRequest()`, il pose ici
 * `resolveReglagesArbre(resolveTheme(config.theme))`, zéro lecture de base de plus. Le `?preview=` y
 * passe avec le reste du thème (chaque champ de `themeSchema` est prévisualisable). Les valeurs non
 * couleur n'arrivent pas par les variables CSS : `resolveThemeVars` n'émet que des couleurs.
 *
 * Lu par `useReglagesArbre()` dans les cinq `*Representation` de l'accueil Espèce, passé aux charts
 * en prop `reglages`, puis à `colorForNode` et aux constructeurs.
 *
 * Sans provider (tests isolés, `global-error.tsx`) : le défaut, une couleur par grand groupe, jamais
 * une exception.
 */
import { createContext, useContext } from 'react'
import { REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from '@/lib/especes/reglagesArbre'

const ReglagesArbreContext = createContext<ReglagesArbre>(REGLAGES_ARBRE_DEFAUT)

export function ReglagesArbreProvider({
  valeur,
  children,
}: {
  /** La valeur **RÉSOLUE** (`resolveReglagesArbre`), jamais la brute : les replis sont l'affaire du noyau. */
  valeur: ReglagesArbre
  children: React.ReactNode
}) {
  return <ReglagesArbreContext.Provider value={valeur}>{children}</ReglagesArbreContext.Provider>
}

/** Les réglages de couleur de l'arbre du tenant, ou le défaut hors provider. */
export function useReglagesArbre(): ReglagesArbre {
  return useContext(ReglagesArbreContext)
}
