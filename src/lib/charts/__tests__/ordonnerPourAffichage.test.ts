// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `ordonnerPourAffichage` (story `backlog-sommaire-6-ordonner-pour-affichage`).
 *
 * Clés de test : `H…` est `half`, `F…` est `full`, `U…` n'a pas de largeur connue (`undefined`).
 * Les propriétés tournent sur un générateur à graine fixe écrit à la main (aucune dépendance).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ID_RACINE_FIN,
  ordonnerPourAffichage,
  type GroupeAffiche,
  type ModeAffichage,
} from '../ordonnerPourAffichage'
import {
  PRESENTATION_PAR_DEFAUT,
  aplatirMonde,
  type Bloc,
  type BlocContenu,
  type BlocSection,
  type BlocSectionEspece,
  type LayoutMondePublic,
} from '@/lib/layoutConfig'
import { insertStatIntoOrder } from '@/store/reducers/filterReducer'
import {
  BATTERIE,
  UNIVERS,
  aleatoire,
  MODES,
  PAGE_ADMIN,
  PAGE_VISITEUR,
  SOMMAIRE,
  largeur,
  section,
  stat,
  type Cas,
  type Largeur,
} from './fixtures/batterieAffichage'

// ─── Outils ──────────────────────────────────────────────────────────────────

function ordonner(statsOrder: readonly string[], blocs: readonly Bloc[], mode: ModeAffichage, getWidth = largeur) {
  return ordonnerPourAffichage(statsOrder, blocs, mode, getWidth)
}

/** La forme lisible d'une sortie : `id` et `cles` de chaque groupe. */
const resume = (groupes: readonly GroupeAffiche<string>[]) => groupes.map((g) => [g.id, [...g.cles]] as const)

const repliGlobal = (ks: readonly string[], getWidth = largeur) =>
  ks.reduce<string[]>((acc, k) => insertStatIntoOrder(acc, k, getWidth), [])

function gelerEnProfondeur<T>(valeur: T): T {
  if (valeur && typeof valeur === 'object') {
    Object.values(valeur).forEach(gelerEnProfondeur)
    Object.freeze(valeur)
  }
  return valeur
}

/** Les `half` de `cles`, en indices à partir de 0 : le `2k+1` suit immédiatement le `2k`. */
function halfsApparies(cles: readonly string[], getWidth = largeur): boolean {
  const positions = cles.flatMap((k, i) => (getWidth(k) === 'half' ? [i] : []))
  for (let j = 1; j < positions.length; j += 2) if (positions[j] !== positions[j - 1] + 1) return false
  return true
}

const sousSuite = (ks: readonly string[], garder: (k: string) => boolean) => ks.filter(garder)

const aUneSection = (blocs: readonly Bloc[]) => blocs.some((b) => b.type === 'section')
const enModePage = (c: Cas) => c.mode.titres === 'page' && aUneSection(c.blocs)

// ─── AC1 : un module pur et feuille ──────────────────────────────────────────

describe('AC1, un module pur', () => {
  const source = readFileSync(join(__dirname, '..', 'ordonnerPourAffichage.ts'), 'utf8')

  it("n'est ni client, ni React, ni store, ni base, ni registre", () => {
    expect(source).not.toMatch(/^['"]use client['"]/m)
    const imports = [...source.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'([^']+)'/gm)].map((m) => ({
      type: Boolean(m[1]),
      module: m[2],
    }))
    // Seuls les types du noyau `layout_config` (story 4) et la primitive du face-à-face.
    expect(imports).toEqual([
      { type: true, module: '@/lib/layoutConfig' },
      { type: false, module: '@/store/reducers/filterReducer' },
    ])
  })

  it('ne mute jamais ses entrées (entrées gelées en profondeur)', () => {
    for (const c of BATTERIE.slice(0, 200)) {
      const blocs = gelerEnProfondeur(structuredClone(c.blocs))
      const statsOrder = Object.freeze([...c.statsOrder])
      expect(() => ordonner(statsOrder, blocs, c.mode)).not.toThrow()
      expect(statsOrder).toEqual(c.statsOrder)
    }
  })

  it('rend le BlocSection résolu lui-même, pas une projection', () => {
    const s = section('sec-aaaaaa', ['H1'])
    const [g] = ordonner(['H1'], [s], PAGE_ADMIN)
    expect(g.section).toBe(s)
  })

  it('items est la seule source : cles = items.map(i => i.cle), sur toute la batterie', () => {
    for (const c of BATTERIE) {
      for (const g of ordonner(c.statsOrder, c.blocs, c.mode)) {
        expect(g.cles).toEqual(g.items.map((i) => i.cle))
      }
    }
  })

  it('une clé du layout garde son bloc ; une clé hors layout reçoit un BlocStat synthétisé', () => {
    const bloc = stat('F1')
    const [g] = ordonner(['F1', 'F9'], [bloc], SOMMAIRE)
    expect(g.items[0]).toBe(bloc)
    expect(g.items[1]).toEqual({ type: 'stat', cle: 'F9' })
  })
})

