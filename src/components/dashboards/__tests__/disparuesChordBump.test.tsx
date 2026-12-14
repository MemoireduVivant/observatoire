// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-lr-badge-disparues-infobulle` (AC6, AC7) : le Chord et le Bump des pages
 * territoire montrent les espèces disparues sous leur code.
 *
 * Avant : le Chord rangeait `RE`, `EX`, `EW` et `CR*` en « Non évalué » ; le Bump les RETIRAIT
 * (`resolveLRCategory` rendait `null`) et lisait la phrase source de `CR*` comme `DD`.
 * AC7, AC négatif : sans disparue, aucun arc ni aucune série de plus (donc aucune entrée de
 * légende vide).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import ChordGroupesStatuts, { arcLrChord } from '../ChordGroupesStatuts'
import BumpStatutsLR, { resolveLRCategory } from '../BumpStatutsLR'

const filters = {
  selectedMois: null,
  anneeDebut: null, anneeFin: null,
  selectedGroupe: null, selectedGroup2: null,
  selectedRegne: null, selectedPhylum: null,
  selectedClasse: null, selectedOrdre: null,
  selectedFamille: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
}

const obs = (cdRef: string, annee: number) => ({ 'Cd Ref': cdRef, 'An Obs': annee, 'Mois Obs': 3, 'Nb Obs': 1 })

const espece = (code: string | null, label = '') => ({
  groupe: 'Oiseaux',
  group2: 'Passereaux',
  listeRouge: code === null ? undefined : { 'Code Statut': code, 'Label Statut': label },
})

let speciesData = new Map<string, ReturnType<typeof espece>>()
const communeData = new Map([
  ['Z', { observations: [obs('1', 2010), obs('2', 2010), obs('1', 2011), obs('2', 2011)] }],
])

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: () => ({ communeData, speciesData, filters, applyFilterEvent: vi.fn() }),
}))
vi.mock('../../../utils/filterUtils', () => ({
  filterObservations: (o: unknown[]) => o,
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

let chordProps: { matrix: number[][] | null; keys: string[] } | null = null
vi.mock('../presentation/ChordGroupesStatutsPresentation', async (importOriginal) => {
  const original = await importOriginal<typeof import('../presentation/ChordGroupesStatutsPresentation')>()
  return {
    ...original,
    default: (props: { matrix: number[][] | null; keys: string[] }) => {
      chordProps = props
      return <div data-testid="chord" />
    },
  }
})

let bumpSeries: Array<{ id: string }> | null = null
vi.mock('../presentation/BumpStatutsLRPresentation', () => ({
  default: ({ series }: { series: Array<{ id: string }> }) => {
    bumpSeries = series
    return <div data-testid="bump" />
  },
}))

beforeEach(() => {
  chordProps = null
  bumpSeries = null
})

/** Espèces reçues par l'arc LR `cat` (somme de sa ligne de matrice). */
const arcChord = (cat: string): number => {
  const i = chordProps!.keys.indexOf(cat)
  return i < 0 ? 0 : chordProps!.matrix![i].reduce((a, b) => a + b, 0)
}

describe('ChordGroupesStatuts : disparues', () => {
  it('AC6 : une espèce RE a son arc RE, jamais « Non évalué »', () => {
    speciesData = new Map([['1', espece('RE', 'Disparue au niveau régional')], ['2', espece('VU')]])
    render(<ChordGroupesStatuts codeZone="Z" />)
    expect(chordProps!.keys).toContain('RE')
    expect(arcChord('RE')).toBe(1)
    expect(arcChord('Non évalué')).toBe(0)
  })

  it('AC6 : un territoire qui ne porte que des disparues a quand même son chord', () => {
    speciesData = new Map([['1', espece('EX')], ['2', espece('CR*')]])
    render(<ChordGroupesStatuts codeZone="Z" />)
    expect(chordProps!.matrix).not.toBeNull()
    expect(arcChord('EX')).toBe(1)
    expect(arcChord('CR*')).toBe(1)
  })

  it('AC7 (AC négatif) : sans disparue, aucun arc de disparue', () => {
    speciesData = new Map([['1', espece('VU')], ['2', espece('LC')]])
    render(<ChordGroupesStatuts codeZone="Z" />)
    for (const code of ['EX', 'EW', 'RE', 'CR*']) expect(chordProps!.keys).not.toContain(code)
  })

  it.each(['EX', 'EW', 'RE', 'CR*'])('arcLrChord garde %s', (code) => {
    expect(arcLrChord(code)).toBe(code)
  })
})

describe('BumpStatutsLR : disparues', () => {
  it('AC6 : une espèce RE a sa trajectoire, au lieu d’être retirée', () => {
    speciesData = new Map([['1', espece('RE', 'Disparue au niveau régional')], ['2', espece('VU')]])
    render(<BumpStatutsLR codeZone="Z" />)
    expect(bumpSeries!.map(s => s.id)).toEqual(['RE', 'VU'])
  })

  it('AC7 (AC négatif) : sans disparue, aucune série de plus', () => {
    speciesData = new Map([['1', espece('VU')], ['2', espece('LC')]])
    render(<BumpStatutsLR codeZone="Z" />)
    expect(bumpSeries!.map(s => s.id)).toEqual(['VU', 'LC'])
  })

  it('resolveLRCategory lit les quatre codes, et la phrase source de CR* comme CR*, plus DD', () => {
    for (const code of ['EX', 'EW', 'RE', 'CR*']) expect(resolveLRCategory(code, '')).toBe(code)
    expect(resolveLRCategory('', "On ne sait pas si l'espèce n'est pas éteinte ou disparue")).toBe('CR*')
    expect(resolveLRCategory('', 'Disparue au niveau régional')).toBe('RE')
  })
})
