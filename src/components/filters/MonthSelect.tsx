// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Dropdown MOIS partagé fiche↔territoire — primitive PRÉSENTATIONNELLE pure (story 18-21).
 *
 * Couche `src/components/filters/` : DUMB (props + callbacks), ZÉRO import de store/action
 * (garde-fou `storeAgnostic.test.ts`). Enveloppe le `CustomSelect` multi déjà partagé en le
 * configurant pour les mois (libellés `formatMonthLong`, `countLabel="mois"`) → une seule
 * source de présentation du contrôle MOIS. Le territoire conserve son dropdown (bascule pure
 * de composant, markup byte-identique) ; la FICHE passe des chips inline (tronqués au wrap,
 * bug jan→oct) à ce MÊME dropdown — c'est l'amélioration visée par la parité (AC1).
 *
 * Le store est câblé par chaque consommateur : `FilterBar` (singleton territoire,
 * `applyFilterEvent`/`removeFilter` mois) et `FicheFiltres` (factory fiche, axe `temporal`).
 * `value`/`onToggle`/`onClear` sont des props pures — aucun store ne traverse ce fichier.
 */

import React from 'react'
import CustomSelect from '../CustomSelect'
import { formatMonthLong } from '@/utils/formatters'

const ALL_MONTHS = Array.from({ length: 12 }, (_, i) => i + 1)

export interface MonthSelectProps {
  /** Mois (1-12) sélectionnés. */
  value: number[]
  /** Toggle d'un mois (1-12). */
  onToggle: (mois: number) => void
  /** Clear de la sélection — affiche le × du trigger dès qu'un mois est actif (parité territoire). */
  onClear?: () => void
  /** Sous-ensemble de mois proposés (défaut 1..12). Fiche : `availableMonths`. */
  months?: number[]
  /** Classe du conteneur (défaut `shrink-0 min-w-max`, forme territoire). */
  className?: string
}

export default function MonthSelect({
  value,
  onToggle,
  onClear,
  months = ALL_MONTHS,
  className = 'shrink-0 min-w-max',
}: MonthSelectProps) {
  return (
    <CustomSelect
      multi
      placeholder="Mois d'observation"
      options={months.map((m) => ({ value: String(m), label: formatMonthLong(m) }))}
      onChange={() => {}}
      selected={value}
      onToggle={(v) => onToggle(parseInt(v, 10))}
      onClear={onClear}
      countLabel="mois"
      className={className}
    />
  )
}
