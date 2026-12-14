// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import { ATTR_RACINE_CURSEUR } from '@/lib/charts/curseurGraphique'

/**
 * Epic 23 (story 23-1) — SOCLE : cadre présentationnel PARTAGÉ par les représentations
 * de l'arbre du vivant (`/especes`). Matérialise le wrapper commun **prouvé-par-consommation**
 * extrait de la branche mode espèce de `TreeTaxonomique` : conteneur `position:relative` à
 * hauteur pleine (`minHeight` plancher) + slot `overlay` rendu **hors du `transform`** de
 * zoom (tooltip à taille constante quel que soit le zoom).
 *
 * ⚠️ **Volontairement minimal (anti-YAGNI, leçon Epic 18)** : aucune API paramétrique pour
 * des représentations futures, aucun état de vue partagé. Le contenu (arbre `<Tree>` sous
 * `<PanZoomViewport>`, table 23-2, …) est passé en `children` — le Frame **ne connaît pas**
 * `@nivo/tree` ni `PanZoomViewport` (outil opt-in importé par la repr, audit §D-3).
 *
 * Position de l'`overlay` : le tooltip est positionné (`position:absolute`, coords calculées
 * par `useOverlayTooltip`) relativement à CE conteneur `relative`. En 23-1, `children` =
 * `<PanZoomViewport w-full h-full>` occupe exactement la boîte du Frame (origine 0,0, même
 * taille) ⇒ les coordonnées `left/top` de l'overlay tombent au même point écran qu'avant
 * (parité visuelle ; le flip taille-agnostique borne déjà l'overlay dans la vue).
 */
export interface RepresentationFrameProps {
  /** Plancher de hauteur du cadre (px) — anti-effondrement quand la vue est courte. */
  minHeight: number
  /** Ref optionnelle sur le conteneur (repositionnement / mesure — parité `especeContainerRef`). */
  containerRef?: React.Ref<HTMLDivElement>
  /** Overlay rendu HORS transform de zoom (tooltip taille constante, R5). Optionnel. */
  overlay?: React.ReactNode
  children: React.ReactNode
}

export default function RepresentationFrame({
  minHeight,
  containerRef,
  overlay,
  children,
}: RepresentationFrameProps) {
  return (
    // Racine du curseur des éléments cliquables (backlog-cliquables-4, `curseurGraphique.ts`).
    <div ref={containerRef} style={{ position: 'relative', height: '100%', minHeight }} {...{ [ATTR_RACINE_CURSEUR]: '' }}>
      {children}
      {overlay}
    </div>
  )
}
