// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `sommaireActif` et `deriverDispositif` (story `backlog-sommaire-11a`, AC2, AC4) : le prédicat
 * unique du dispositif de sections, et la dérivation unique d'un monde.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { aplatirMonde, deriverDispositif, sommaireActif, type Bloc } from '@/lib/layoutMonde'

const stat = (cle: string): Bloc => ({ type: 'stat', cle })
const section = (id: string, cles: string[]): Bloc => ({ type: 'section', id, titre: id, blocs: cles.map((cle) => ({ type: 'stat', cle })) })

describe('sommaireActif', () => {
  it('faux sans bloc, faux sur une racine plate (toute instance sans ligne layout_config)', () => {
    expect(sommaireActif({ blocs: [] })).toBe(false)
    expect(sommaireActif({ blocs: [stat('kpiCards'), stat('groupes')] })).toBe(false)
  })

  it('vrai dès une section, même vide, même après des stats de racine', () => {
    expect(sommaireActif({ blocs: [section('sec-aaaaaa', [])] })).toBe(true)
    expect(sommaireActif({ blocs: [stat('kpiCards'), section('sec-aaaaaa', ['groupes'])] })).toBe(true)
  })

  it('aucun paramètre d’appareil : une seule entrée, le monde (D-S8)', () => {
    expect(sommaireActif.length).toBe(1)
  })

  it('vit dans le module feuille, sans import à l’exécution', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/layoutMonde.ts'), 'utf8')
    const imports = [...source.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'[^']+'/gm)]
    expect(imports.every((m) => Boolean(m[1]))).toBe(true)
  })
})

describe('deriverDispositif', () => {
  const S1 = section('sec-aaaaaa', ['groupes', 'kpiCards', 'phenologie'])
  const S2 = section('sec-bbbbbb', ['listesRouges', 'groupes'])
  const blocs: Bloc[] = [stat('kpiCards'), S1, stat('cartePointages'), S2]
  const d = deriverDispositif({ blocs })

  it('garde les blocs reçus et liste les sections résolues elles-mêmes, dans l’ordre', () => {
    expect(d.blocs).toBe(blocs)
    expect(d.sections).toEqual([S1, S2])
    expect(d.sections[0]).toBe(S1)
  })

  it('table clé vers section : première occurrence, comme aplatirMonde ; aucune entrée pour la racine', () => {
    expect(Object.fromEntries(d.sectionDe)).toEqual({
      groupes: 'sec-aaaaaa',
      phenologie: 'sec-aaaaaa',
      listesRouges: 'sec-bbbbbb',
    })
    expect(d.sectionDe.has('kpiCards')).toBe(false)
    expect(d.sectionDe.has('cartePointages')).toBe(false)
    // Toutes les clés de la table sont des clés du monde aplati.
    for (const k of d.sectionDe.keys()) expect(aplatirMonde({ blocs })).toContain(k)
  })

  it('sans section : table vide, aucune section', () => {
    const vide = deriverDispositif({ blocs: [stat('groupes')] })
    expect(vide.sectionDe.size).toBe(0)
    expect(vide.sections).toEqual([])
  })
})
