// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-couronne-labels-4` (AC3, AC7, AC8) : **à la position de base, aucun nom n'est coupé
 * par le cadre, et la Couronne est aussi grande que le cadre le permet.**
 *
 * La Couronne est montée ENTIÈRE (`RadialTreeRepresentation`, viewport réel), comme en production :
 * jsdom ne mesure rien, la taille du conteneur est donc stubbée sur `clientWidth/clientHeight`. Le
 * viewport a la même taille que le contenu, le fit vaut 1 (D4-3) : le repère du `<svg>` EST celui du
 * cadre. Chaque boîte de libellé (`boitesTexteCouronne`, relue sur le DOM, halo compris), le titre
 * central et chaque nœud doivent être inclus dans le rectangle `width × height`.
 *
 * ⚠️ jsdom n'a pas de glyphes : la largeur est l'estimation `CHAR_RATIO`. Le juge des glyphes réels
 * est la spec E2E `e2e/especes/couronne-cadrage-sans-coupure.spec.ts` (AC6).
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import { TreeViewSignalsProvider, AUCUN_SIGNAL_VUE } from '../TreeViewSignalsContext'
import type { HierarchySource, SupraCoord } from '../types'
import { SOURCE_GRAND_ARBRE, SOURCE_HERPETO } from './fixtures/couronneHerpeto'
import { boitesTexteCouronne, textesLibelles } from './fixtures/mesureLabels'
import { haloEcranPx } from '@/lib/especes/segmentPaint'
import { COURONNE_POLICE_ECRAN } from '../RadialTreeChart'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }))

/** Taille stubbée de TOUS les éléments : le conteneur de la Couronne et le viewport ont la même. */
const taille = vi.hoisted(() => ({ w: 0, h: 0 }))
let descW: PropertyDescriptor | undefined
let descH: PropertyDescriptor | undefined