// ─── AC2 et AC3 : repli global ───────────────────────────────────────────────

describe('AC2, mode sommaire : repli global', () => {
  // Clics H1, F, H2, H3, retrait de H2, clic H4 : le store d'avant garde [H1, F, H3, H4].
  const blocs = ['H1', 'F', 'H2', 'H3', 'H4'].map(stat)

  it("l'exemple de référence : [H1, F, H3, H4] s'affiche [H1, H3, F, H4]", () => {
    const sortie = ordonner(['H1', 'F', 'H3', 'H4'], blocs, SOMMAIRE)
    expect(sortie).toHaveLength(1)
    expect(sortie[0].section).toBeNull()
    expect(sortie[0].cles).toEqual(['H1', 'H3', 'F', 'H4'])
  })

  it("le mode sommaire ignore l'ordre admin, même avec des sections", () => {
    const avecSections = [section('sec-aaaaaa', ['H4', 'H3']), section('sec-bbbbbb', ['F', 'H1'])]
    expect(ordonner(['H1', 'F', 'H3', 'H4'], avecSections, { titres: 'sommaire', ordre: 'admin' })[0].cles).toEqual([
      'H1', 'H3', 'F', 'H4',
    ])
  })

  it('idempotence : replier une suite déjà repliée ne la change pas', () => {
    for (const c of BATTERIE) {
      const [une] = ordonner(c.statsOrder, c.blocs, SOMMAIRE)
      const [deux] = ordonner(une.cles, c.blocs, SOMMAIRE)
      expect(deux.cles).toEqual(une.cles)
    }
  })

  it('(c) sur toute la batterie, la sortie est le repli global de statsOrder', () => {
    for (const c of BATTERIE) {
      const sortie = ordonner(c.statsOrder, c.blocs, { titres: 'sommaire', ordre: c.mode.ordre })
      expect(sortie).toHaveLength(1)
      expect(sortie[0].cles).toEqual(repliGlobal(c.statsOrder))
    }
  })
})

describe('AC3, sans section : comme le mode sommaire', () => {
  it('quel que soit le mode, des blocs sans section donnent le repli global', () => {
    for (const c of BATTERIE.filter((x) => !aUneSection(x.blocs))) {
      for (const mode of MODES) {
        expect(resume(ordonner(c.statsOrder, c.blocs, mode))).toEqual(resume(ordonner(c.statsOrder, c.blocs, SOMMAIRE)))
      }
    }
  })

  it('une instance sans layout_config (racine plate dérivée) : repli global même si titres vaut page', () => {
    const blocs = ['H1', 'F1', 'H2'].map(stat)
    expect(resume(ordonner(['F1', 'H2', 'H1'], blocs, PAGE_ADMIN))).toEqual([['racine:H1', ['F1', 'H2', 'H1']]])
  })

  it('R6-13 : ajouter une section, même vide, fait passer au mode page et réordonne la racine', () => {
    const racine = ['H1', 'F1', 'H2'].map(stat)
    const statsOrder = ['F1', 'H2', 'H1']
    expect(ordonner(statsOrder, racine, PAGE_ADMIN)[0].cles).toEqual(['F1', 'H2', 'H1'])
    const avecSectionVide = ordonner(statsOrder, [...racine, section('sec-vide00', [])], PAGE_ADMIN)
    expect(resume(avecSectionVide)).toEqual([
      ['racine:H1', ['H1', 'H2', 'F1']],
      ['sec-vide00', []],
    ])
  })
})

