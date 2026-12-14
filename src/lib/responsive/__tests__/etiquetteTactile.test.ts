// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Pièces pures de l'étiquette tactile (story backlog-smartphone-10, T1, AC13).
 *
 * - `libelleActionTactile` : les quatre cas de D5 ;
 * - `dimensionEstMultiple` : même verdict que `MULTI_FILTERS` (territoire) et que le mode d'axe de
 *   la fiche pour les dimensions que le pilote émet DANS CHAQUE MONDE.
 * - `actionDeGeste` (story backlog-smartphone-11, T1) : l'aide unique de la famille 1, qui fait du
 *   geste neutre le `{ label, run }` du bouton, `run` rejouant le geste tel quel.
 */
import { describe, it, expect, vi } from 'vitest'
import { actionDeGeste, libelleActionTactile } from '../etiquetteTactile'
import {
  chartSelectionToFicheFilterEvent,
  dimensionEstMultiple,
  dimensionEstMultipleFiche,
} from '@/components/dashboards/presentation/translators'
import type { ChartSelectionDim } from '@/components/dashboards/presentation/types'
import { EMPTY_FICHE_FILTERS, reduceFicheFilterEvent } from '@/lib/fiches/filterEngine'
import type { FicheFilterState } from '@/lib/fiches/types'

/** Toutes les dimensions de l'union, exhaustif par le typage (`Record`) : une neuve fait échouer la compilation. */
const DIMENSIONS_TEMOIN: Record<ChartSelectionDim, true> = {
  mois: true, annee: true, redListCategory: true, statutReglementaire: true, ordre: true, famille: true,
  classe: true, phylum: true, date: true, groupe: true, group2: true, freshnessPeriod: true,
}
import { MULTI_FILTERS } from '@/store/reducers/filterReducer'
import { getAxisMode } from '@/lib/filterConfig'

describe('libelleActionTactile (D5)', () => {
  it('aucun filtre posé : « Filtrer sur {valeur} »', () => {
    expect(libelleActionTactile({ valeur: 'Insectes', courant: null, multiple: false })).toBe('Filtrer sur Insectes')
    expect(libelleActionTactile({ valeur: 3, libelle: 'Mars', courant: null, multiple: true })).toBe('Filtrer sur Mars')
    expect(libelleActionTactile({ valeur: 3, libelle: 'Mars', courant: [], multiple: true })).toBe('Filtrer sur Mars')
  })

  it('valeur déjà dans le filtre : aucun bouton (F4), scalaire comme tableau', () => {
    expect(libelleActionTactile({ valeur: 5, libelle: 'Mai', courant: 5, multiple: true })).toBeNull()
    expect(libelleActionTactile({ valeur: 5, libelle: 'Mai', courant: [3, 5], multiple: true })).toBeNull()
    expect(libelleActionTactile({ valeur: 'Oiseaux', courant: 'Oiseaux', multiple: false })).toBeNull()
  })

  it('autre valeur posée, filtre multiple : « Ajouter {valeur} au filtre »', () => {
    expect(libelleActionTactile({ valeur: 3, libelle: 'Mars', courant: 5, multiple: true })).toBe('Ajouter Mars au filtre')
    expect(libelleActionTactile({ valeur: 3, libelle: 'Mars', courant: [5, 6], multiple: true })).toBe('Ajouter Mars au filtre')
  })

  it('autre valeur posée, filtre scalaire : « Filtrer sur {valeur} » (le scalaire remplace)', () => {
    expect(libelleActionTactile({ valeur: 'Insectes', courant: 'Oiseaux', multiple: false })).toBe('Filtrer sur Insectes')
  })
})

describe('actionDeGeste (story 11, T1, D1 forme B)', () => {
  it('le libellé est celui de `libelleActionTactile`, `run` rejoue le geste reçu et lui seul', () => {
    const rejouer = vi.fn()
    const action = actionDeGeste({ valeur: 3, libelle: 'Mars', courant: [5], multiple: true, rejouer })
    expect(action?.label).toBe('Ajouter Mars au filtre')
    expect(rejouer).not.toHaveBeenCalled()
    action!.run()
    expect(rejouer).toHaveBeenCalledTimes(1)
    expect(rejouer).toHaveBeenCalledWith()
  })

  it('valeur déjà filtrée : aucune action (F4), le geste n\'est jamais rejoué', () => {
    const rejouer = vi.fn()
    expect(actionDeGeste({ valeur: 'EN', courant: ['EN'], multiple: true, rejouer })).toBeNull()
    expect(rejouer).not.toHaveBeenCalled()
  })
})

