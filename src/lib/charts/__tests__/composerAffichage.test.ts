// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le noyau de composition de l'affichage (story `backlog-sommaire-11a`, AC6, C0) : les cinq étapes de
 * la story 6, les segments du layout pour le chipset, les éditoriaux comme membres toujours visibles.
 *
 * Clés synthétiques de la batterie : `H…` est `half`, `F…` est `full`, `U…` sans largeur connue.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { composerAffichage, segmenterLayout, CLES_HORS_GRILLE, type GroupeCompose } from '../composerAffichage'
import { ordonnerPourAffichage, type ModeAffichage } from '../ordonnerPourAffichage'
import type { Bloc, BlocSectionEspece } from '@/lib/layoutConfig'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { FICHE_VISU_REGISTRY } from '@/lib/fiches/registry'
import { ficheGetColSpan } from '@/lib/visu/ficheVisibility'
import { largeurTerritoire } from '@/lib/statsRegistry/largeurs'
import { largeurFiche } from '@/lib/fiches/largeurs'
import {
  BATTERIE,
  PAGE_ADMIN,
  SOMMAIRE,
  batterie,
  largeur,
  section,
  stat,
} from './fixtures/batterieAffichage'

const resume = (groupes: readonly GroupeCompose<string>[]) => groupes.map((g) => [g.id, [...g.cles]] as const)

/** La largeur rendue d'une clé selon la règle historique des deux grilles (`ficheGetColSpan`). */
const largeurHistorique = (cles: readonly string[], k: string, getWidth: (k: string) => 'half' | 'full' | undefined) =>
  ficheGetColSpan(cles, k, getWidth) === 'col-span-1' ? 'half' : 'full'

const sectionEspece = (id: string, cles: readonly string[], extra: Partial<BlocSectionEspece> = {}): BlocSectionEspece => ({
  ...section(id, cles),
  ...extra,
})

// ─── Un module pur ───────────────────────────────────────────────────────────

