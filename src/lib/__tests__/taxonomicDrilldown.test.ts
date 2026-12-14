// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { filtresFratrie, getTaxonomicDrillLevel, resolveTaxonomicDrill } from '../taxonomicDrilldown'
import { matchesSpeciesFilters } from '../../utils/filterUtils'
import type { SpeciesData } from '../../utils/dataJoiner'
import type { FilterState } from '../../types'

const EMPTY: FilterState = {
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
  excludeIncompleteYear: true,
  activeFilters: [],
}

describe('getTaxonomicDrillLevel', () => {
  it('aucun filtre → niveau "groupe" (Group1 INPN)', () => {
    expect(getTaxonomicDrillLevel(EMPTY)).toEqual({
      field: 'groupe',
      ownFilterKey: 'selectedGroupe',
    })
  })

  it('selectedGroupe seul → drill vers "group2"', () => {
    expect(getTaxonomicDrillLevel({ ...EMPTY, selectedGroupe: 'Oiseaux' })).toEqual({
      field: 'group2',
      ownFilterKey: 'selectedGroup2',
    })
  })

  it('selectedGroup2 seul (sans selectedGroupe) → drill vers "ordre" (régression filtre Groupe INPN)', () => {
    expect(getTaxonomicDrillLevel({ ...EMPTY, selectedGroup2: 'Passereaux' })).toEqual({
      field: 'ordre',
      ownFilterKey: 'selectedOrdre',
    })
  })

  it('selectedOrdre seul (sans niveaux supérieurs) → drill vers "famille"', () => {
    expect(getTaxonomicDrillLevel({ ...EMPTY, selectedOrdre: 'Passeriformes' })).toEqual({
      field: 'famille',
      ownFilterKey: 'selectedFamille',
    })
  })

  it('selectedFamille seul → reste au niveau "famille" (pas de niveau plus profond)', () => {
    expect(getTaxonomicDrillLevel({ ...EMPTY, selectedFamille: 'Corvidae' })).toEqual({
      field: 'famille',
      ownFilterKey: 'selectedFamille',
    })
  })

  it('plusieurs filtres → utilise le plus profond actif', () => {
    expect(
      getTaxonomicDrillLevel({
        ...EMPTY,
        selectedGroupe: 'Oiseaux',
        selectedGroup2: 'Passereaux',
      })
    ).toEqual({ field: 'ordre', ownFilterKey: 'selectedOrdre' })

    expect(
      getTaxonomicDrillLevel({
        ...EMPTY,
        selectedGroupe: 'Oiseaux',
        selectedOrdre: 'Passeriformes',
      })
    ).toEqual({ field: 'famille', ownFilterKey: 'selectedFamille' })
  })
})

describe('resolveTaxonomicDrill (S5 — modèle terminal additif)', () => {
  it('plancher (aucun filtre) → terminal=false, parent=null, base non muté', () => {
    expect(resolveTaxonomicDrill(EMPTY)).toEqual({
      field: 'groupe',
      ownFilterKey: 'selectedGroupe',
      parentFilterKey: null,
      terminal: false,
    })
  })

  it('selectedGroupe seul (affiche group2, filtre propre group2 non posé) → terminal=false', () => {
    expect(resolveTaxonomicDrill({ ...EMPTY, selectedGroupe: 'Oiseaux' })).toEqual({
      field: 'group2',
      ownFilterKey: 'selectedGroup2',
      parentFilterKey: 'selectedGroupe',
      terminal: false,
    })
  })

  it('selectedGroup2 seul (affiche ordre, filtre propre ordre non posé) → terminal=false', () => {
    expect(resolveTaxonomicDrill({ ...EMPTY, selectedGroup2: 'Passereaux' })).toEqual({
      field: 'ordre',
      ownFilterKey: 'selectedOrdre',
      parentFilterKey: 'selectedGroup2',
      terminal: false,
    })
  })

  it('selectedOrdre seul (affiche famille, filtre propre famille non posé) → terminal=false (PAS d\'effondrement)', () => {
    expect(resolveTaxonomicDrill({ ...EMPTY, selectedOrdre: 'Passeriformes' })).toEqual({
      field: 'famille',
      ownFilterKey: 'selectedFamille',
      parentFilterKey: 'selectedOrdre',
      terminal: false,
    })
  })

  it('selectedFamille posé → terminal=true (le seul cas d\'effondrement : exclure le filtre propre)', () => {
    expect(resolveTaxonomicDrill({ ...EMPTY, selectedFamille: 'Corvidae' })).toEqual({
      field: 'famille',
      ownFilterKey: 'selectedFamille',
      parentFilterKey: 'selectedOrdre',
      terminal: true,
    })
  })

  it('drill complet groupe→group2→ordre→famille → terminal=true, parent=selectedOrdre (fratrie sous l\'ordre retenu)', () => {
    const drill = resolveTaxonomicDrill({
      ...EMPTY,
      selectedGroupe: 'Oiseaux',
      selectedGroup2: 'Passereaux',
      selectedOrdre: 'Passeriformes',
      selectedFamille: 'Corvidae',
    })
    expect(drill.terminal).toBe(true)
    expect(drill.field).toBe('famille')
    expect(drill.ownFilterKey).toBe('selectedFamille')
    expect(drill.parentFilterKey).toBe('selectedOrdre')
  })
})

