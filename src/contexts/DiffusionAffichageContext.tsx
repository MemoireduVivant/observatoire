// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext } from 'react'
import { DEFAULT_DIFFUSION_AFFICHAGE, type DiffusionAffichage } from '@/lib/diffusionAffichageCore'

/**
 * Ce que la page territoire montre des observations diffusées à une échelle plus large (stories
 * `backlog-sensibilite-7` puis `-11`, clé `diffusion_affichage`). Résolu côté serveur par
 * `resolveDiffusionAffichage(adminConfig.diffusion_affichage)`, donc aperçu du bac à sable compris,
 * et posé ici par les loaders de la page territoire, de la comparaison et de l'intégration. Lu par
 * l'encart, la liste des espèces, les graphiques hachurés et la carte, toujours par un prédicat.
 *
 * Un contexte de RENDU, pas un état (patron `EpaisseurContoursContext`). Hors fournisseur (fiches,
 * tests) : les quatre signaux, le défaut de la clé. ⚠️ Ce repli est silencieux : la garde
 * `diffusionAffichageCablage.test.ts` tient le câblage des pages.
 */
const DiffusionAffichageContext = createContext<DiffusionAffichage>(DEFAULT_DIFFUSION_AFFICHAGE)
export const DiffusionAffichageProvider = DiffusionAffichageContext.Provider

export function useDiffusionAffichage(): DiffusionAffichage {
  return useContext(DiffusionAffichageContext)
}
