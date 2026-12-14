// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { createContext, useContext } from 'react'
import { DEFAULT_RADIAL_DEPTH, type RadialDepth } from '@/lib/especes/radialTreeDepth'

/**
 * Story 26-11 (T4 / **D4**) — **canal de la profondeur tenant jusqu'à la seule représentation qui
 * en a une.** Provider posé par `EspecesPageClient`, alimenté par la configuration **déjà résolue
 * côté serveur** ; la Couronne consomme, les 6 autres représentations ignorent.
 *
 * ⭐ **Pourquoi un Context et pas une prop — les trois autres voies ont été écartées, nommément :**
 *
 * | Voie | Verdict |
 * |---|---|
 * | Élargir `RepresentationProps` d'une prop optionnelle | ⚠️ Ça compile, mais ça **modifie le contrat des 7 représentations pour les besoins d'une seule** — exactement ce que l'axe INV-B interdit |
 * | Prop sur `RepresentationHostProps`, forwardée | ⛔ Le host devrait savoir **quelle** repr en a besoin ⇒ `if (repr === 'radial')` ⇒ **viole INV-A** (« zéro switch au rendu ») |
 * | Lire `admin_config` côté client | ⛔ Client Component, pas de `pool` — et un fetch de plus au montage, donc un FOUC |
 * | ✅ **Ce Context** | Zéro modification du contrat, zéro modification du host, INV-A et INV-B intacts |
 *
 * **Précédents exacts dans le projet** : `PanZoomScaleContext` / `PanZoomZoomContext`
 * (`PanZoomViewport.tsx`) et `ChartRenderContext` — un contexte présentationnel local, consommé par
 * les seuls composants concernés.
 *
 * ⚠️ **Le défaut du contexte est le RANG SOUHAITÉ, pas la profondeur effective.** Le clamp par le
 * budget se fait **à la lecture**, dans la représentation, parce que lui seul connaît la taille
 * réelle du catalogue monté. Résoudre ici produirait la même valeur sur toutes les instances — c'est
 *-à-dire exactement le chiffre faux que `measureSkeletons` existe pour éviter.
 */
const RadialDepthContext = createContext<RadialDepth>(DEFAULT_RADIAL_DEPTH)

export function RadialDepthProvider({
  depth,
  children,
}: {
  depth: RadialDepth
  children: React.ReactNode
}) {
  return <RadialDepthContext.Provider value={depth}>{children}</RadialDepthContext.Provider>
}

/**
 * Rang souhaité du squelette. Hors provider (tests d'intégration `/especes` rendus sans provider,
 * montage isolé d'une repr) ⇒ `DEFAULT_RADIAL_DEPTH` — jamais un throw, jamais une couronne vide.
 */
export function useRadialDepth(): RadialDepth {
  return useContext(RadialDepthContext)
}