// ─── AC4 à AC6 : mode page ───────────────────────────────────────────────────

describe('AC4 et AC5, mode page', () => {
  const blocs = [section('sec-aaaaaa', ['F1', 'H1', 'H2']), section('sec-bbbbbb', ['H3', 'F2'])]
  const statsOrder = ['H2', 'F2', 'H1', 'F1', 'H3']

  it("ordre admin : l'ordre du layout, restreint aux clés visibles, replié", () => {
    expect(resume(ordonner(statsOrder, blocs, PAGE_ADMIN))).toEqual([
      ['sec-aaaaaa', ['F1', 'H1', 'H2']],
      ['sec-bbbbbb', ['H3', 'F2']],
    ])
  })

  it("ordre visiteur : l'ordre de statsOrder dans chaque section, replié", () => {
    expect(resume(ordonner(statsOrder, blocs, PAGE_VISITEUR))).toEqual([
      ['sec-aaaaaa', ['H2', 'H1', 'F1']],
      ['sec-bbbbbb', ['F2', 'H3']],
    ])
  })

  it('les groupes suivent toujours l’ordre des blocs', () => {
    const inverse = [...blocs].reverse()
    expect(ordonner(statsOrder, inverse, PAGE_VISITEUR).map((g) => g.id)).toEqual(['sec-bbbbbb', 'sec-aaaaaa'])
  })
})

describe('AC6, la racine', () => {
  const blocs: Bloc[] = [stat('H1'), stat('F1'), section('sec-aaaaaa', ['H2']), stat('H3'), stat('F2')]

  it('chaque suite de stats hors section forme, à sa place, un groupe sans titre', () => {
    const sortie = ordonner(['F2', 'H2', 'H1', 'H3', 'F1'], blocs, PAGE_VISITEUR)
    expect(resume(sortie)).toEqual([
      ['racine:H1', ['H1', 'F1']],
      ['sec-aaaaaa', ['H2']],
      ['racine:H3', ['F2', 'H3']],
    ])
    expect(sortie[0].section).toBeNull()
    expect(sortie[2].section).toBeNull()
  })

  it('un groupe de racine sans clé visible est gardé, avec ses membres (rallumage après « Tout effacer »)', () => {
    const sortie = ordonner(['H2'], blocs, PAGE_ADMIN)
    expect(sortie.map((g) => [g.id, [...g.cles], [...g.membres]])).toEqual([
      ['racine:H1', [], ['H1', 'F1']],
      ['sec-aaaaaa', ['H2'], ['H2']],
      ['racine:H3', [], ['H3', 'F2']],
    ])
  })

  it("un segment de racine sans aucun membre n'émet pas de groupe", () => {
    const sortie = ordonner(['H1'], [section('sec-aaaaaa', ['H1', 'F1']), stat('F1'), stat('H1')], PAGE_ADMIN)
    expect(sortie.map((g) => g.id)).toEqual(['sec-aaaaaa'])
  })

  it('un groupe de section est toujours émis, même sans membre', () => {
    const sortie = ordonner(['H1'], [stat('H1'), section('sec-vide00', []), section('sec-double', ['H1'])], PAGE_ADMIN)
    expect(sortie.map((g) => [g.id, [...g.membres]])).toEqual([
      ['racine:H1', ['H1']],
      ['sec-vide00', []],
      ['sec-double', []],
    ])
  })

  it('un bloc de type inconnu est ignoré, sans couper le segment de racine', () => {
    const inconnu = { type: 'texte', contenu: 'x' } as unknown as Bloc
    const sortie = ordonner(['H1', 'H2'], [stat('H1'), inconnu, stat('H2'), section('sec-aaaaaa', [])], PAGE_ADMIN)
    expect(resume(sortie)).toEqual([
      ['racine:H1', ['H1', 'H2']],
      ['sec-aaaaaa', []],
    ])
  })
})

// ─── AC7 : appariement par groupe ────────────────────────────────────────────

