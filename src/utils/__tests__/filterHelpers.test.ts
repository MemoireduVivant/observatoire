// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { isValueInFilter, formatFiltersForExport, isExcludableFilterKey, jetonsFiltresTerritoire } from '../filterHelpers'
import type { FilterState } from '@/types'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { RANG_LIBELLE, TAXON_RANGS_SUPRA, type TaxonRangSupra } from '@/lib/taxonRang'

const baseFilters: FilterState = {
  selectedGroupe: null,
  selectedGroup2: null,
  selectedMois: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedAnnee: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedLrPortee: null,
  selectedLrRegion: null,
  selectedTriEspeces: null,
  selectedObservationEspeces: null,
  selectedRaccourcisEspeces: null,
  selectedEspece: null,
  selectedDate: null,
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: false,
  activeFilters: [],
}

describe('isValueInFilter', () => {
  describe('filtre null ou undefined', () => {
    it('retourne false si filterValue est null', () => {
      expect(isValueInFilter(null, 'oiseaux')).toBe(false)
    })

    it('retourne false si filterValue est undefined', () => {
      expect(isValueInFilter(undefined as any, 'oiseaux')).toBe(false)
    })
  })

  describe('filtre sous forme de tableau', () => {
    it('retourne true si la valeur est présente dans le tableau', () => {
      expect(isValueInFilter(['oiseaux', 'mammifères'], 'oiseaux')).toBe(true)
    })

    it('retourne false si la valeur est absente du tableau', () => {
      expect(isValueInFilter(['oiseaux', 'mammifères'], 'insectes')).toBe(false)
    })

    it('retourne false si le tableau est vide', () => {
      expect(isValueInFilter([] as string[], 'oiseaux')).toBe(false)
    })

    it('fonctionne avec des nombres dans un tableau', () => {
      expect(isValueInFilter([1, 3, 6], 3)).toBe(true)
      expect(isValueInFilter([1, 3, 6], 5)).toBe(false)
    })
  })

  describe('filtre scalaire (non tableau)', () => {
    it('retourne true si le scalaire string correspond', () => {
      expect(isValueInFilter('oiseaux', 'oiseaux')).toBe(true)
    })

    it('retourne false si le scalaire string ne correspond pas', () => {
      expect(isValueInFilter('oiseaux', 'insectes')).toBe(false)
    })

    it('retourne true si le scalaire number correspond', () => {
      expect(isValueInFilter(3, 3)).toBe(true)
    })

    it('retourne false si le scalaire number ne correspond pas', () => {
      expect(isValueInFilter(3, 5)).toBe(false)
    })
  })
})

describe('isExcludableFilterKey', () => {
  it('retourne true pour "activeFilters" (méta-champ technique)', () => {
    expect(isExcludableFilterKey('activeFilters')).toBe(true)
  })

  it('retourne true pour "excludeIncompleteYear" (champ technique)', () => {
    expect(isExcludableFilterKey('excludeIncompleteYear')).toBe(true)
  })

  it('retourne false pour un filtre métier scalaire ("selectedGroupe")', () => {
    expect(isExcludableFilterKey('selectedGroupe')).toBe(false)
  })

  it('retourne false pour un filtre métier numérique ("anneeDebut")', () => {
    expect(isExcludableFilterKey('anneeDebut')).toBe(false)
  })
})

describe('formatFiltersForExport', () => {
  it('retourne une chaîne vide quand aucun filtre actif', () => {
    expect(formatFiltersForExport(baseFilters)).toBe('')
  })

  it('formate un filtre simple', () => {
    const filters: FilterState = { ...baseFilters, selectedGroupe: 'Oiseaux' }
    expect(formatFiltersForExport(filters)).toContain('Groupe : Oiseaux')
  })

  it('formate plusieurs filtres séparés par |', () => {
    const filters: FilterState = {
      ...baseFilters,
      selectedGroupe: 'Oiseaux',
      anneeDebut: 2010,
    }
    const result = formatFiltersForExport(filters)
    expect(result).toContain('Groupe : Oiseaux')
    expect(result).toContain('Depuis : 2010')
    expect(result).toContain(' | ')
  })
})

/**
 * Story `backlog-export-png-3-nom-de-fichier` (AC2, D2/D4) : les jetons du nom de fichier d'un PNG
 * territoire sortent des MÊMES parts que la ligne « Filtres actifs » (`buildFiltersDescription`).
 */
