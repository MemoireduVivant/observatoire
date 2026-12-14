// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { ReactNode } from 'react'
import { AdminToggle } from './AdminToggle'

/**
 * Longueur maximale, en caractères, d'un « libellé court » : au-delà, la liste reste sur une
 * colonne. Tranché le 2026-10-02 (40) ; réglable à la revue visuelle en ne changeant
 * que cette valeur, les tests la lisent.
 */
export const SEUIL_LIBELLE_COURT = 40

/** Nombre d'interrupteurs à partir duquel la liste peut passer sur deux colonnes. */
export const MIN_ELEMENTS_DEUX_COLONNES = 6

const UNE_COLONNE = 'grid grid-cols-1 gap-3'
const DEUX_COLONNES = 'grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-x-6'

export interface ElementToggleList {
  cle: string
  libelle: string
  aide?: ReactNode
  actif: boolean
  disabled?: boolean
}

/** Compte des caractères : un « é » vaut 1, qu'il soit écrit composé ou décomposé. */
function longueur(libelle: string): number {
  return Array.from(libelle.normalize('NFC')).length
}

export function estLibelleCourt(libelle: string): boolean {
  return longueur(libelle) <= SEUIL_LIBELLE_COURT
}

/**
 * Liste d'interrupteurs d'une carte (règle de grille S3-D4, point 2) : une colonne, et deux
 * colonnes à partir de `lg` seulement quand elle compte au moins 6 interrupteurs à libellé court.
 *
 * Une liste TRIABLE n'utilise pas ce composant : elle reste toujours sur une colonne (point 3).
 */
export function ToggleList({
  elements,
  onChange,
}: {
  elements: ElementToggleList[]
  onChange: (cle: string, suivant: boolean) => void
}) {
  const deuxColonnes =
    elements.length >= MIN_ELEMENTS_DEUX_COLONNES && elements.every((e) => estLibelleCourt(e.libelle))
  return (
    <ul className={deuxColonnes ? DEUX_COLONNES : UNE_COLONNE}>
      {elements.map((e) => (
        <li key={e.cle}>
          <AdminToggle
            libelle={e.libelle}
            aide={e.aide}
            actif={e.actif}
            disabled={e.disabled}
            onChange={(suivant) => onChange(e.cle, suivant)}
          />
        </li>
      ))}
    </ul>
  )
}