describe('AC7, appariement par groupe', () => {
  it('cas témoin A/B : deux half orphelins de deux sections ne sont jamais côte à côte', () => {
    const blocs = [section('sec-aaaaaa', ['H1']), section('sec-bbbbbb', ['H2'])]
    for (const mode of [PAGE_ADMIN, PAGE_VISITEUR]) {
      expect(resume(ordonner(['H1', 'H2'], blocs, mode))).toEqual([
        ['sec-aaaaaa', ['H1']],
        ['sec-bbbbbb', ['H2']],
      ])
    }
  })

  it('(h) cas témoin : la parité de la section A ne déplace rien dans la section B', () => {
    // Mutation (e) « repli global puis découpage » : [HA, F_B, H_B] replié donne [HA, H_B, F_B],
    // et B afficherait H_B en tête alors que le visiteur a cliqué F_B d'abord.
    const blocs = [section('sec-aaaaaa', ['HA']), section('sec-bbbbbb', ['F_B', 'H_B'])]
    const sortie = ordonner(['HA', 'F_B', 'H_B'], blocs, PAGE_VISITEUR)
    expect(sortie[1].cles).toEqual(['F_B', 'H_B'])
  })

  it("cas fiche : la fiche passe { titres: presentation.titres, ordre: 'admin' } en littéral", () => {
    const especes: BlocSectionEspece = {
      type: 'section',
      id: 'sec-pheno0',
      titre: 'Phénologie',
      disponibilite: 'espece',
      blocs: [stat('phenologie'), stat('calendarObs'), stat('radialBarPheno')],
    }
    const layout: LayoutMondePublic<'espece'> = {
      blocs: [stat('fiche.kpi'), especes, stat('fiche.map')],
      presentation: { ...PRESENTATION_PAR_DEFAUT.espece, titres: 'page' },
      origine: 'reglee',
    }
    const largeurFiche = (k: string): Largeur => (k === 'phenologie' || k === 'radialBarPheno' ? 'half' : 'full')
    const mode = { titres: layout.presentation.titres, ordre: 'admin' } as const
    for (const statsOrder of [
      ['radialBarPheno', 'fiche.map', 'calendarObs', 'phenologie', 'fiche.kpi'],
      ['fiche.kpi', 'phenologie', 'calendarObs', 'radialBarPheno', 'fiche.map'],
    ]) {
      const sortie = ordonnerPourAffichage(statsOrder, layout.blocs, mode, largeurFiche)
      expect(resume(sortie)).toEqual([
        ['racine:fiche.kpi', ['fiche.kpi']],
        ['sec-pheno0', ['phenologie', 'radialBarPheno', 'calendarObs']],
        ['racine:fiche.map', ['fiche.map']],
      ])
      expect((sortie[1].section as BlocSectionEspece).disponibilite).toBe('espece')
    }
  })

  it('appariement : dans chaque groupe, le half 2k+1 suit immédiatement le half 2k', () => {
    for (const c of BATTERIE) {
      for (const g of ordonner(c.statsOrder, c.blocs, c.mode)) expect(halfsApparies(g.cles)).toBe(true)
    }
  })

  it("(a) ordre admin : la sortie est invariante par permutation de statsOrder, hors 'racine:fin'", () => {
    const rnd = aleatoire(7)
    for (const c of BATTERIE.filter((x) => aUneSection(x.blocs))) {
      const permute = [...c.statsOrder].sort(() => rnd() - 0.5)
      const sansFin = (gs: readonly GroupeAffiche<string>[]) => resume(gs.filter((g) => g.id !== ID_RACINE_FIN))
      expect(sansFin(ordonner(permute, c.blocs, PAGE_ADMIN))).toEqual(sansFin(ordonner(c.statsOrder, c.blocs, PAGE_ADMIN)))
    }
  })

  it('(b) ordre visiteur : les full et les half de chaque groupe gardent l’ordre de statsOrder', () => {
    for (const c of BATTERIE.filter((x) => aUneSection(x.blocs))) {
      for (const g of ordonner(c.statsOrder, c.blocs, PAGE_VISITEUR)) {
        const dansLeGroupe = new Set(g.cles)
        const attendu = c.statsOrder.filter((k) => dansLeGroupe.has(k))
        const estHalf = (k: string) => largeur(k) === 'half'
        expect(sousSuite(g.cles, estHalf)).toEqual(sousSuite(attendu, estHalf))
        expect(sousSuite(g.cles, (k) => !estHalf(k))).toEqual(sousSuite(attendu, (k) => !estHalf(k)))
      }
    }
  })

  it("(d) une largeur inconnue se lit 'full'", () => {
    const pleine = (k: string): Largeur => largeur(k) ?? 'full'
    for (const c of BATTERIE) {
      expect(resume(ordonner(c.statsOrder, c.blocs, c.mode))).toEqual(resume(ordonner(c.statsOrder, c.blocs, c.mode, pleine)))
    }
  })

  it('(f) basculer une clé du groupe G laisse tous les autres groupes identiques (anti-saut)', () => {
    const rnd = aleatoire(11)
    const autres = (gs: readonly GroupeAffiche<string>[], idG: string) => resume(gs.filter((g) => g.id !== idG))
    for (const c of BATTERIE.filter(enModePage)) {
      const avant = ordonner(c.statsOrder, c.blocs, c.mode)
      // Retrait d'une clé visible.
      if (c.statsOrder.length > 0) {
        const k = c.statsOrder[Math.floor(rnd() * c.statsOrder.length)]
        const idG = avant.find((g) => g.cles.includes(k))!.id
        const apres = ordonner(c.statsOrder.filter((x) => x !== k), c.blocs, c.mode)
        expect(autres(apres, idG)).toEqual(autres(avant, idG))
      }
      // Ajout en fin de statsOrder d'une clé éteinte.
      const eteintes = UNIVERS.filter((x) => !c.statsOrder.includes(x))
      if (eteintes.length > 0) {
        const k = eteintes[Math.floor(rnd() * eteintes.length)]
        const apres = ordonner([...c.statsOrder, k], c.blocs, c.mode)
        const idG = apres.find((g) => g.cles.includes(k))!.id
        expect(autres(apres, idG)).toEqual(autres(avant, idG))
      }
    }
  })

  it('(g) retirer un groupe de la sortie ne change pas les autres ; le retirer des blocs fusionnerait deux segments', () => {
    const s = section('sec-aaaaaa', ['H2'])
    const blocs: Bloc[] = [stat('H1'), s, stat('H3')]
    const sortie = ordonner(['H1', 'H2', 'H3'], blocs, PAGE_ADMIN)
    expect(resume(sortie.filter((g) => g.id !== s.id))).toEqual([
      ['racine:H1', ['H1']],
      ['racine:H3', ['H3']],
    ])
    // En amont, la section retirée des blocs : plus de section, repli global, un seul groupe.
    expect(resume(ordonner(['H1', 'H2', 'H3'], blocs.filter((b) => b !== s), PAGE_ADMIN))).toEqual([
      ['racine:H1', ['H1', 'H2', 'H3']],
    ])
  })
})

