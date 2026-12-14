// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La sortie unique de la surface et les entrées du sommaire (story `backlog-sommaire-12`, AC2, AC3,
 * AC5, AC7, AC8) : `segmentsDeLaSurface`, `pilulesDuGroupe`, `entreesDuSommaire`, dans le module du
 * noyau de composition.
 *
 * Une seule valeur (les segments de la surface) gouverne les entrées du sommaire ET les groupes du
 * chipset : ce fichier prouve ce qu'elle contient ; `sectionTocCablage.test.ts` prouve que les trois
 * hôtes la calculent une fois et la passent aux deux.
 */
import { describe, expect, it } from 'vitest'
import { clesAffichees, entreesDuSommaire, pilulesDuGroupe, segmentsDeLaSurface } from '../composerAffichage'
import { grouperLesCases, repartirCases } from '@/components/filters/ChipsetSections'
import type { Bloc, BlocSection, BlocSectionEspece } from '@/lib/layoutConfig'

const section = (id: string, cles: string[], extra: Partial<BlocSectionEspece> = {}): BlocSectionEspece => ({
  type: 'section',
  id,
  titre: `Titre ${id}`,
  blocs: cles.map((cle) => ({ type: 'stat', cle })),
  ...extra,
})
const stat = (cle: string): Bloc => ({ type: 'stat', cle })
const ids = (segments: readonly { id: string; section: BlocSection | null }[]) =>
  segments.filter((s) => s.section !== null).map((s) => s.id)

const A = section('sec-aaaaaa', ['groupes', 'phenologie'])
const B = section('sec-bbbbbb', ['cleRetiree'])
const C = section('sec-cccccc', [])
const D = section('sec-dddddd', ['listesRouges'], { disponibilite: 'taxon' })

describe('AC2, segmentsDeLaSurface : la sortie unique', () => {
  it('rend les blocs de section eux-mêmes, dans l’ordre du layout', () => {
    const segments = segmentsDeLaSurface<string>([A, D], new Set(['groupes', 'listesRouges']))
    expect(ids(segments)).toEqual(['sec-aaaaaa', 'sec-dddddd'])
    expect(segments[0].section).toBe(A)
  })

  it('retire une section sans membre au catalogue de la surface, et une section vide', () => {
    expect(ids(segmentsDeLaSurface<string>([A, B, C], new Set(['groupes'])))).toEqual(['sec-aaaaaa'])
  })

  it('ne lit jamais la visibilité : un membre au catalogue suffit (D4)', () => {
    expect(ids(segmentsDeLaSurface<string>([A], new Set(['phenologie'])))).toEqual(['sec-aaaaaa'])
  })

  it('fiche : une section indisponible dans ce contexte n’a pas de segment', () => {
    const catalogue = new Set(['groupes', 'listesRouges'])
    const surface = (ctx: { contexte: 'espece' } | { contexte: 'taxon'; rang: 'famille' }) =>
      ids(segmentsDeLaSurface<string>([A, D], catalogue, { ctx, rendables: catalogue }))
    expect(surface({ contexte: 'espece' })).toEqual(['sec-aaaaaa'])
    expect(surface({ contexte: 'taxon', rang: 'famille' })).toEqual(['sec-aaaaaa', 'sec-dddddd'])
  })

  it('garde les suites de racine (rangée de tête du chipset), sans en faire une entrée', () => {
    const segments = segmentsDeLaSurface<string>([stat('kpiCards'), A], new Set(['kpiCards', 'groupes']))
    expect(segments.map((s) => s.id)).toHaveLength(2)
    expect(segments[0].section).toBeNull()
    expect(entreesDuSommaire(segments, { allumees: new Set(), pilotables: new Set(), libelle: String })).toHaveLength(1)
  })

  it('une clé vue d’abord dans une autre section n’y est pas membre (première occurrence)', () => {
    const E = section('sec-eeeeee', ['groupes'])
    expect(ids(segmentsDeLaSurface<string>([A, E], new Set(['groupes'])))).toEqual(['sec-aaaaaa'])
  })
})