describe('jetonsFiltresTerritoire (D2)', () => {
  const jetons = (f: Partial<FilterState>) => jetonsFiltresTerritoire({ ...baseFilters, ...f })

  it('aucun filtre → []', () => {
    expect(jetons({})).toEqual([])
  })

  it('deux bornes : fusionnées en un jeton `2000-2020`', () => {
    expect(jetons({ anneeDebut: 2000, anneeFin: 2020 })).toEqual(['2000-2020'])
  })

  it('borne seule : `depuis-2000` ou `jusqu-2020`', () => {
    expect(jetons({ anneeDebut: 2000 })).toEqual(['depuis-2000'])
    expect(jetons({ anneeFin: 2020 })).toEqual(['jusqu-2020'])
  })

  it('set d’années : `2012-et-2015`, jamais `2012-2015`', () => {
    expect(jetons({ selectedAnnee: [2015, 2012] })).toEqual(['2012-et-2015'])
    expect(jetons({ selectedAnnee: 2012 })).toEqual(['2012'])
  })

  it('Liste rouge : le code de catégorie, qu’on ait posé le code ou le libellé', () => {
    expect(jetons({ selectedRedListCategory: 'LC' })).toEqual(['LC'])
    expect(jetons({ selectedRedListCategory: ['Préoccupation mineure', 'VU'] })).toEqual(['LC VU'])
  })

  it('Liste rouge sans code connu (« Non évalué ») : la valeur affichée', () => {
    expect(jetons({ selectedRedListCategory: 'Non évalué' })).toEqual(['Non évalué'])
  })

  it('réglementaire, mois, taxon : la valeur affichée par la pastille', () => {
    expect(jetons({ selectedStatutReglementaire: 'Déterminante ZNIEFF' })).toEqual(['Déterminante ZNIEFF'])
    expect(jetons({ selectedMois: [3, 5] })).toEqual(['Mars, Mai'])
    expect(jetons({ selectedClasse: 'Mammalia' })).toEqual(['Mammifères'])
  })

  it('capture territoire (AC3) : l’ordre de la ligne « Filtres actifs »', () => {
    const filters = {
      selectedClasse: 'Mammalia',
      selectedRedListCategory: 'LC',
      selectedStatutReglementaire: 'Déterminante ZNIEFF',
      anneeDebut: 2000,
      anneeFin: 2020,
    }
    expect(jetons(filters)).toEqual(['Mammifères', 'LC', 'Déterminante ZNIEFF', '2000-2020'])
    // La ligne du PNG, elle, ne change pas : les deux bornes y restent deux morceaux.
    expect(formatFiltersForExport({ ...baseFilters, ...filters })).toBe(
      'Classe : Mammifères | Liste rouge : LC | Statut réglementaire : Déterminante ZNIEFF | Depuis : 2000 | Jusqu\'à : 2020',
    )
  })
})

// Story 19-14 (axe C2) — le badge de filtres du bandeau KPI (ZoneDashboards) est
// « visible ssi un filtre porte au moins une valeur active ». AC3 : cette détermination
// passe par le helper canonique `isValueInFilter`, jamais par une re-dérivation à la main.
// Ce bloc verrouille la correspondance helper ⇒ visibilité du badge.
describe('19-14 — détermination « valeur active » pilotant la visibilité du badge', () => {
  it('valeur absente (null) ⇒ aucune valeur active ⇒ badge absent', () => {
    expect(isValueInFilter(baseFilters.selectedMois, 6)).toBe(false)
  })

  it('tableau vide ⇒ aucune valeur active ⇒ badge absent', () => {
    expect(isValueInFilter([] as number[], 6)).toBe(false)
  })

  it('valeur active présente (selectedMois=[6]) ⇒ badge visible', () => {
    expect(isValueInFilter([6], 6)).toBe(true)
  })

  it('valeur scalaire active présente ⇒ badge visible', () => {
    expect(isValueInFilter('Oiseaux', 'Oiseaux')).toBe(true)
  })
})

// Story `backlog-export-png-1` (AC5, D5) : la ligne de filtres de l'export (CSV, bandeau PNG) et la
// puce de l'écran nomment un rang du même mot. La garde compare la ligne imprimée à `RANG_LIBELLE`,
// rang par rang : c'est l'accord des deux tables qui est le contrat, pas une chaîne écrite ici
// (patron `FiltresPanel.libellesRangs.test.tsx`).
describe('rangs taxonomiques : FILTER_LABELS_FR dérive de RANG_LIBELLE', () => {
  const CLE_STORE: Record<TaxonRangSupra, keyof FilterState> = {
    regne: 'selectedRegne',
    phylum: 'selectedPhylum',
    classe: 'selectedClasse',
    ordre: 'selectedOrdre',
    famille: 'selectedFamille',
  }

  it.each(TAXON_RANGS_SUPRA)('%s : la ligne imprimée commence par le libellé de RANG_LIBELLE', (rang) => {
    const ligne = formatFiltersForExport({ ...baseFilters, [CLE_STORE[rang]]: 'Valeur' } as FilterState)
    expect(ligne.startsWith(`${RANG_LIBELLE[rang]} : `)).toBe(true)
  })

  it('« Embranchement », jamais « Phylum » ; la source ne réécrit pas le mot', () => {
    expect(formatFiltersForExport({ ...baseFilters, selectedPhylum: 'Chordata' })).not.toMatch(/Phylum/)
    const source = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'filterHelpers.ts'), 'utf8')
    expect(source).not.toMatch(/['"]Phylum['"]/)
  })
})
