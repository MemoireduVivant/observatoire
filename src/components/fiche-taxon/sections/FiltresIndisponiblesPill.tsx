// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Pilule GRISÉE « Filtres indisponibles » (story 18-33 → généralisée 18-34, P7.3).
 *
 * SOURCE UNIQUE du signal d'honnêteté « mode dégradé volume » : quand la matière grain-ligne est
 * SAUTÉE (`isGrainSkipped` — `nb_obs ≥ DONNEES_TROP_VOLUMINEUSES_THRESHOLD`, Columbidae 107 k) ET
 * qu'un filtre UTILISATEUR est posé, une surface re-dérivable ne PEUT PAS honorer le filtre. Au lieu
 * d'un chip actif-mais-inerte (mensonge), elle affiche CETTE pilule grisée non-cliquable.
 *
 * Extraite de la copie inline de `TaxonEspecesTable` (18-33) pour que les 3 cartes annuelles
 * (`observationsAnnuelles`/`richesseAnnuelle`/`fiche.accumulationObs`), le KPI taxon, les cubes
 * statuts/composition, la carte et la table espèces partagent EXACTEMENT le même rendu (un seul
 * signal honnête, jamais deux pilules divergentes).
 *
 * Story 18-38 (AC3) : le libellé est désormais CANONIQUE et unique (`ficheDegradeMessages`) — la
 * surcharge par surface (« de la liste » / « de la carte ») a été SUPPRIMÉE. Seul `testId` reste
 * configurable (ancrage E2E par surface) ; `ariaLabel` garde le défaut canonique partout.
 */
import React from 'react'
import { Ban } from 'lucide-react'
import {
  FILTRES_INDISPONIBLES_LABEL,
  FILTRES_INDISPONIBLES_TITLE,
  FILTRES_INDISPONIBLES_ARIA,
} from '@/lib/fiches/ficheDegradeMessages'

export interface FiltresIndisponiblesPillProps {
  /** `data-testid` (défaut `grain-skipped`). La table espèces conserve `especes-grain-skipped` (18-33). */
  testId?: string
  /**
   * Libellé a11y — défaut = message CANONIQUE partagé (`FILTRES_INDISPONIBLES_ARIA`, 18-38, AC3).
   * Laisser le défaut : un seul message sur toutes les surfaces grisées (ne plus surcharger par
   * surface — la divergence « de la liste » / « de la carte » a été supprimée en 18-38).
   */
  ariaLabel?: string
}

export default function FiltresIndisponiblesPill({
  testId = 'grain-skipped',
  ariaLabel = FILTRES_INDISPONIBLES_ARIA,
}: FiltresIndisponiblesPillProps) {
  return (
    <span
      data-testid={testId}
      title={FILTRES_INDISPONIBLES_TITLE}
      aria-label={ariaLabel}
      className="inline-flex items-center justify-center gap-1 h-6 text-xs font-medium rounded-full px-2 whitespace-nowrap cursor-not-allowed text-gray-400 border border-gray-300"
    >
      <Ban size={12} aria-hidden="true" />
      <span className="hidden sm:inline">{FILTRES_INDISPONIBLES_LABEL}</span>
    </span>
  )
}
