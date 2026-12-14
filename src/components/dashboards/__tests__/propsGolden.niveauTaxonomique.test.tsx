// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act, cleanup } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'
import GroupBubble from '../GroupBubble'
import PieGroupes from '../PieGroupes'
import HeatmapMoisGroupe from '../HeatmapMoisGroupe'
import MarimekkoGroupesStatuts from '../MarimekkoGroupesStatuts'
import SwarmplotEspeces from '../SwarmplotEspeces'
import GroupsEvolutionStream from '../GroupsEvolutionStream'
import ObservationsAnnuellesBar from '../ObservationsAnnuellesBar'
import RichesseAnnuelleBar from '../RichesseAnnuelleBar'

/**
 * Golden des props (story backlog-vue-tableau-3, AC2) : les huit conteneurs « à drill » du
 * territoire, tels qu'ils donnent leurs props à leur présentation sur trois jeux de filtres.
 * Capturé sur `HEAD` AVANT la migration vers `src/lib/drill/niveauTaxonomique.ts` : la migration
 * est neutre si ce golden ne bouge pas. Seul écart permis : les libellés de `group2` (D3-3).
 *
 * Le jeu de données exerce les trois mécanismes du niveau affiché :
 * - `Chordés` n'a qu'un sous-groupe (`Oiseaux`) : auto-descente de `group2` vers `ordre` ;
 * - `Corvidae` posée seule : la fratrie se dérive du catalogue (ordre `Passeriformes`) ;
 * - une observation d'un taxon absent du catalogue (`X`), écartée ; un taxon non-espèce (`6`) ;
 *   un `group2` vide (`5`), replié sur « Inconnu ».
 */

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const captures: Record<string, unknown> = {}
const capturer = (nom: string) => (props: Record<string, unknown>) => {
  captures[nom] = props
  return null
}

vi.mock('../presentation/GroupBubblePresentation', () => ({ default: (p: Record<string, unknown>) => capturer('bubble')(p) }))
vi.mock('../presentation/PieGroupesPresentation', () => ({ default: (p: Record<string, unknown>) => capturer('pie')(p) }))
vi.mock('../presentation/HeatmapMoisGroupePresentation', () => ({ default: (p: Record<string, unknown>) => capturer('heatmap')(p) }))
vi.mock('../presentation/SwarmplotEspecesPresentation', () => ({ default: (p: Record<string, unknown>) => capturer('swarm')(p) }))
vi.mock('../presentation/GroupsEvolutionStreamPresentation', () => ({ default: (p: Record<string, unknown>) => capturer('stream')(p) }))
vi.mock('../presentation/ObservationsAnnuellesBarPresentation', () => ({ default: (p: Record<string, unknown>) => capturer('obsAnnuelles')(p) }))
vi.mock('../presentation/RichesseAnnuelleBarPresentation', () => ({ default: (p: Record<string, unknown>) => capturer('richesse')(p) }))
// Le Marimekko n'a pas de présentation : sa « présentation » est le composant Nivo lui-même.
vi.mock('@nivo/marimekko', () => ({ ResponsiveMarimekko: (p: Record<string, unknown>) => capturer('marimekko')(p) }))

const lr = (code: string) => ({ 'Code Statut': code, 'Label Statut': code })

const esp = (
  cdRef: string, groupe: string, group2: string, ordre: string, famille: string, code: string,
) => ({
  cdRef, nomValide: `Taxon ${cdRef}`, nomComplet: `Taxon ${cdRef}`, nomVern: `Vern ${cdRef}`,
  groupe, group2, regne: 'Animalia', phylum: 'P', classe: 'C', ordre, famille,
  listeRouge: lr(code), lrParListe: {}, statuts: [], patrimoniale: false, observations: [],
})

const speciesData = new Map<string, unknown>([
  ['1', esp('1', 'Chordés', 'Oiseaux', 'Passeriformes', 'Corvidae', 'LC')],
  ['2', esp('2', 'Chordés', 'Oiseaux', 'Passeriformes', 'Turdidae', 'NT')],
  ['3', esp('3', 'Chordés', 'Oiseaux', 'Accipitriformes', 'Accipitridae', 'VU')],
  ['4', esp('4', 'Arthropodes', 'Insectes', 'Lepidoptera', 'Nymphalidae', 'VU')],
  ['5', esp('5', 'Arthropodes', '', 'Coleoptera', 'Carabidae', 'DD')],
  ['6', esp('6', 'Chordés', 'Oiseaux', 'Passeriformes', 'Corvidae', '')],
])

const obs = (cdRef: string, sp: string | null, an: number, mois: number, nb: number) =>
  ({ 'Cd Ref': cdRef, 'Cd Ref Sp': sp, 'An Obs': an, 'Mois Obs': mois, 'Nb Obs': nb })

