// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Bouton « Tout effacer » — primitive PRÉSENTATIONNELLE pure (story 18-20).
 *
 * Couche `src/components/filters/` : DUMB (props + callbacks), ZÉRO import de store/action.
 * Le consommateur câble `onClick` sur SON action de reset (`clearFilters` côté territoire,
 * `reset` côté fiche) — aucun store ne traverse ce fichier (frontière Epic 15 AD1/CS4).
 *
 * ⚠️ FIDÉLITÉ PIXEL (18-20) — divergences actuelles reproduites À L'IDENTIQUE via props,
 * NON unifiées (→ 18-21) : côté fiche le bouton porte `type="button"`, un `aria-label`
 * distinct (« Effacer tous les filtres », pour ne pas collisionner avec le « Tout effacer »
 * de `FicheStatsToggle` sur la même page) et `sm:ml-auto` ; côté territoire aucun des trois.
 */

import React from 'react'

export interface ClearAllButtonProps {
  onClick: () => void
  /** Libellé visible (défaut « Tout effacer »). */
  label?: string
  /** Nom accessible distinct (forme fiche). Omis ⇒ pas d'attribut (forme territoire). */
  'aria-label'?: string
  /**
   * Infobulle native. Omis ⇒ pas d'attribut (formes historiques territoire/fiche inchangées).
   * Ajouté par la story `backlog-popover-filtres-ordre-libelles-tout-effacer` (AC7) : dans le
   * popover, le nom accessible ET l'infobulle doivent dire la PORTÉE (« de la page »), parce que
   * l'action déborde le champ de vision du popover.
   */
  title?: string
  /** `type` HTML. Omis ⇒ pas d'attribut (forme territoire, défaut navigateur `submit`). */
  type?: 'button' | 'submit'
  /** Classe d'alignement insérée AVANT `bg-gradient-primary` (fiche : `sm:ml-auto`). */
  alignClass?: string
  disabled?: boolean
}

export default function ClearAllButton({
  onClick,
  label = 'Tout effacer',
  'aria-label': ariaLabel,
  title,
  type,
  alignClass,
  disabled,
}: ClearAllButtonProps) {
  const className =
    `text-xs px-3 py-1 rounded-full text-white font-medium transition-all hover:shadow-lg shrink-0 w-full sm:w-auto${
      alignClass ? ` ${alignClass}` : ''
    } bg-gradient-primary`

  return (
    <button
      {...(type ? { type } : {})}
      onClick={onClick}
      {...(ariaLabel ? { 'aria-label': ariaLabel } : {})}
      {...(title ? { title } : {})}
      disabled={disabled}
      className={className}
    >
      {label}
    </button>
  )
}
