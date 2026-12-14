// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext } from 'react'
import type { RangDegrade } from '@/lib/charts/degradeDesStatistiques'

/**
 * LES RANGS DU DÉGRADÉ DE LA PAGE (story `backlog-sommaire-17`, D17-2) : la carte `rangsDuDegrade`
 * de la liste des cases cochées du chipset, dans l'ordre affiché.
 *
 * Contexte de RENDU, jamais un état global (conforme à `docs/store-reference.md`) : posé UNE fois par hôte
 * (`TerritoirePageClient`, `FicheEspeceExplorable`, `FicheTaxonSupraExplorable`) autour de tout ce
 * qu'il rend, et lu par la pilule (`PilulesSection`). Le contexte traverse les portails du sommaire
 * flottant et du menu de la page. Absent : une carte vide, la pilule enfoncée prend le milieu du
 * dégradé.
 */
const AUCUN_RANG: ReadonlyMap<string, RangDegrade> = new Map()

const RangsDegradeContext = createContext<ReadonlyMap<string, RangDegrade>>(AUCUN_RANG)
export const RangsDegradeProvider = RangsDegradeContext.Provider

export function useRangsDegrade(): ReadonlyMap<string, RangDegrade> {
  return useContext(RangsDegradeContext)
}