beforeAll(() => {
  descW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  descH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => taille.w })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => taille.h })
})
afterAll(() => {
  if (descW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', descW)
  if (descH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', descH)
})
afterEach(cleanup)

/** Tolérance d'arrondi (px) : les attributs SVG sont formatés, la borne est calculée en flottants. */
const EPS = 1e-6

interface Mesure {
  /** Rayon du layout (px), lu sur le DOM : la distance au centre du nœud le plus éloigné. */
  rayon: number
  /** Libellés radiaux écrits. */
  ecrits: number
  /** Libellés écrits en entier (sans « … ») ET dont la boîte, halo compris, tient dans le cadre. */
  entiers: number
  /** Libellés dont la boîte, halo compris, sort du cadre. */
  coupes: string[]
  /** Nœuds dont le point sort du cadre. */
  noeudsDehors: number
  /** Lignes du titre central qui sortent du cadre. */
  titreDehors: number
}

function mesurer(source: HierarchySource, w: number, h: number, racineVue: SupraCoord | null = null): Mesure {
  taille.w = w
  taille.h = h
  const { container } = render(
    <TreeViewSignalsProvider signals={{ ...AUCUN_SIGNAL_VUE, racineVue }}>
      <RadialTreeRepresentation source={source} activeSelection={null} onFilterNode={() => {}} onNavigateSpecies={() => {}} />
    </TreeViewSignalsProvider>
  )
  const svg = container.querySelector('svg[viewBox]') as SVGSVGElement
  expect(svg, 'la Couronne est montée').not.toBeNull()
  const g = svg.querySelector(':scope > g') as SVGGElement
  const m = /translate\(([-\d.e]+),([-\d.e]+)\)/.exec(g.getAttribute('transform') ?? '')!
  const [cx, cy] = [Number(m[1]), Number(m[2])]
  const dedans = (x: number, y: number, marge = 0) =>
    x - marge >= -cx - EPS && x + marge <= w - cx + EPS && y - marge >= -cy - EPS && y + marge <= h - cy + EPS

  const cercles = Array.from(svg.querySelectorAll('circle'))
  const rayon = Math.max(...cercles.map((c) => Math.hypot(Number(c.getAttribute('cx')), Number(c.getAttribute('cy')))))
  const noeudsDehors = cercles.filter((c) => {
    const r = Number(c.getAttribute('r'))
    return !dedans(Number(c.getAttribute('cx')), Number(c.getAttribute('cy')), r)
  }).length

  const radiaux = textesLibelles(svg).filter((t) => t.hasAttribute('transform'))
  const boites = boitesTexteCouronne(svg as unknown as HTMLElement).filter((_, i) =>
    textesLibelles(svg)[i].hasAttribute('transform')
  )
  let entiers = 0
  const coupes: string[] = []
  radiaux.forEach((t, i) => {
    // Halo : demi-trait autour du glyphe, à la police écran du libellé (scale 1 au repos).
    const demiHalo = haloEcranPx(Number(t.getAttribute('font-size'))) / 2
    const tient = boites[i].every(([x, y]) => dedans(x, y, demiHalo))
    if (!tient) coupes.push(t.textContent ?? '')
    else if (!(t.textContent ?? '').includes('…')) entiers += 1
  })

  const titre = Array.from(svg.querySelectorAll('[data-passe="texte"] [data-titre-centre] text'))
  const titreDehors = titre.filter((t) => {
    const font = Number(t.getAttribute('font-size'))
    const demiLargeur = ((t.textContent ?? '').length * font * 0.58) / 2 + haloEcranPx(COURONNE_POLICE_ECRAN.titre) / 2
    const x = Number(t.getAttribute('x'))
    const y = Number(t.getAttribute('y'))
    return !dedans(x - demiLargeur, y - font / 2) || !dedans(x + demiLargeur, y + font / 2)
  }).length

  return { rayon, ecrits: radiaux.length, entiers, coupes, noeudsDehors, titreDehors }
}

const CADRES: ReadonlyArray<[string, number, number]> = [
  ['1280 × 800', 1280, 800],
  ['1920 × 1080', 1920, 1080],
  ['390 × 844', 390, 844],
]
const FIXTURES: ReadonlyArray<[string, HierarchySource, SupraCoord]> = [
  ['herpéto', SOURCE_HERPETO, { kind: 'supra', rang: 'classe', lbNom: 'Amphibia' }],
  ['grande', SOURCE_GRAND_ARBRE, { kind: 'supra', rang: 'classe', lbNom: 'Insecta' }],
]

/**
 * La seule vue où aucun nom n'est écrit, avant comme après la story : ~750 familles sur un disque de
 * 185 px, chaque arc est trop mince pour la police de frange. Le test y garde les nœuds et le titre.
 */
const VUES_SANS_NOM = new Set(['grande, 390 × 844, vue globale'])

describe('AC3 : aucune coupure à la position de base', () => {
  for (const [nomFixture, source, classe] of FIXTURES) {
    for (const [nomCadre, w, h] of CADRES) {
      for (const [nomVue, racine] of [['globale', null], ['zoomée', classe]] as const) {
        const cas = `${nomFixture}, ${nomCadre}, vue ${nomVue}`
        it(cas, () => {
          const r = mesurer(source, w, h, racine)
          if (VUES_SANS_NOM.has(cas)) expect(r.ecrits).toBe(0)
          else expect(r.ecrits, 'non-vacuité : des libellés sont écrits').toBeGreaterThan(0)
          expect(r.coupes).toEqual([])
          expect(r.noeudsDehors).toBe(0)
          expect(r.titreDehors).toBe(0)
        })
      }
    }
  }
})

/**
 * AC8 (D4-6) : **cliquet du compte.** Le nombre de libellés entièrement visibles à leur taille de
 * rôle, à la position de base de la vue globale, figé à la livraison (chiffres d'AC7, journal de
 * la story). Une baisse fait rougir ; une hausse aussi, pour que le chiffre se relève à
 * la main et qu'on sache pourquoi il a bougé.
 */
const CLIQUET: Record<string, Record<string, { entiers: number; rayon: number }>> = {
  // Avant la story (rayon, entiers, coupés) : 390 px, 22, 6 ; 530 px, 23, 4 ; 185 px, 18, 5.
  herpéto: {
    '1280 × 800': { entiers: 26, rayon: 313 },
    '1920 × 1080': { entiers: 26, rayon: 458 },
    '390 × 844': { entiers: 18, rayon: 148 },
  },
  // Avant la story : identique (aucun nom de frange peint ne touchait le cadre).
  grande: {
    '1280 × 800': { entiers: 15, rayon: 390 },
    '1920 × 1080': { entiers: 52, rayon: 530 },
    '390 × 844': { entiers: 0, rayon: 185 },
  },
}

describe('AC7, AC8 : mesure et cliquet du compte', () => {
  for (const [nomFixture, source] of FIXTURES) {
    for (const [nomCadre, w, h] of CADRES) {
      it(`${nomFixture}, ${nomCadre}`, () => {
        const r = mesurer(source, w, h)
        expect({ entiers: r.entiers, rayon: Math.round(r.rayon) }).toEqual(CLIQUET[nomFixture][nomCadre])
      })
    }
  }
})