describe('dimensionEstMultiple (D5)', () => {
  it('suit MULTI_FILTERS côté territoire', () => {
    expect(dimensionEstMultiple('mois')).toBe(MULTI_FILTERS.includes('selectedMois'))
    expect(dimensionEstMultiple('groupe')).toBe(MULTI_FILTERS.includes('selectedGroupe'))
    expect(dimensionEstMultiple('group2')).toBe(MULTI_FILTERS.includes('selectedGroup2'))
    expect(dimensionEstMultiple('ordre')).toBe(MULTI_FILTERS.includes('selectedOrdre'))
    expect(dimensionEstMultiple('famille')).toBe(MULTI_FILTERS.includes('selectedFamille'))
    expect(dimensionEstMultiple('groupe')).toBe(false)
    expect(dimensionEstMultiple('mois')).toBe(true)
  })

  it('même verdict que le mode d\'axe de la fiche pour ce que le pilote émet en fiche (group2 → groupe, mois → mois)', () => {
    expect(dimensionEstMultiple('group2')).toBe(getAxisMode('groupe') === 'multi')
    expect(dimensionEstMultiple('mois')).toBe(getAxisMode('mois') === 'multi')
  })

  it('⚠️ divergence nommée : ordre et famille sont multiples au territoire, `single` en fiche (axe taxo)', () => {
    // Le pilote n'émet `ordre`/`famille` qu'au territoire (drill des bulles) : le prédicat y est
    // juste. Une présentation qui les émettrait en fiche (story 11) devra recevoir `multiple` de
    // son conteneur, jamais de ce prédicat.
    expect(dimensionEstMultiple('ordre')).toBe(true)
    expect(getAxisMode('taxo')).toBe('single')
  })

  it('story 11 : Liste rouge, multiple dans les deux mondes (RedListBar émet `redListCategory`)', () => {
    expect(dimensionEstMultiple('redListCategory')).toBe(MULTI_FILTERS.includes('selectedRedListCategory'))
    expect(dimensionEstMultiple('redListCategory')).toBe(true)
    expect(getAxisMode('liste_rouge')).toBe('multi')
  })

  it('une dimension sans filtre territoire n\'est pas multiple', () => {
    expect(dimensionEstMultiple('freshnessPeriod')).toBe(false)
    expect(dimensionEstMultiple('classe')).toBe(false)
  })
})

describe('dimensionEstMultipleFiche (story 11) : le verdict du réducteur de la fiche, pas une table', () => {
  // Deux valeurs par dimension. « Multiple » ⇔ poser a puis b ne revient pas à poser b seul.
  const ECHANTILLONS: Array<[ChartSelectionDim, string | number, string | number]> = [
    ['mois', 3, 5],
    ['annee', 2020, 2021],
    ['group2', 'Oiseaux', 'Insectes'],
    ['groupe', 'Oiseaux', 'Insectes'],
    ['ordre', 'Passeriformes', 'Accipitriformes'],
    ['famille', 'Turdidae', 'Corvidae'],
    ['classe', 'Aves', 'Insecta'],
    ['phylum', 'Chordata', 'Arthropoda'],
    ['redListCategory', 'Vulnérable', 'En danger'],
    ['statutReglementaire', 'Protégé', 'Déterminant ZNIEFF'],
    ['date', '2024-05-01', '2024-05-02'],
    ['freshnessPeriod', 'recent', 'ancien'],
  ]
  const poser = (state: FicheFilterState, dim: ChartSelectionDim, value: string | number) => {
    const e = chartSelectionToFicheFilterEvent({ dim, value }, 'test')
    return e ? reduceFicheFilterEvent(state, e) : state
  }

  for (const [dim, a, b] of ECHANTILLONS) {
    it(`${dim}`, () => {
      const empile = JSON.stringify(poser(poser(EMPTY_FICHE_FILTERS, dim, a), dim, b))
        !== JSON.stringify(poser(EMPTY_FICHE_FILTERS, dim, b))
      expect(dimensionEstMultipleFiche(dim)).toBe(empile)
    })
  }

  it('la liste couvre toutes les dimensions du geste neutre', () => {
    const vues = new Set(ECHANTILLONS.map(([d]) => d))
    for (const d of Object.keys(DIMENSIONS_TEMOIN) as ChartSelectionDim[]) expect(vues.has(d)).toBe(true)
  })
})
