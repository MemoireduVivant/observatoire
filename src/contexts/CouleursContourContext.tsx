// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext } from 'react'
import { couleursContourTheme, type CouleursContour } from '@/lib/polygonOutline'

/**
 * Les deux couleurs de contour du thème du tenant (`polygon_color_light` / `polygon_color_dark`),
 * pour les cartes qui ne lisent pas le store : fiches et export des pages territoire (story
 * `backlog-admin-28`). Résolues côté serveur par `couleursContourTheme(adminConfig.theme)`, donc
 * preview compris. Chaque carte choisit son ton selon son fond.
 *
 * Un contexte de RENDU, pas un état, patron de `EpaisseurContoursContext`. La carte d'accueil et
 * celle de la page territoire, elles, lisent le thème dans le store : leur fond change au clic.
 *
 * Hors fournisseur : les défauts du thème. ⚠️ Ce repli est silencieux : la garde
 * `epaisseurContoursCablage.test.ts` tient le câblage.
 */
const CouleursContourContext = createContext<CouleursContour>(couleursContourTheme(null))
export const CouleursContourProvider = CouleursContourContext.Provider

export function useCouleursContour(): CouleursContour {
  return useContext(CouleursContourContext)
}