const communeData = new Map<string, unknown>([
  ['Z1', {
    insee: 'Z1', nom: 'Zone 1', phenologie: [], totalObs: 0, totalEsp: 0,
    observations: [
      obs('1', '1', 2020, 3, 5), obs('1', '1', 2021, 5, 2),
      obs('2', '2', 2020, 5, 8),
      obs('3', '3', 2021, 3, 1),
      obs('4', '4', 2020, 3, 4), obs('4', '4', 2021, 7, 6),
      obs('5', '5', 2021, 5, 3),
      obs('6', null, 2020, 3, 7),
      obs('X', 'X', 2020, 3, 99),
    ],
  }],
  ['Z2', {
    insee: 'Z2', nom: 'Zone 2', phenologie: [], totalObs: 0, totalEsp: 0,
    observations: [obs('1', '1', 2020, 3, 3), obs('2', '2', 2021, 5, 1), obs('4', '4', 2020, 3, 2)],
  }],
])

const JEUX: Record<string, Record<string, unknown>> = {
  'sans filtre': {},
  'selectedGroupe = Chordés': { selectedGroupe: 'Chordés' },
  'selectedFamille = Corvidae seule': { selectedFamille: 'Corvidae' },
}

const filtresInitiaux = useAppStore.getState().filters

/** Rend les props sérialisables et stables : fonctions, Map, Set, éléments React. */
function serialiser(v: unknown): unknown {
  if (typeof v === 'function') return '[fn]'
  if (v instanceof Map) return { __map: Array.from(v.entries()).map(([k, x]) => [k, serialiser(x)]) }
  if (v instanceof Set) return { __set: Array.from(v).map(serialiser) }
  if (React.isValidElement(v)) return '[element]'
  if (Array.isArray(v)) return v.map(serialiser)
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, serialiser(x)]))
  }
  return v
}

const COMPARAISON = { comparisonCode: 'Z2', currentTerritoireLabel: 'Zone 1', comparisonTerritoireLabel: 'Zone 2' }

const CONTENEURS: Array<{ nom: string; rendre: () => React.ReactElement }> = [
  { nom: 'bubble', rendre: () => <GroupBubble codeZone="Z1" {...COMPARAISON} /> },
  { nom: 'pie', rendre: () => <PieGroupes codeZone="Z1" /> },
  { nom: 'heatmap', rendre: () => <HeatmapMoisGroupe codeZone="Z1" {...COMPARAISON} /> },
  { nom: 'marimekko', rendre: () => <MarimekkoGroupesStatuts codeZone="Z1" {...COMPARAISON} /> },
  { nom: 'swarm', rendre: () => <SwarmplotEspeces codeZone="Z1" {...COMPARAISON} /> },
  { nom: 'stream', rendre: () => <GroupsEvolutionStream codeZone="Z1" {...COMPARAISON} /> },
  { nom: 'obsAnnuelles', rendre: () => <ObservationsAnnuellesBar codeZone="Z1" /> },
  { nom: 'richesse', rendre: () => <RichesseAnnuelleBar codeZone="Z1" /> },
]

/** Le Marimekko porte son libellé de niveau dans l'infobulle : on la rend sur une cellule fictive. */
function propsMarimekko(p: Record<string, unknown>): unknown {
  const tooltip = p.tooltip as (arg: unknown) => React.ReactElement
  const data = p.data as Array<{ id: string }>
  const bulle = tooltip({
    bar: { id: 'LC', color: '#000', datum: { id: data[0].id, value: 1, data: { ...data[0], LC: 1 } } },
  })
  return { ...(serialiser(p) as object), infobulle: serialiser(bulle.props) }
}

beforeEach(() => {
  for (const k of Object.keys(captures)) delete captures[k]
})
afterEach(() => {
  cleanup()
  useAppStore.setState({ filters: { ...filtresInitiaux } })
})

describe('golden des props des conteneurs à drill du territoire (AC2)', () => {
  for (const [jeu, filtres] of Object.entries(JEUX)) {
    for (const { nom, rendre } of CONTENEURS) {
      it(`${nom}, ${jeu}`, async () => {
        useAppStore.setState({
          communeData: communeData as never,
          speciesData: speciesData as never,
          filters: { ...filtresInitiaux, ...filtres },
        })
        render(rendre())
        await act(async () => {})
        const p = captures[nom] as Record<string, unknown>
        expect(p).toBeDefined()
        expect(nom === 'marimekko' ? propsMarimekko(p) : serialiser(p)).toMatchSnapshot()
      })
    }
  }
})
