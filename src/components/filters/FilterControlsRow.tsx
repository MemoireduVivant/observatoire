// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Rangée de CONTRÔLES de filtre — primitive de LAYOUT partagée fiche↔territoire (story 18-39).
 *
 * Couche `src/components/filters/` : DUMB (props + children), ZÉRO import de store/action
 * (garde-fou `storeAgnostic.test.ts`). C'est la SOURCE UNIQUE de la recette de layout
 * « contenu centré + passage à la ligne » de la barre de filtres :
 *   `flex flex-wrap items-center justify-center gap-3`
 * (recette d'origine `FilterBar.tsx` — le territoire la possédait déjà, la fiche la recopiait
 * « à l'œil » avec un autre alignement `sm:justify-between` + labels gris empilés). En faisant
 * passer LES DEUX barres par CE composant, la peau ne peut plus diverger par construction
 * (décision A, story 18-39) : un test source (`sharedLayoutPrimitive.test.ts`) verrouille que
 * `FilterBar` ET `FicheFiltres` montent ce même atome (décision B, verrou anti-contournement).
 *
 * NB : ne porte QUE le cluster de contrôles. La charpente d'en-tête (`justify-between`
 * territoire vs cadre empilé fiche) reste distincte — sa fusion est différée (18-21).
 */

import React, { type ReactNode } from 'react'

/** Recette de layout « centré + wrap » — source unique partagée (décision A/B, 18-39). */
export const FILTER_CONTROLS_ROW_CLASS = 'flex flex-wrap items-center justify-center gap-3'

export interface FilterControlsRowProps {
  children: ReactNode
  /** `id` du conteneur (territoire : `'filterbar-collapsible'` pour l'`aria-controls` du chevron). */
  id?: string
  /** Replie le conteneur (territoire : `hidden={!isOpen}`). */
  hidden?: boolean
  /** Classe ADDITIONNELLE concaténée à la recette partagée (territoire ajoute `flex-1`). */
  className?: string
  /** `data-testid` (défaut `'filter-controls-row'`) — repère du verrou de parité. */
  'data-testid'?: string
}

export default function FilterControlsRow({
  children,
  id,
  hidden,
  className = '',
  'data-testid': testId = 'filter-controls-row',
}: FilterControlsRowProps) {
  return (
    <div
      id={id}
      hidden={hidden}
      data-testid={testId}
      className={`${FILTER_CONTROLS_ROW_CLASS} ${className}`.trim()}
    >
      {children}
    </div>
  )
}
