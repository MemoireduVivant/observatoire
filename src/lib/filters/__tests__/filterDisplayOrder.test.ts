// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { FILTER_DISPLAY_ORDER, sortFilterDetails } from '../filterDisplayOrder'
import { FILTER_LABELS } from '../filterLabels'

/** Story hors-Epic `backlog-popover-filtres-ordre-libelles-tout-effacer` — AC4/AC5. */

const detail = (filterKey: string) => ({ filterKey, label: filterKey, display: 'x' })
const keysOf = (rows: ReadonlyArray<{ filterKey: string }>) => rows.map((r) => r.filterKey)

describe('FILTER_DISPLAY_ORDER — couverture', () => {
  it('ordonne EXACTEMENT les clés que la table de libellés nomme (ni trou, ni doublon)', () => {
    // Le typage `readonly FilterLabelKey[]` interdit déjà une clé inventée ; ce test ferme
    // l'autre moitié : une clé LIBELLÉE mais NON ordonnée partirait silencieusement en fin.
    expect([...FILTER_DISPLAY_ORDER].sort()).toEqual(Object.keys(FILTER_LABELS).sort())
    expect(new Set(FILTER_DISPLAY_ORDER).size).toBe(FILTER_DISPLAY_ORDER.length)
  })

  it('AC4 — l\'entonnoir ne se rouvre pas : Groupe INPN passe AVANT Ordre et Famille', () => {
    const rank = (k: string) => FILTER_DISPLAY_ORDER.indexOf(k as never)
    expect(rank('selectedGroup2')).toBeLessThan(rank('selectedOrdre'))
    expect(rank('selectedGroup2')).toBeLessThan(rank('selectedFamille'))
    expect(rank('selectedRegne')).toBeLessThan(rank('selectedPhylum'))
    expect(rank('selectedClasse')).toBeLessThan(rank('selectedGroup2'))
  })

  it('AC4 — QUOI → STATUT → OÙ → QUAND : le temps ferme la liste', () => {
    const rank = (k: string) => FILTER_DISPLAY_ORDER.indexOf(k as never)
    expect(rank('selectedFamille')).toBeLessThan(rank('selectedRedListCategory'))
    expect(rank('selectedRedListCategory')).toBeLessThan(rank('geographic'))
    expect(rank('geographic')).toBeLessThan(rank('anneeDebut'))
    expect(rank('anneeDebut')).toBeLessThan(rank('selectedMois'))
  })
})

describe('sortFilterDetails() — AC4/AC5', () => {
  it('réordonne selon l\'ordre canonique, quel que soit l\'ordre d\'entrée', () => {
    const sorted = sortFilterDetails([
      detail('anneeDebut'), detail('selectedGroup2'), detail('selectedRegne'), detail('selectedFamille'),
    ])
    expect(keysOf(sorted)).toEqual([
      'selectedRegne', 'selectedGroup2', 'selectedFamille', 'anneeDebut',
    ])
  })

  it('AC5 — une clé INCONNUE part en DERNIÈRE position, jamais omise', () => {
    const sorted = sortFilterDetails([
      detail('selectedInventé'), detail('selectedMois'), detail('selectedRegne'),
    ])
    expect(keysOf(sorted)).toEqual(['selectedRegne', 'selectedMois', 'selectedInventé'])
    expect(sorted).toHaveLength(3)
  })

  it('AC5 — DEUX clés inconnues restent dans leur ordre d\'entrée (tri stable, pas de NaN)', () => {
    const sorted = sortFilterDetails([
      detail('zzz'), detail('selectedRegne'), detail('aaa'),
    ])
    expect(keysOf(sorted)).toEqual(['selectedRegne', 'zzz', 'aaa'])
  })

  it('AC5 — tri stable : deux lignes de même rang gardent leur ordre relatif', () => {
    const a = { ...detail('selectedMois'), display: 'A' }
    const b = { ...detail('selectedMois'), display: 'B' }
    expect(sortFilterDetails([a, b]).map((r) => r.display)).toEqual(['A', 'B'])
  })

  it('ne mute pas le tableau d\'entrée', () => {
    const input = [detail('anneeDebut'), detail('selectedRegne')]
    sortFilterDetails(input)
    expect(keysOf(input)).toEqual(['anneeDebut', 'selectedRegne'])
  })

  it('rend un tableau vide sur une entrée vide', () => {
    expect(sortFilterDetails([])).toEqual([])
  })

  it('AC4 — l\'ordre RELATIF des clés communes est identique territoire ↔ fiche', () => {
    // Condition d'arrêt : les deux popovers, côte à côte, se lisent pareil.
    const territoire = keysOf(sortFilterDetails([
      detail('selectedMois'), detail('anneeDebut'), detail('selectedRedListCategory'), detail('selectedGroup2'),
    ]))
    const fiche = keysOf(sortFilterDetails([
      detail('temporal'), detail('annee'), detail('listeRouge'), detail('groupe'),
    ]))
    // Projection des paires miroir sur un vocabulaire commun.
    const MIROIR: Record<string, string> = {
      selectedMois: 'mois', temporal: 'mois',
      anneeDebut: 'annee', annee: 'annee',
      selectedRedListCategory: 'lr', listeRouge: 'lr',
      selectedGroup2: 'groupe', groupe: 'groupe',
    }
    expect(territoire.map((k) => MIROIR[k])).toEqual(fiche.map((k) => MIROIR[k]))
  })
})