describe('AC6, un noyau pur', () => {
  const source = readFileSync(join(__dirname, '..', 'composerAffichage.ts'), 'utf8')

  it("n'est ni client, ni React, ni store", () => {
    expect(source).not.toMatch(/^['"]use client['"]/m)
    expect(source).not.toMatch(/from\s+'react'/)
    expect(source).not.toMatch(/from\s+'@\/store\//)
    expect(source).not.toMatch(/from\s+'zustand/)
  })
})

// ─── Sans étape 2 ni éditorial : exactement ordonnerPourAffichage ─────────────

describe('AC6, la batterie de la story 6, étendue aux deux stores', () => {
  it('clés synthétiques : mêmes groupes que ordonnerPourAffichage, sur toute la batterie', () => {
    for (const c of BATTERIE) {
      const attendu = ordonnerPourAffichage(c.statsOrder, c.blocs, c.mode, largeur)
      const { groupes } = composerAffichage({ statsOrder: c.statsOrder, blocs: c.blocs, mode: c.mode, getWidth: largeur })
      expect(resume(groupes)).toEqual(resume(attendu as readonly GroupeCompose<string>[]))
    }
  })

  const STORES = [
    { nom: 'territoire', univers: STATS_REGISTRY.map((s) => s.key as string), getWidth: largeurTerritoire },
    {
      nom: 'fiche',
      univers: [...FICHE_VISU_REGISTRY.filter((e) => e.kind !== 'editorial').map((e) => e.key), ...STATS_REGISTRY.map((s) => s.key as string)],
      getWidth: largeurFiche,
    },
  ] as const

  it.each(STORES)('$nom : mêmes groupes, et la largeur de l’étape 5 est la règle historique de la grille', ({ univers, getWidth }) => {
    // Hors grille exclus : le noyau les force `full`, ce que leur registre dit déjà (test dédié plus bas).
    const grille = univers.filter((k) => !CLES_HORS_GRILLE.has(k))
    for (const c of batterie(grille, 20261019, 300)) {
      const attendu = ordonnerPourAffichage(c.statsOrder, c.blocs, c.mode, getWidth)
      const { groupes } = composerAffichage({ statsOrder: c.statsOrder, blocs: c.blocs, mode: c.mode, getWidth })
      expect(resume(groupes)).toEqual(resume(attendu as readonly GroupeCompose<string>[]))
      for (const g of groupes) {
        expect([...g.largeurs.keys()]).toEqual([...g.cles])
        for (const k of g.cles) expect(g.largeurs.get(k), k).toBe(largeurHistorique(g.cles, k, getWidth))
      }
    }
  })

  it('les blocs hors grille sont déjà `full` dans leur registre : les forcer ne change rien aujourd’hui', () => {
    for (const k of CLES_HORS_GRILLE) {
      const w = largeurTerritoire(k) ?? largeurFiche(k)
      expect(w, k).toBe('full')
    }
  })

  it('ne mute ni statsOrder ni les blocs', () => {
    for (const c of BATTERIE.slice(0, 100)) {
      const statsOrder = Object.freeze([...c.statsOrder])
      const blocs = structuredClone(c.blocs)
      composerAffichage({ statsOrder, blocs, mode: c.mode, getWidth: largeur, editoriaux: ['F9'], ecartees: new Set(['H1']) })
      expect(blocs).toEqual(c.blocs)
    }
  })
})

// ─── Étape 5 : largeur par groupe ─────────────────────────────────────────────

describe('AC6, étape 5 : la largeur se calcule par groupe', () => {
  it('un half orphelin en fin de groupe s’élargit ; une paire reste en demi', () => {
    const blocs = [section('sec-aaaaaa', ['H1', 'H2']), section('sec-bbbbbb', ['H3'])]
    const { groupes } = composerAffichage({ statsOrder: ['H1', 'H2', 'H3'], blocs, mode: PAGE_ADMIN, getWidth: largeur })
    expect(groupes.map((g) => Object.fromEntries(g.largeurs))).toEqual([{ H1: 'half', H2: 'half' }, { H3: 'full' }])
  })

  it('une largeur inconnue se lit `full`', () => {
    const { groupes } = composerAffichage({ statsOrder: ['U0'], blocs: [], mode: SOMMAIRE, getWidth: largeur })
    expect(groupes[0].largeurs.get('U0')).toBe('full')
  })
})

// ─── Étape 2 : avant l'appariement ────────────────────────────────────────────

describe('AC6, étape 2 : clés écartées et sections indisponibles, avant ordonnerPourAffichage', () => {
  it('une clé écartée faute de données ne compte pas dans l’appariement', () => {
    // Sans l'étape 2, H2 apparierait H1 ; écartée, c'est H3 qui l'apparie.
    const { groupes } = composerAffichage({
      statsOrder: ['H1', 'F1', 'H2', 'H3'],
      blocs: [],
      mode: SOMMAIRE,
      getWidth: largeur,
      ecartees: new Set(['H2']),
    })
    expect(groupes[0].cles).toEqual(['H1', 'H3', 'F1'])
    expect(groupes[0].largeurs.get('H3')).toBe('half')
  })

  it('mode sommaire : une section indisponible n’a plus ses graphiques dans le groupe unique', () => {
    const blocs = [
      sectionEspece('sec-aaaaaa', ['H1']),
      sectionEspece('sec-bbbbbb', ['H2'], { disponibilite: 'taxon' }),
      sectionEspece('sec-cccccc', ['F1', 'H3']),
    ]
    const rendables = new Set(['H1', 'H2', 'H3', 'F1'])
    const { groupes } = composerAffichage({
      statsOrder: ['H1', 'H2', 'F1', 'H3'],
      blocs,
      mode: SOMMAIRE,
      getWidth: largeur,
      disponibilite: { ctx: { contexte: 'espece' }, rendables },
    })
    expect(groupes).toHaveLength(1)
    expect(groupes[0].cles).toEqual(['H1', 'H3', 'F1'])
    expect(Object.fromEntries(groupes[0].largeurs)).toEqual({ H1: 'half', H3: 'half', F1: 'full' })
  })

  it('mode page : le groupe de la section indisponible disparaît (étape 4), les autres restent', () => {
    const blocs = [sectionEspece('sec-aaaaaa', ['H1']), sectionEspece('sec-bbbbbb', ['H2'], { disponibilite: 'taxon' })]
    const { groupes } = composerAffichage({
      statsOrder: ['H1', 'H2'],
      blocs,
      mode: PAGE_ADMIN,
      getWidth: largeur,
      disponibilite: { ctx: { contexte: 'espece' }, rendables: new Set(['H1', 'H2']) },
    })
    expect(resume(groupes)).toEqual([['sec-aaaaaa', ['H1']]])
  })

  it('territoire (sans disponibilité) : aucune section n’est retirée', () => {
    const blocs = [sectionEspece('sec-bbbbbb', ['H2'], { disponibilite: 'taxon' })]
    const { groupes } = composerAffichage({ statsOrder: ['H2'], blocs, mode: PAGE_ADMIN, getWidth: largeur })
    expect(resume(groupes)).toEqual([['sec-bbbbbb', ['H2']]])
  })
})

// ─── Éditoriaux et blocs hors grille (R11-15) ─────────────────────────────────

describe('AC6, R11-15 : éditoriaux, membres rendables toujours visibles, en pleine largeur', () => {
  // `E…` : un éditorial. Sa largeur de registre (ici `half`) est ignorée : il passe `full`.
  const avecEditoriaux = (k: string) => (k.startsWith('E') ? 'half' : largeur(k))

  it('une section faite d’éditoriaux seuls ne passe pas pour vide', () => {
    const blocs = [section('sec-aaaaaa', ['H1']), section('sec-bbbbbb', ['E1', 'E2'])]
    const { groupes } = composerAffichage({
      statsOrder: ['H1'],
      blocs,
      mode: PAGE_ADMIN,
      getWidth: avecEditoriaux,
      editoriaux: ['E1', 'E2'],
    })
    expect(resume(groupes)).toEqual([
      ['sec-aaaaaa', ['H1']],
      ['sec-bbbbbb', ['E1', 'E2']],
    ])
    expect(Object.fromEntries(groupes[1].largeurs)).toEqual({ E1: 'full', E2: 'full' })
  })

  it('un layout H1, ED, H2 garde l’appariement de H1 et H2 dans sa section', () => {
    const blocs = [section('sec-aaaaaa', ['H1', 'E1', 'H2'])]
    for (const mode of [PAGE_ADMIN, SOMMAIRE] as const) {
      const { groupes } = composerAffichage({ statsOrder: ['H1', 'H2'], blocs, mode, getWidth: avecEditoriaux, editoriaux: ['E1'] })
      expect(groupes).toHaveLength(1)
      expect(groupes[0].cles).toEqual(['H1', 'H2', 'E1'])
      expect(Object.fromEntries(groupes[0].largeurs)).toEqual({ H1: 'half', H2: 'half', E1: 'full' })
    }
  })

  it('une suite par groupe : les id ne bougent pas quand on allume ou éteint autour d’un éditorial', () => {
    const blocs: Bloc[] = [stat('E1'), stat('H1'), section('sec-aaaaaa', ['E2', 'H2', 'F1'])]
    const ids = (statsOrder: string[], mode: ModeAffichage) =>
      composerAffichage({ statsOrder, blocs, mode, getWidth: avecEditoriaux, editoriaux: ['E1', 'E2'] }).groupes.map((g) => g.id)
    for (const mode of [PAGE_ADMIN, SOMMAIRE]) {
      const reference = ids(['H1', 'H2', 'F1'], mode)
      expect(ids([], mode)).toEqual(reference)
      expect(ids(['F1'], mode)).toEqual(reference)
      expect(ids(['H2', 'H1'], mode)).toEqual(reference)
    }
    // Chaque groupe est une seule suite d'items, éditoriaux à leur place dans le layout.
    const { groupes } = composerAffichage({ statsOrder: ['F1'], blocs, mode: PAGE_ADMIN, getWidth: avecEditoriaux, editoriaux: ['E1', 'E2'] })
    expect(resume(groupes)).toEqual([
      ['racine:E1', ['E1']],
      ['sec-aaaaaa', ['E2', 'F1']],
    ])
  })

  it('les éditoriaux se placent selon le layout entre les clés pilotées', () => {
    const blocs = ['F1', 'E1', 'F2', 'E2', 'F3'].map(stat)
    const { groupes } = composerAffichage({
      statsOrder: ['F1', 'F2', 'F3'],
      blocs,
      mode: SOMMAIRE,
      getWidth: avecEditoriaux,
      editoriaux: ['E2', 'E1'],
    })
    expect(groupes[0].cles).toEqual(['F1', 'E1', 'F2', 'E2', 'F3'])
  })

  it('un éditorial d’une section indisponible est retiré avec elle', () => {
    const blocs = [sectionEspece('sec-aaaaaa', ['H1']), sectionEspece('sec-bbbbbb', ['E1'], { disponibilite: 'taxon' })]
    const { groupes } = composerAffichage({
      statsOrder: ['H1'],
      blocs,
      mode: SOMMAIRE,
      getWidth: avecEditoriaux,
      editoriaux: ['E1'],
      disponibilite: { ctx: { contexte: 'espece' }, rendables: new Set(['H1', 'E1']) },
    })
    expect(groupes[0].cles).toEqual(['H1'])
  })

  it('les blocs hors grille passent en pleine largeur, quelle que soit leur largeur injectée', () => {
    const toutDemi = () => 'half' as const
    const cles = [...CLES_HORS_GRILLE]
    const { groupes } = composerAffichage({ statsOrder: cles, blocs: [], mode: SOMMAIRE, getWidth: toutDemi })
    for (const k of cles) expect(groupes[0].largeurs.get(k), k).toBe('full')
  })
})

// ─── Segments du layout, pour le chipset groupé ──────────────────────────────

describe('AC6, segments du layout (chipset groupé)', () => {
  it('un segment par section et par suite de racine, dans l’ordre du layout, id stables', () => {
    const s1 = section('sec-aaaaaa', ['H1', 'F1'])
    const s2 = section('sec-bbbbbb', [])
    const blocs: Bloc[] = [stat('F2'), stat('H2'), s1, stat('F3'), s2]
    expect(segmenterLayout(blocs).map((s) => [s.id, s.section, [...s.membres]])).toEqual([
      ['racine:F2', null, ['F2', 'H2']],
      ['sec-aaaaaa', s1, ['H1', 'F1']],
      ['racine:F3', null, ['F3']],
      ['sec-bbbbbb', s2, []],
    ])
  })

  it('sans section, aucun segment de section ; sans bloc, aucun segment', () => {
    expect(segmenterLayout([]).length).toBe(0)
    expect(segmenterLayout([stat('F1')]).map((s) => s.id)).toEqual(['racine:F1'])
  })

  it('ne dépend pas de statsOrder : ce sont les mêmes segments que le flux en mode page', () => {
    for (const c of BATTERIE) {
      const flux = ordonnerPourAffichage(c.statsOrder, c.blocs, PAGE_ADMIN, largeur).filter((g) => g.id !== 'racine:fin')
      const aUneSection = c.blocs.some((b) => b.type === 'section')
      if (!aUneSection) continue
      expect(segmenterLayout(c.blocs).map((s) => [s.id, [...s.membres]])).toEqual(flux.map((g) => [g.id, [...g.membres]]))
    }
  })

  it('fiche : les sections indisponibles sont retirées des segments', () => {
    const blocs = [sectionEspece('sec-aaaaaa', ['H1']), sectionEspece('sec-bbbbbb', ['H2'], { disponibilite: 'taxon' })]
    const ids = segmenterLayout(blocs, { ctx: { contexte: 'espece' }, rendables: new Set(['H1', 'H2']) }).map((s) => s.id)
    expect(ids).toEqual(['sec-aaaaaa'])
  })
})
