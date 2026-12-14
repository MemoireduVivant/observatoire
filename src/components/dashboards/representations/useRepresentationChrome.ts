// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { useCallback, useState } from 'react'

/**
 * Epic 23 (story 23-1) — SOCLE : hook de chrome PARTAGÉ des représentations de l'arbre
 * du vivant. **Pur de store** (aucun `useAppStore`) et **agnostique du rendu** (générique
 * sur `N`, le payload du nœud survolé — @nivo/tree pour la repr arbre, une ligne de table
 * pour 23-2). C'est la seule dérivation réellement partageable, prouvée-par-consommation,
 * extraite de `TreeTaxonomique` en 23-1 : la **gestion d'état + positionnement du tooltip
 * overlay** (état `{node, x, y, flipX, flipY}` + handlers).
 *
 * ⚠️ **Contenu minimal assumé (honnêteté > abstraction creuse — AC5)** : en 23-1, la
 * « dérivation de sélection active » candidate n'existe PAS encore côté consommateur
 * (`RepresentationProps.activeSelection` est écrit mais pas encore consommé, AC6) — l'ajouter
 * serait spéculatif (anti-YAGNI, `sharesViewState` hors v1). Le hook s'en tient donc au
 * tooltip overlay. La 2ᵉ dérivation partagée sera montée quand un 2ᵉ consommateur la prouvera.
 *
 * Le calcul de flip est **taille-agnostique** : `flipX/flipY` décident seulement QUAND
 * basculer le tooltip vers le haut/gauche (place restante < empreinte estimée), pas la
 * taille rendue — l'overlay recule ensuite de sa propre largeur/hauteur (`translate(-100%)`).
 * Le `rect` de la vue est passé en paramètre (jamais lu du DOM ici) → découplé de
 * `PanZoomViewport` / de toute source de rect.
 */

/** État du tooltip overlay (générique sur le payload du nœud survolé). */
export interface OverlayTooltipState<N> {
  node: N
  /** Coordonnées (px) relatives au coin haut-gauche de la vue. */
  x: number
  y: number
  /** Basculer vers la gauche / le haut (place insuffisante à droite / en bas). */
  flipX: boolean
  flipY: boolean
}

/** Rectangle de la vue de référence (sous-ensemble structurel d'un `DOMRect`). */
export interface OverlayViewportRect {
  left: number
  top: number
  width: number
  height: number
}

export interface UseOverlayTooltipOptions {
  /** Décalage (px) du tooltip par rapport au curseur. */
  cursorOffset?: number
  /** Empreinte horizontale estimée (px) — seuil de flipX, pas une taille rendue. */
  estWidth?: number
  /** Empreinte verticale estimée (px) — seuil de flipY, pas une taille rendue. */
  estHeight?: number
}

export interface UseOverlayTooltipResult<N> {
  tooltip: OverlayTooltipState<N> | null
  /** Positionne le tooltip au curseur (coords écran) via le `rect` de la vue. `null` ⇒ no-op. */
  positionTooltip: (node: N, clientX: number, clientY: number, rect: OverlayViewportRect | null) => void
  clearTooltip: () => void
}

// Défauts alignés sur les empreintes historiques de `TreeTaxonomique` (le consommateur
// peut les surcharger pour préserver ses valeurs exactes).
const DEFAULT_CURSOR_OFFSET = 14
const DEFAULT_EST_WIDTH = 260
const DEFAULT_EST_HEIGHT = 150

export function useOverlayTooltip<N>(
  options: UseOverlayTooltipOptions = {},
): UseOverlayTooltipResult<N> {
  const {
    cursorOffset = DEFAULT_CURSOR_OFFSET,
    estWidth = DEFAULT_EST_WIDTH,
    estHeight = DEFAULT_EST_HEIGHT,
  } = options
  const [tooltip, setTooltip] = useState<OverlayTooltipState<N> | null>(null)

  const positionTooltip = useCallback(
    (node: N, clientX: number, clientY: number, rect: OverlayViewportRect | null) => {
      if (!rect) return
      const x = clientX - rect.left
      const y = clientY - rect.top
      const flipX = rect.width - x < estWidth + cursorOffset
      const flipY = rect.height - y < estHeight + cursorOffset
      setTooltip({ node, x, y, flipX, flipY })
    },
    [cursorOffset, estWidth, estHeight],
  )

  const clearTooltip = useCallback(() => setTooltip(null), [])

  return { tooltip, positionTooltip, clearTooltip }
}