/* ────────────────────────────────────────────────────────────────────────────
 * Story `backlog-gel-fratrie-famille-sans-ordre` : la fratrie terminale quand le parent
 * n'est PAS dans l'état (famille posée directement : champ « Groupe taxonomique », menu
 * famille, clic de graphique, lien `?selectedFamille=`). Avant le correctif, exclure le
 * filtre propre sans parent posé laissait passer TOUTES les familles du territoire
 * (272 séries × 27 années = 7 344 barres animées, gel de 15 à 35 s).
 * ──────────────────────────────────────────────────────────────────────────── */

type Taxo = { groupe: string; group2: string; ordre: string; famille: string }

function espece(cdRef: string, t: Taxo): SpeciesData {
  return {
    cdRef, nomValide: cdRef, nomComplet: cdRef, nomVern: '', regne: 'Animalia',
    phylum: 'Chordata', classe: 'Aves', statuts: [], observations: [], ...t,
  }
}

const OISEAUX = { groupe: 'Oiseaux', group2: 'Oiseaux' }
const ESPECES = new Map<string, SpeciesData>([
  ['1', espece('1', { ...OISEAUX, ordre: 'Passeriformes', famille: 'Corvidae' })],
  ['2', espece('2', { ...OISEAUX, ordre: 'Passeriformes', famille: 'Corvidae' })],
  ['3', espece('3', { ...OISEAUX, ordre: 'Passeriformes', famille: 'Paridae' })],
  ['4', espece('4', { ...OISEAUX, ordre: 'Anseriformes', famille: 'Anatidae' })],
  ['5', espece('5', { ...OISEAUX, ordre: 'Piciformes', famille: 'Picidae' })],
  ['6', espece('6', { groupe: 'Insectes', group2: 'Insectes', ordre: 'Coleoptera', famille: 'Carabidae' })],
])

/** Familles que les filtres rendus laissent passer : ce que les 3 conteneurs afficheront. */
function famillesVisibles(filters: FilterState): string[] {
  const out = new Set<string>()
  ESPECES.forEach(sp => { if (matchesSpeciesFilters(sp, filters)) out.add(sp.famille) })
  return Array.from(out).sort()
}

describe('filtresFratrie (fratrie terminale, parent absent de l\'état)', () => {
  it('AC7 : famille posée SANS ordre → la fratrie est celle de son ordre, aucune famille d\'un autre ordre', () => {
    const filtres = filtresFratrie({ ...EMPTY, selectedFamille: 'Corvidae' }, ESPECES)
    expect(famillesVisibles(filtres)).toEqual(['Corvidae', 'Paridae'])
  })

  it('AC3 : ordre posé → strictement le comportement S5 (seul le filtre propre est retiré)', () => {
    const filters = { ...EMPTY, selectedOrdre: 'Passeriformes', selectedFamille: 'Corvidae' }
    expect(filtresFratrie(filters, ESPECES)).toEqual({ ...filters, selectedFamille: null })
  })

  it('AC4 : deux familles d\'ordres différents → union des deux fratries, jamais tout le territoire', () => {
    const filters = { ...EMPTY, selectedFamille: ['Corvidae', 'Anatidae'] as unknown as string }
    expect(famillesVisibles(filtresFratrie(filters, ESPECES))).toEqual(['Anatidae', 'Corvidae', 'Paridae'])
  })

  it('les autres filtres posés restent appliqués (le groupe ne s\'efface pas)', () => {
    const filters = { ...EMPTY, selectedGroupe: 'Oiseaux', selectedFamille: 'Picidae' }
    const filtres = filtresFratrie(filters, ESPECES)
    expect(filtres.selectedGroupe).toBe('Oiseaux')
    expect(famillesVisibles(filtres)).toEqual(['Picidae'])
  })

  it('hors terminal → filtres rendus tels quels', () => {
    const filters = { ...EMPTY, selectedOrdre: 'Passeriformes' }
    expect(filtresFratrie(filters, ESPECES)).toBe(filters)
  })

  it('famille absente du catalogue → le filtre propre reste posé (repli sûr, jamais tout le territoire)', () => {
    const filters = { ...EMPTY, selectedFamille: 'Strigidae' }
    expect(filtresFratrie(filters, ESPECES)).toBe(filters)
  })

  it('famille dont une espèce n\'a pas d\'ordre (trou TaxRef) → le filtre propre reste posé', () => {
    const trou = new Map(ESPECES)
    trou.set('7', espece('7', { ...OISEAUX, ordre: '', famille: 'Corvidae' }))
    const filters = { ...EMPTY, selectedFamille: 'Corvidae' }
    expect(filtresFratrie(filters, trou)).toBe(filters)
  })

  it('AC6 : l\'état d\'entrée n\'est pas muté et `activeFilters` n\'est pas touché (la fratrie n\'est pas un filtre posé)', () => {
    const filters = { ...EMPTY, selectedFamille: 'Corvidae', activeFilters: ['selectedFamille'] }
    const copie = structuredClone(filters)
    const filtres = filtresFratrie(filters, ESPECES)
    expect(filters).toEqual(copie)
    expect(filtres.activeFilters).toEqual(['selectedFamille'])
  })
})