// ─── AC8 : totalité ──────────────────────────────────────────────────────────

describe('AC8, totalité', () => {
  it('chaque clé de statsOrder apparaît exactement une fois dans la sortie', () => {
    for (const c of BATTERIE) {
      const toutes = ordonner(c.statsOrder, c.blocs, c.mode).flatMap((g) => g.cles)
      expect([...toutes].sort()).toEqual([...c.statsOrder].sort())
    }
  })

  it('cles ⊆ membres, sur chaque groupe', () => {
    for (const c of BATTERIE) {
      for (const g of ordonner(c.statsOrder, c.blocs, c.mode)) {
        const membres = new Set(g.membres)
        for (const k of g.cles) expect(membres.has(k)).toBe(true)
      }
    }
  })

  it("une clé hors layout tombe dans 'racine:fin', dans l'ordre de statsOrder, repliée", () => {
    const sortie = ordonner(['H9', 'H1', 'F9', 'H8'], [section('sec-aaaaaa', ['H1'])], PAGE_ADMIN)
    expect(resume(sortie)).toEqual([
      ['sec-aaaaaa', ['H1']],
      [ID_RACINE_FIN, ['H9', 'H8', 'F9']],
    ])
    expect(sortie[1].membres).toEqual(['H9', 'F9', 'H8'])
  })

  it("une clé présente deux fois dans le layout compte à sa première occurrence", () => {
    const blocs = [section('sec-aaaaaa', ['F1', 'H1']), section('sec-bbbbbb', ['H1', 'F2'])]
    expect(resume(ordonner(['H1', 'F1', 'F2'], blocs, PAGE_ADMIN))).toEqual([
      ['sec-aaaaaa', ['F1', 'H1']],
      ['sec-bbbbbb', ['F2']],
    ])
  })

  it('une clé du layout absente de statsOrder reste dans membres, pas dans cles', () => {
    const [g] = ordonner(['F1'], [section('sec-aaaaaa', ['H1', 'F1'])], PAGE_ADMIN)
    expect(g.cles).toEqual(['F1'])
    expect(g.membres).toEqual(['H1', 'F1'])
  })
})

