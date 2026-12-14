// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-9 — rendu SVG de la **Mosaïque** (`TreemapChart`), couche présentationnelle privée.
 * Jumeau de `PartitionChart.test.tsx` / `SunburstChart.test.tsx`, testé avec des `TreemapRect`
 * EXPLICITES (aucune mesure de container, aucun `buildTreemap`) : la géométrie pure est prouvée à
 * part, dans `treemapLayout.test.ts`.
 *
 * ⭐ **Fichier ajouté en revue de code.** La première livraison du portage n'avait AUCUNE garde de
 * niveau chart : les trois autres reprs SVG en ont (contour dérivé, fondu, `non-scaling-stroke`,
 * police bornée en espace écran), la Mosaïque n'en avait pas. Mutations exécutées à la revue sur le
 * code livré, **sur les trois fichiers de test de la Mosaïque** :
 *
 *   supprimer `vectorEffect="non-scaling-stroke"`  → 47 tests VERTS
 *   (le mécanisme a depuis changé : largeur en unités utilisateur, `largeurTraitEcran`, story
 *   `backlog-halo-labels-zoom-trois-moteurs` ; la garde ci-dessous mord sur la largeur rendue)
 *   `fontSize={fit.fontScreen / scale}` → `{fit.fontScreen}` → 47 tests VERTS
 *
 * Autrement dit : deux faits que l'AC-9f EXIGE tenaient sur la lecture du diff, pas sur un test.
 * Ce fichier les rend mordants — et rien d'autre : il ne re-teste ni le clic, ni le toggle, ni le
 * hover, ni `onNavigateSpecies`, tous couverts par la liste paramétrique de
 * `representationContract.test.tsx` (D9).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import TreemapChart from '../TreemapChart'
