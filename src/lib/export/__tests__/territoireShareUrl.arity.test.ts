// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { FilterState } from '@/types'

vi.mock('@/utils/urlUtils', () => ({
  generateTerritoireShareLink: vi.fn(() => 'https://observatoire.example/territoire/com/80021'),
}))

import { buildTerritoireShareUrl, type TerritoireShareBase } from '../territoireShareUrl'
import { generateTerritoireShareLink } from '@/utils/urlUtils'

/**
 * Parité d'ARITÉ d'appel (story 14-2a, commit 4).
 *
 * Le tronc pré-extraction appelait `generateTerritoireShareLink` avec trois signatures
 * distinctes. Des tests existants les fossilisent par `toHaveBeenCalledWith` strict
 * (`BadgeImage.test.tsx` attend exactement `('com', '80021', {})`), donc l'URL produite
 * ne suffit pas : la **forme de l'appel** fait partie du contrat de parité. Ce test
 * empêche une re-normalisation « tout en 6 args » qui serait byte-identique côté URL
 * mais casserait le filet.
 */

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

const filters = { ...baseFilters, selectedGroupe: 'Oiseaux' }
const full: TerritoireShareBase = { type: 'com', code: '80021', filters: baseFilters, statsOrder: ['richesse'], shareMode: 'full' }
const filtered: TerritoireShareBase = { type: 'com', code: '80021', filters, statsOrder: ['richesse'], shareMode: 'filtered' }

describe('territoireShareUrl — parité d\'arité d\'appel (14-2a)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('quick/full sans meta ni options = ex-baseShareUrl : exactement 3 args', () => {
    buildTerritoireShareUrl(full, { mode: 'quick' })
    expect(generateTerritoireShareLink).toHaveBeenCalledWith('com', '80021', {})
  })

  it('quick/filtered sans meta ni options = ex-filteredShareUrl : exactement 4 args', () => {
    buildTerritoireShareUrl(filtered, { mode: 'quick' })
    expect(generateTerritoireShareLink).toHaveBeenCalledWith('com', '80021', filters, ['richesse'])
  })

  it('quick avec options = ex-enrichedUrl : 6 args (meta + options)', () => {
    buildTerritoireShareUrl(filtered, { mode: 'quick', options: { from: 'a@b.fr' } })
    expect(generateTerritoireShareLink).toHaveBeenCalledWith(
      'com', '80021', filters, ['richesse'], undefined, { from: 'a@b.fr' }
    )
  })

  it('quick/full avec options : filtres et stats neutralisés ({} / [])', () => {
    buildTerritoireShareUrl(full, { mode: 'quick', options: {} })
    expect(generateTerritoireShareLink).toHaveBeenCalledWith('com', '80021', {}, [], undefined, {})
  })
})