describe('AC2 et AC14, la même valeur gouverne les entrées et les groupes du chipset', () => {
  const catalogue = new Set(['groupes', 'phenologie', 'listesRouges', 'annuel'])
  const F = section('sec-ffffff', ['listesRouges', 'annuel'])
  const cases = (cles: string[]) => cles.map((key) => ({ key, label: key }))

  it('une section indisponible n’a ni entrée ni groupe', () => {
    const G = section('sec-gggggg', ['annuel'], { disponibilite: 'taxon' })
    const segments = segmentsDeLaSurface<string>([A, G], catalogue, { ctx: { contexte: 'espece' }, rendables: catalogue })
    const entrees = entreesDuSommaire(segments, { allumees: catalogue, pilotables: catalogue, libelle: String })
    const { groupes } = repartirCases(cases(['groupes', 'phenologie']), [], segments)
    expect(entrees.map((e) => e.section.id)).toEqual(['sec-aaaaaa'])
    expect(groupes.map((g) => g.cle)).toEqual(['sec-aaaaaa'])
  })

  it('toutes les sections indisponibles : aucune entrée, et le chipset ne groupe rien', () => {
    const H = section('sec-hhhhhh', ['groupes'], { disponibilite: 'taxon' })
    const segments = segmentsDeLaSurface<string>([H], catalogue, { ctx: { contexte: 'espece' }, rendables: catalogue })
    expect(entreesDuSommaire(segments, { allumees: catalogue, pilotables: catalogue, libelle: String })).toEqual([])
    const { groupes, nbGroupables } = repartirCases([], [], segments)
    expect(groupes).toEqual([])
    expect(grouperLesCases(nbGroupables, groupes.length)).toBe(false)
  })

  it('AC3, une seule section : une entrée au sommaire, chipset à plat', () => {
    const segments = segmentsDeLaSurface<string>([F], catalogue)
    expect(entreesDuSommaire(segments, { allumees: catalogue, pilotables: catalogue, libelle: String })).toHaveLength(1)
    const { groupes, nbGroupables } = repartirCases(cases(['listesRouges', 'annuel']), [], segments)
    expect(grouperLesCases(nbGroupables, groupes.length), 'un seul groupe : jamais groupé').toBe(false)
  })
})

describe('AC7, pilulesDuGroupe', () => {
  it('membres ∩ pilotables, dans l’ordre des membres (celui du layout), jamais celui des pilotables', () => {
    expect(pilulesDuGroupe(['c', 'a', 'b'], new Set(['b', 'c']))).toEqual(['c', 'b'])
  })

  it('aucun pilotable (verrou) : aucune pilule', () => {
    expect(pilulesDuGroupe(['a', 'b'], new Set())).toEqual([])
  })

  it('une clé présente dans deux sections n’a de pilule que dans la première (première occurrence)', () => {
    const E = section('sec-eeeeee', ['groupes', 'annuel'])
    const catalogue = new Set(['groupes', 'phenologie', 'annuel'])
    const entrees = entreesDuSommaire(segmentsDeLaSurface<string>([A, E], catalogue), {
      allumees: catalogue,
      pilotables: catalogue,
      libelle: String,
    })
    expect(entrees.map((e) => e.pilules.map((p) => p.cle))).toEqual([['groupes', 'phenologie'], ['annuel']])
  })
})

describe('AC5 et AC7, pastille et pilules ont la même source', () => {
  const catalogue = new Set(['groupes', 'phenologie', 'fiche.description'])
  const I = section('sec-iiiiii', ['groupes', 'phenologie', 'fiche.description'])
  const entree = (allumees: string[], pilotables = ['groupes', 'phenologie']) =>
    entreesDuSommaire(segmentsDeLaSurface<string>([I], catalogue), {
      allumees: new Set(allumees),
      pilotables: new Set(pilotables),
      libelle: (k) => `Libellé ${k}`,
    })[0]

  it('la pastille compte les membres allumés et rendus, dans l’ordre du layout', () => {
    expect(entree(['phenologie', 'groupes']).affichees).toEqual(['groupes', 'phenologie'])
  })

  it('une pilule est active exactement quand sa statistique est comptée par la pastille', () => {
    const e = entree(['phenologie', 'fiche.description'])
    for (const p of e.pilules) expect(p.active, p.cle).toBe(e.affichees.includes(p.cle))
    expect(e.pilules.map((p) => [p.cle, p.active])).toEqual([['groupes', false], ['phenologie', true]])
  })

  it('un bloc rendu sans pilule (éditorial) compte à la pastille, sans pilule', () => {
    const e = entree(['fiche.description'])
    expect(e.affichees).toEqual(['fiche.description'])
    expect(e.pilules.map((p) => p.cle)).toEqual(['groupes', 'phenologie'])
  })

  it('tout éteint : l’entrée reste, à 0, ses pilules aussi (D4, AC7)', () => {
    const e = entree([])
    expect(e.affichees).toEqual([])
    expect(e.pilules).toHaveLength(2)
  })

  it('le nom de la pilule vient du libellé de l’hôte, quel que soit l’état', () => {
    expect(entree([]).pilules[0].libelle).toBe('Libellé groupes')
    expect(entree(['groupes']).pilules[0].libelle).toBe('Libellé groupes')
  })
})

describe('AC5, clesAffichees : allumé et rendu', () => {
  it('statsOrder moins les écartées, plus les blocs toujours rendus', () => {
    const s = clesAffichees({ statsOrder: ['a', 'b'], grilleRendue: true, ecartees: new Set(['b']), toujoursRendues: ['ed'] })
    expect([...s].sort()).toEqual(['a', 'ed'])
  })

  it('grille non rendue (chargement, données limitées) : aucune statistique pilotée', () => {
    expect([...clesAffichees({ statsOrder: ['a'], grilleRendue: false, toujoursRendues: ['ed'] })]).toEqual(['ed'])
    expect(clesAffichees({ statsOrder: ['a'], grilleRendue: false }).size).toBe(0)
  })
})