import { PanZoomScaleContext, PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'
import { darkenHex } from '@/utils/colors'
import { SEGMENT_STROKE_WIDTH, SEGMENT_STROKE_DARKEN } from '@/lib/especes/segmentStroke'
import { MIN_FONT_SCREEN, MAX_FONT_SCREEN } from '@/lib/especes/labelFit'
import type { TreemapRect } from '@/lib/especes/treemapLayout'

const RAMP = ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513']

function rect(o: Partial<TreemapRect> & { name: string; level: number; x: number; y: number; w: number; h: number }): TreemapRect {
  return {
    coord: { kind: 'supra', rang: 'famille', lbNom: o.name },
    depth: o.level,
    value: 10,
    isLeaf: true,
    isUnknown: false,
    classeIndex: 0,
    siblingIndex: 0,
    headerH: 0,
    ...o,
  } as TreemapRect
}

/** Un parent (avec bandeau) et deux feuilles — dont une minuscule, pour le fondu de contour. */
const PARENT = rect({
  name: 'Animalia',
  level: 1,
  x: 0,
  y: 0,
  w: 400,
  h: 300,
  isLeaf: false,
  headerH: 18,
  classeIndex: -1,
  coord: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' },
})
const LARGE = rect({ name: 'Turdidae', level: 5, x: 0, y: 18, w: 300, h: 200 })
/** `min(w,h) = 2` : sous `FADE_ZERO` à scale 1 ⇒ aucun trait ; au zoom, il revient. */
const INFIME = rect({ name: 'Infime', level: 5, x: 320, y: 18, w: 60, h: 2 })

function renderAt(scale: number, overrides: Partial<React.ComponentProps<typeof TreemapChart>> = {}) {
  return render(
    <PanZoomScaleContext.Provider value={scale}>
      <PanZoomZoomContext.Provider value={null}>
        <TreemapChart
          nodes={[PARENT, LARGE, INFIME]}
          width={400}
          height={300}
          activeSelection={null}
          onFilterNode={vi.fn()}
          reducedMotion={false}
          ramp={RAMP}
          {...overrides}
        />
      </PanZoomZoomContext.Provider>
    </PanZoomScaleContext.Provider>,
  )
}

const rectDe = (c: HTMLElement, nom: string) => c.querySelector(`[data-node-key$=":${nom}"] rect`)!
const textDe = (c: HTMLElement, nom: string) => c.querySelector(`[data-node-key$=":${nom}"] text`)

describe('TreemapChart — contour (26-2, consommé tel quel par le portage)', () => {
  it('le contour de repos est DÉRIVÉ du remplissage peint, jamais une couleur fixe', () => {
    // La relation est lue sur le DOM des DEUX côtés : le test ne réimplémente pas la palette (ce
    // serait tautologique), il asserte que le trait est bien le ton foncé du `fill` RENDU. Un
    // contour blanc ou noir « propre » ferait rougir ici.
    const { container } = renderAt(1)
    const r = rectDe(container, 'Turdidae')
    expect(r.getAttribute('stroke')).toBe(darkenHex(r.getAttribute('fill')!, SEGMENT_STROKE_DARKEN))
    expect(r.getAttribute('stroke-width')).toBe(String(SEGMENT_STROKE_WIDTH))
  })

  it('le contour de repos ne se scale PAS avec le zoom (poids en espace écran, comme son fondu)', () => {
    // Story `backlog-halo-labels-zoom-trois-moteurs` (D2) : la largeur est posée en UNITÉS
    // UTILISATEUR (`SEGMENT_STROKE_WIDTH / scale`) : le `scale()` CSS du viewport la ramène à
    // `SEGMENT_STROKE_WIDTH` px d'écran. Sans cela, le trait grossirait sous le zoom pendant que le
    // fondu, voyant un segment « large à l'écran », remonterait à 1 : le code-barres reviendrait.
    // ⛔ Plus de `vector-effect: non-scaling-stroke`, faux dans les trois moteurs sous ce transform
    // (spike P1). jsdom ne peint pas : la preuve à l'écran est le harnais `e2e/halo/` (AC4).
    for (const scale of [0.5, 1, 4]) {
      const r = rectDe(renderAt(scale).container, 'Turdidae')
      expect(Number(r.getAttribute('stroke-width')) * scale).toBeCloseTo(SEGMENT_STROKE_WIDTH, 10)
      expect(r.getAttribute('vector-effect')).toBeNull()
    }
    // L'actif (2,5 px) est hors périmètre — parité stricte avec `PartitionChart` (D6).
    const actif = renderAt(4, {
      activeSelection: { kind: 'supra', rang: 'famille', lbNom: 'Turdidae' },
    }).container.querySelector('[data-active="true"] rect')!
    expect(actif.getAttribute('stroke-width')).toBe('2.5')
  })

  it('un carreau sous le plancher ne rend AUCUN trait — et le ZOOM le lui rend', () => {
    // Le fondu se mesure en espace ÉCRAN (`min(w,h) × scale`) : c'est ce qui fait qu'un carreau
    // muet au fit retrouve son contour quand le zoom l'élargit (promesse d'ADR-26-10).
    const repos = renderAt(1).container
    expect(rectDe(repos, 'Infime').getAttribute('stroke')).toBe('none')
    expect(Number(rectDe(repos, 'Infime').getAttribute('stroke-opacity'))).toBe(0)

    const zoome = renderAt(8).container
    expect(rectDe(zoome, 'Infime').getAttribute('stroke')).not.toBe('none')
    expect(Number(rectDe(zoome, 'Infime').getAttribute('stroke-opacity'))).toBeGreaterThan(0)
  })
})

describe('TreemapChart — labels sous la règle commune (AC-9e / AC-9f)', () => {
  it('la police est bornée en taille ÉCRAN à tout zoom (contre-scale `fontScreen / scale`)', () => {
    // ⭐ Mutation prouvée : remplacer `fit.fontScreen / scale` par `fit.fontScreen` laissait les
    // 47 tests de la Mosaïque verts. Sans le contre-scale, la police grossirait AVEC le dessin et
    // le nombre de caractères tenant dans un carreau serait invariant au zoom — le zoom cesserait
    // de révéler quoi que ce soit.
    for (const scale of [1, 4]) {
      const t = textDe(renderAt(scale).container, 'Turdidae')!
      const ecran = parseFloat(t.getAttribute('font-size')!) * scale // svg × scale = écran
      expect(ecran, `scale ${scale}`).toBeGreaterThanOrEqual(MIN_FONT_SCREEN)
      expect(ecran, `scale ${scale}`).toBeLessThanOrEqual(MAX_FONT_SCREEN)
    }
  })

  it('le label d’un PARENT est écrit dans son bandeau, jamais au centre du carreau (D3)', () => {
    // Le fait structurel du treemap : les enfants recouvrent leur parent, seul le bandeau de tête
    // leur échappe. Un label centré dans le rectangle serait peint SOUS ses enfants — invisible,
    // sans que rien ne casse. La borne lue est `headerH`, la bande que le LAYOUT a réservée.
    const { container } = renderAt(1)
    const t = textDe(container, 'Animalia')!
    expect(Number(t.getAttribute('y'))).toBeLessThanOrEqual(PARENT.y + PARENT.headerH)
    // …alors qu'une FEUILLE, elle, est centrée dans son carreau entier.
    const f = textDe(container, 'Turdidae')!
    expect(Number(f.getAttribute('y'))).toBeCloseTo(LARGE.y + LARGE.h / 2, 3)
  })

  it('un label de bandeau n’est JAMAIS couché (une bande est plus large que haute)', () => {
    const t = textDe(renderAt(1).container, 'Animalia')!
    expect(t.getAttribute('transform')).toBeNull()
  })
})
