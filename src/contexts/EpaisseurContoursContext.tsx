// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext } from 'react'
import { FACTEUR_CONTOUR_DEFAUT, type FacteurContour } from '@/lib/polygonOutline'

/**
 * Le facteur d'épaisseur des contours réglé par l'admin, pour les cartes hors de l'accueil : page
 * territoire, comparaison, leurs exports, fiches (story `backlog-admin-27`). Résolu côté serveur
 * par `resolveOutlineWidthFactor(adminConfig.choropleth_style)`, donc preview compris.
 *
 * Un contexte de RENDU, pas un état, patron de `FondCarteContext` : une valeur sérialisée par la
 * page, jamais écrite par le client. La carte d'accueil, elle, lit le store (`mapSlice`).
 *
 * Hors fournisseur : 1, l'épaisseur d'avant le réglage. ⚠️ Ce repli est silencieux : la garde
 * `epaisseurContoursCablage.test.ts` tient le câblage.
 */
const EpaisseurContoursContext = createContext<FacteurContour>(FACTEUR_CONTOUR_DEFAUT)
export const EpaisseurContoursProvider = EpaisseurContoursContext.Provider

export function useEpaisseurContours(): FacteurContour {
  return useContext(EpaisseurContoursContext)
}
