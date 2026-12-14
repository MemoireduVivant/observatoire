// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext, type ReactNode } from 'react'

/**
 * Le rendu d'une statistique de fiche, fourni par le binding en mode « titres dans la page » (story
 * `backlog-sommaire-13a-titres-dans-la-page-rendu`, AC14, R13-6).
 *
 * Contexte de RENDU, jamais un état global (conforme à `docs/store-reference.md`) : `FicheCrossFilterBindingBase`,
 * monté UNE fois par fiche, porte tout le câblage du filtrage croisé ; il ne rend plus la grille et
 * expose ici de quoi rendre chaque carte. Le composant de groupes de l'explorable (`GroupesFichePage`)
 * le lit pour les clés de grille, groupe par groupe.
 *
 * `null` (défaut, ou binding inerte) : la grille n'est pas rendue (chargement, données limitées,
 * filtre sans observation). Les en-têtes et les éditoriaux, eux, restent rendus.
 */
export interface RenduStatFiche {
  /** La carte d'une clé de grille, avec ses actions (menu, plein écran, tableau). */
  readonly renderStat: (key: string) => ReactNode
  /**
   * Les clés que la grille ne rend pas faute de données (gate du binding, `gatedOutStatKeys`) :
   * l'étape 2 du noyau, retirées avant l'appariement.
   */
  readonly ecartees: ReadonlySet<string>
}

const RenduStatFicheContext = createContext<RenduStatFiche | null>(null)
export const RenduStatFicheProvider = RenduStatFicheContext.Provider

export function useRenduStatFiche(): RenduStatFiche | null {
  return useContext(RenduStatFicheContext)
}
