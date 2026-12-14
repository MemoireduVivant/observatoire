// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { STATS_REGISTRY } from '../../lib/statsRegistry'
import type { StatDefinition } from '../../lib/statsRegistry'
import { getFilterDisplayValue } from '../../utils/filterHelpers'

// ────────────────────────────────────────────────
// Logique du badge filtres actifs (extraite de ChartCard)
// ────────────────────────────────────────────────

const FILTER_LABELS: Record<string, string> = {
  selectedGroupe: 'Groupe',
  selectedGroup2: 'Groupe INPN',
  selectedMois: 'Mois',
  selectedRegne: 'Règne',
  selectedPhylum: 'Phylum',
  selectedClasse: 'Classe',
  selectedOrdre: 'Ordre',
  selectedFamille: 'Famille',
  selectedAnnee: 'Année',
  selectedRedListCategory: 'Liste Rouge',
  selectedStatutReglementaire: 'Statut Réglementaire',
  selectedEspece: 'Espèce',
  anneeDebut: 'Depuis',
  anneeFin: 'Jusqu\'à',
}

const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
]

function computeActiveFilterCount(
  stat: StatDefinition,
  filters: Record<string, unknown>
): number {
  if (!stat.affectedByFilters) return 0
  return stat.affectedByFilters.filter(filterKey => {
    const val = filters[filterKey]
    if (val === null || val === undefined) return false
    if (Array.isArray(val) && val.length === 0) return false
    return true
  }).length
}

function computeActiveFilterDetails(
  stat: StatDefinition,
  filters: Record<string, unknown>
): { label: string; display: string }[] {
  if (!stat.affectedByFilters) return []
  return stat.affectedByFilters
    .filter(filterKey => {
      const val = filters[filterKey]
      if (val === null || val === undefined) return false
      if (Array.isArray(val) && val.length === 0) return false
      return true
    })
    .map(filterKey => {
      const label = FILTER_LABELS[filterKey] ?? filterKey
      const val = filters[filterKey]
      const monthNames = filterKey === 'selectedMois' ? MONTH_NAMES : undefined
      const display = getFilterDisplayValue(val as string | number | string[] | number[] | null, monthNames)
      return { label, display }
    })
}

const emptyFilters: Record<string, unknown> = {
  selectedGroupe: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedGroup2: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedEspece: null,
  selectedAnnee: null,
  selectedMois: null,
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: true,
}

describe('ChartCard badge filtres actifs — calcul', () => {
  it('retourne 0 quand aucun filtre n\'est actif', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'groupes')!
    expect(computeActiveFilterCount(stat, emptyFilters)).toBe(0)
  })

  it('compte un filtre taxonomique actif', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'groupes')!
    const filters = { ...emptyFilters, selectedClasse: 'Aves' }
    expect(computeActiveFilterCount(stat, filters)).toBe(1)
  })

  it('compte plusieurs filtres actifs', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'groupes')!
    const filters = { ...emptyFilters, selectedClasse: 'Aves', selectedRegne: 'Animalia' }
    expect(computeActiveFilterCount(stat, filters)).toBe(2)
  })

  it('ne compte pas excludeIncompleteYear (toujours non-null, badge dédié)', () => {
    const temporalStat = STATS_REGISTRY.find(s => s.key === 'observationsAnnuelles')!
    const taxoStat = STATS_REGISTRY.find(s => s.key === 'groupes')!
    // excludeIncompleteYear est toujours true par défaut — ne doit pas être compté
    const filters = { ...emptyFilters, excludeIncompleteYear: true }
    expect(computeActiveFilterCount(temporalStat, filters)).toBe(0)
    expect(computeActiveFilterCount(taxoStat, filters)).toBe(0)
  })

  it('compte selectedMois pour tous les stats (BASE_FILTERS)', () => {
    const phenoStat = STATS_REGISTRY.find(s => s.key === 'phenologie')!
    const taxoStat = STATS_REGISTRY.find(s => s.key === 'groupes')!
    const filters = { ...emptyFilters, selectedMois: [3, 6] }

    expect(computeActiveFilterCount(phenoStat, filters)).toBe(1) // selectedMois dans BASE_FILTERS
    expect(computeActiveFilterCount(taxoStat, filters)).toBe(1) // selectedMois dans BASE_FILTERS
  })

  it('compte selectedAnnee uniquement pour les stats temporelles', () => {
    const temporalStat = STATS_REGISTRY.find(s => s.key === 'accumulationCurve')!
    const taxoStat = STATS_REGISTRY.find(s => s.key === 'groupes')!
    const filters = { ...emptyFilters, selectedAnnee: [2020, 2021] }

    expect(computeActiveFilterCount(temporalStat, filters)).toBe(1) // selectedAnnee dans TEMPORAL_FILTERS
    expect(computeActiveFilterCount(taxoStat, filters)).toBe(1) // selectedAnnee dans BASE_FILTERS depuis fe9cfcb
  })

  it('tous les stats du registre ont affectedByFilters défini', () => {
    STATS_REGISTRY.forEach(stat => {
      expect(
        stat.affectedByFilters,
        `${stat.key} devrait avoir affectedByFilters`
      ).toBeDefined()
    })
  })

  it('les arrays de filtres multi sont comptés comme 1 filtre actif', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'phenologie')!
    const filters = { ...emptyFilters, selectedMois: [1, 2, 3, 4, 5, 6] }
    // selectedMois est un array non-null → 1 filtre actif (pas 6)
    expect(computeActiveFilterCount(stat, filters)).toBe(1)
  })

  it('compte selectedGroupe comme filtre actif (BASE_FILTERS)', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'groupes')!
    const filters = { ...emptyFilters, selectedGroupe: 'Oiseaux' }
    expect(computeActiveFilterCount(stat, filters)).toBe(1)
  })

  it('ne compte pas les arrays vides comme filtre actif', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'phenologie')!
    const filters = { ...emptyFilters, selectedMois: [] }
    expect(computeActiveFilterCount(stat, filters)).toBe(0)
  })
})

describe('ChartCard badge filtres actifs — détails infobulle', () => {
  it('retourne les labels et valeurs des filtres actifs', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'groupes')!
    const filters = { ...emptyFilters, selectedClasse: 'Aves', selectedRegne: 'Animalia' }
    const details = computeActiveFilterDetails(stat, filters)
    expect(details).toHaveLength(2)
    expect(details).toContainEqual({ label: 'Règne', display: 'Animalia' })
    expect(details).toContainEqual({ label: 'Classe', display: 'Aves' })
  })

  it('formate les mois avec leur nom', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'phenologie')!
    const filters = { ...emptyFilters, selectedMois: [3, 6] }
    const details = computeActiveFilterDetails(stat, filters)
    const moisDetail = details.find(d => d.label === 'Mois')
    expect(moisDetail).toBeDefined()
    expect(moisDetail!.display).toBe('Mars, Juin')
  })

  it('retourne un tableau vide sans filtres actifs', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'groupes')!
    expect(computeActiveFilterDetails(stat, emptyFilters)).toEqual([])
  })

  it('affiche selectedGroupe dans les détails', () => {
    const stat = STATS_REGISTRY.find(s => s.key === 'phenologie')!
    const filters = { ...emptyFilters, selectedGroupe: 'Oiseaux' }
    const details = computeActiveFilterDetails(stat, filters)
    expect(details).toContainEqual({ label: 'Groupe', display: 'Oiseaux' })
  })
})
