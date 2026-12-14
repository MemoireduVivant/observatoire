// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { useMemo, useCallback, useEffect } from 'react'
import { useAppStore } from '../store/useAppStore'
import { translateTaxonLabel } from '../utils/formatters'
import type { FilterState } from '../types'

/** Libellé du retour quand il ramène au départ et qu'aucun filtre de rang ne reste posé. */
export const RACINE_RETOUR_TERRITOIRE = 'Tous les groupes'

/** Chaîne de drill territoire, du plus profond au plus haut. */
const CHAINE_RETOUR = ['selectedFamille', 'selectedOrdre', 'selectedGroup2', 'selectedGroupe'] as const

/**
 * Filtres de rang hors chaîne, que le retour ne retire jamais : du plus profond au plus haut.
 * Posés par le Sankey ou la barre de filtres, ils restent actifs après le clic.
 */
const RESTE_FILTRE = ['selectedClasse', 'selectedPhylum', 'selectedRegne'] as const

type FiltresRetour = Pick<FilterState, typeof CHAINE_RETOUR[number] | typeof RESTE_FILTRE[number]>

/**
 * Libellé de la pilule « ← X » : le niveau où le clic RAMÈNE, jamais celui qu'on quitte.
 * Le clic retire le filtre actif le plus profond ; la destination est donc le filtre actif
 * suivant au-dessus, sinon le filtre hors chaîne le plus profond qui reste posé, sinon la
 * racine. `null` au plancher (aucune pilule).
 */
export function libelleRetourTerritoire(filters: FiltresRetour): string | null {
  const actifs = CHAINE_RETOUR.filter((k) => !!filters[k])
  if (actifs.length === 0) return null
  const reste = RESTE_FILTRE.find((k) => !!filters[k])
  const destination = actifs[1] ? filters[actifs[1]] : reste ? filters[reste] : null
  return destination ? translateTaxonLabel(destination) : RACINE_RETOUR_TERRITOIRE
}

export function useDrillBack(
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
) {
  const filters = useAppStore(s => s.filters)
  const removeFilter = useAppStore(s => s.removeFilter)

  // Filtre actif le plus profond → l'action du bouton retour ; le libellé nomme la destination.
  const { selectedFamille, selectedOrdre, selectedGroup2, selectedGroupe, selectedClasse, selectedPhylum, selectedRegne } = filters
  const backConfig = useMemo(() => {
    const chaine = { selectedFamille, selectedOrdre, selectedGroup2, selectedGroupe, selectedClasse, selectedPhylum, selectedRegne }
    const filterKey = CHAINE_RETOUR.find((k) => !!chaine[k])
    const label = libelleRetourTerritoire(chaine)
    return filterKey && label ? { label, filterKey } : null
  }, [selectedFamille, selectedOrdre, selectedGroup2, selectedGroupe, selectedClasse, selectedPhylum, selectedRegne])

  const handleBack = useCallback(() => {
    if (!backConfig) return
    removeFilter(backConfig.filterKey)
  }, [backConfig, removeFilter])

  useEffect(() => {
    if (!onDrillChange) return
    if (!backConfig) { onDrillChange(null, null); return }
    onDrillChange(backConfig.label, handleBack)
  }, [backConfig, onDrillChange, handleBack])
}