// ─── AC11 et AC12 : id et membres ────────────────────────────────────────────

describe('AC11, id stable par groupe', () => {
  it('les id sont uniques sur toute la batterie', () => {
    for (const c of BATTERIE) {
      const ids = ordonner(c.statsOrder, c.blocs, c.mode).map((g) => g.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })

  it("id de racine : la première clé RETENUE du segment, indépendante de la visibilité", () => {
    const blocs: Bloc[] = [section('sec-aaaaaa', ['H1']), stat('H1'), stat('F1'), stat('H2')]
    const ids = (statsOrder: string[]) => ordonner(statsOrder, blocs, PAGE_VISITEUR).map((g) => g.id)
    expect(ids(['H1', 'F1', 'H2'])).toEqual(['sec-aaaaaa', 'racine:F1'])
    // Toutes les clés du segment éteintes : même id.
    expect(ids(['H1'])).toEqual(['sec-aaaaaa', 'racine:F1'])
  })

  it('id de racine inchangé quand une section est insérée avant le segment', () => {
    const racine: Bloc[] = [stat('F1'), stat('H2')]
    const avant = ordonner(['F1'], [section('sec-aaaaaa', []), ...racine], PAGE_ADMIN).map((g) => g.id)
    const apres = ordonner(['F1'], [section('sec-aaaaaa', []), section('sec-bbbbbb', []), ...racine], PAGE_ADMIN).map(
      (g) => g.id,
    )
    expect(avant).toEqual(['sec-aaaaaa', 'racine:F1'])
    expect(apres).toEqual(['sec-aaaaaa', 'sec-bbbbbb', 'racine:F1'])
  })

  it("mode sommaire : 'racine:<première clé du layout aplati>', ou 'racine:fin' sans clé au layout", () => {
    expect(ordonner(['F1'], [section('sec-aaaaaa', ['H3']), stat('F1')], SOMMAIRE)[0].id).toBe('racine:H3')
    expect(ordonner(['F1'], [section('sec-aaaaaa', [])], SOMMAIRE)[0].id).toBe(ID_RACINE_FIN)
    expect(ordonner([], [], SOMMAIRE)[0].id).toBe(ID_RACINE_FIN)
  })

  it("aucun id de racine ne heurte un id de section (forme 'sec-…')", () => {
    for (const c of BATTERIE) {
      for (const g of ordonner(c.statsOrder, c.blocs, c.mode)) {
        if (g.section === null) expect(g.id.startsWith('racine:')).toBe(true)
        else expect(g.id).toBe(g.section.id)
      }
    }
  })
})

describe('AC12, membres : l’appartenance au layout', () => {
  it('mode page : les membres de tous les groupes couvrent le layout aplati puis les clés hors layout, une fois chacune', () => {
    for (const c of BATTERIE.filter(enModePage)) {
      const layout = aplatirMonde({ blocs: c.blocs })
      const horsLayout = c.statsOrder.filter((k) => !layout.includes(k))
      const membres = ordonner(c.statsOrder, c.blocs, c.mode).flatMap((g) => g.membres)
      expect([...membres].sort()).toEqual([...layout, ...horsLayout].sort())
    }
  })

  it('mode sommaire : le layout aplati (première occurrence), puis les clés de statsOrder absentes du layout', () => {
    const blocs: Bloc[] = [stat('F1'), section('sec-aaaaaa', ['H1', 'F1', 'H2'])]
    const [g] = ordonner(['H9', 'H2', 'F8'], blocs, SOMMAIRE)
    expect(g.membres).toEqual(['F1', 'H1', 'H2', 'H9', 'F8'])
  })
})
