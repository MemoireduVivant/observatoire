// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-6 — rendu SVG sunburst (`SunburstChart`), couche présentationnelle privée. Testée avec
 * des tailles EXPLICITES (pas de mesure container) : secteurs `<path>`, labels seuillés
 * (`MIN_LABEL_ANGLE` — assertion clé de lisibilité), clic TOGGLE, highlight actif, bucket Inconnu
 * non cliquable, `aria-hidden`, reduced-motion. La géométrie d'arc pure est prouvée à part
 * (`arcPath.test.ts`) ; le layout `[0,1]²` à part (`partitionLayout.test.ts`).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import SunburstChart from '../SunburstChart'
import { PanZoomScaleContext, PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'
import { darkenHex } from '@/utils/colors'
import { SEGMENT_STROKE_WIDTH, SEGMENT_STROKE_DARKEN } from '@/lib/especes/segmentStroke'
import { DIMMED_OPACITY, PAGE_BACKGROUND, couleurPeinte } from '@/lib/especes/segmentPaint'
import type { PartitionNode } from '@/lib/especes/partitionLayout'
import type { SupraCoord } from '../types'

const RAMP = ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513']

function node(
  o: Partial<PartitionNode> & { name: string; level: number; x0: number; x1: number; y0: number; y1: number }
): PartitionNode {
  return {
    coord: { kind: 'supra', rang: 'famille', lbNom: o.name },
    value: 1,
    depth: o.level,
    isUnknown: false,
    classeIndex: 0,
    siblingIndex: 0,
    ...o,
  } as PartitionNode
}

const NODES: PartitionNode[] = [
  // Règne : anneau interne, balayage plein → label affiché (« Animaux »).
  node({ name: 'Animalia', level: 1, x0: 0, x1: 1, y0: 0.1667, y1: 0.3333, coord: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' }, classeIndex: -1 }),
  // Phylum : gros balayage → label potentiellement affiché.
  node({ name: 'Chordata', level: 2, x0: 0, x1: 0.8, y0: 0.3333, y1: 0.5, coord: { kind: 'supra', rang: 'phylum', lbNom: 'Chordata' } }),
  // Famille au balayage MINUSCULE (0.004·2π ≈ 0.025 rad < MIN_LABEL_ANGLE) → label MASQUÉ.
  node({ name: 'Turdidae', level: 5, x0: 0, x1: 0.004, y0: 0.8333, y1: 1, coord: { kind: 'supra', rang: 'famille', lbNom: 'Turdidae' } }),
  // Bucket Inconnu → non cliquable.
  node({ name: 'Inconnu', level: 2, x0: 0.8, x1: 1, y0: 0.3333, y1: 0.5, isUnknown: true, coord: { kind: 'supra', rang: 'phylum', lbNom: 'Inconnu' } }),
]

function setup(overrides: Partial<React.ComponentProps<typeof SunburstChart>> = {}, scale = 1) {
  const onFilterNode = vi.fn()
  const onHoverNode = vi.fn()
  const { container } = render(
    <PanZoomScaleContext.Provider value={scale}>
    <SunburstChart
      nodes={NODES}
      width={600}
      height={400}
      activeSelection={null}
      onFilterNode={onFilterNode}
      onHoverNode={onHoverNode}
      reducedMotion={false}
      ramp={RAMP}
      {...overrides}
    />
    </PanZoomScaleContext.Provider>
  )
  return { container, onFilterNode, onHoverNode }
}

describe('SunburstChart — rendu', () => {
  it('le SVG est aria-hidden (a11y déléguée au backbone table)', () => {
    const { container } = setup()
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.getAttribute('focusable')).toBe('false')
  })

  it('aucun focusable (aucun tabindex ≥ 0)', () => {
    const { container } = setup()
    container.querySelectorAll('[tabindex]').forEach((el) => expect(Number(el.getAttribute('tabindex'))).toBeLessThan(0))
  })

  it('rend un <path> par nœud (secteurs annulaires)', () => {
    const { container } = setup()
    expect(container.querySelectorAll('path')).toHaveLength(NODES.length)
  })

  it('width/height nuls → svg vide (guard)', () => {
    const { container } = setup({ width: 0, height: 0 })
    expect(container.querySelectorAll('path')).toHaveLength(0)
  })
})

describe('SunburstChart — cross-filter (toggle, miroir strict table/icicle)', () => {
  it('clic sur un secteur non actif → onFilterNode(SupraCoord)', () => {
    const { container, onFilterNode } = setup()
    fireEvent.click(container.querySelector('[data-node-key="phylum:Chordata"]')!)
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'phylum', lbNom: 'Chordata' })
  })

  it('clic sur le secteur ACTIF → onFilterNode(null) (toggle clear)', () => {
    const active: SupraCoord = { kind: 'supra', rang: 'phylum', lbNom: 'Chordata' }
    const { container, onFilterNode } = setup({ activeSelection: active })
    fireEvent.click(container.querySelector('[data-node-key="phylum:Chordata"]')!)
    expect(onFilterNode).toHaveBeenCalledWith(null)
  })

  it('bucket « Inconnu » NON cliquable (miroir table)', () => {
    const { container, onFilterNode } = setup()
    fireEvent.click(container.querySelector('[data-node-key="phylum:Inconnu"]')!)
    expect(onFilterNode).not.toHaveBeenCalled()
  })

  it('highlight actif : data-active="true" sur le seul nœud sélectionné', () => {
    const active: SupraCoord = { kind: 'supra', rang: 'phylum', lbNom: 'Chordata' }
    const { container } = setup({ activeSelection: active })
    const actives = container.querySelectorAll('[data-active="true"]')
    expect(actives).toHaveLength(1)
    expect(actives[0].getAttribute('data-node-key')).toBe('phylum:Chordata')
  })
})

/**
 * Story 26-7 (AC-7a) — miroir strict de `PartitionChart.test.tsx` : le curseur distingue le
 * forable du non-forable. Assertion sur la DIFFÉRENCE, jamais sur le mot-clé CSS (D4).
 */
describe('SunburstChart — curseur d’affordance du drill (AC-7a)', () => {
  const cursorOf = (container: HTMLElement, key: string) =>
    (container.querySelector(`[data-node-key="${key}"]`) as SVGGElement).style.cursor

  it('forable (règne) ≠ cliquable non forable (famille, level 5)', () => {
    const { container } = setup({ onDrillNode: vi.fn() })
    expect(cursorOf(container, 'regne:Animalia')).not.toBe(cursorOf(container, 'famille:Turdidae'))
  })

  it('bucket « Inconnu » (non cliquable) reste `default`, distinct des deux autres', () => {
    const { container } = setup({ onDrillNode: vi.fn() })
    expect(cursorOf(container, 'phylum:Inconnu')).toBe('default')
    expect(cursorOf(container, 'phylum:Inconnu')).not.toBe(cursorOf(container, 'regne:Animalia'))
  })

  it('sans `onDrillNode` (drill NON câblé) le curseur ne promet RIEN : forable ≡ non forable', () => {
    const { container } = setup()
    expect(cursorOf(container, 'regne:Animalia')).toBe(cursorOf(container, 'famille:Turdidae'))
  })
})

describe('SunburstChart — hover', () => {
  it('mouseEnter émet onHoverNode(node), mouseLeave émet null', () => {
    const { container, onHoverNode } = setup()
    const g = container.querySelector('[data-node-key="phylum:Chordata"]')!
    fireEvent.mouseEnter(g, { clientX: 10, clientY: 20 })
    expect(onHoverNode).toHaveBeenCalledWith(expect.objectContaining({ name: 'Chordata' }), 10, 20)
    fireEvent.mouseLeave(g, { clientX: 10, clientY: 20 })
    expect(onHoverNode).toHaveBeenLastCalledWith(null, 10, 20)
  })
})

describe('SunburstChart — labels seuillés (MIN_LABEL_ANGLE)', () => {
  it('un secteur au large balayage affiche son label ; un balayage minuscule le masque', () => {
    const { container } = setup()
    const texts = Array.from(container.querySelectorAll('text')).map((t) => t.textContent)
    // Animalia (balayage plein) → label FR « Animaux ».
    expect(texts).toContain('Animaux')
    // Turdidae (balayage ≈ 0.025 rad < 0.04) → pas de label.
    expect(texts).not.toContain('Turdidae')
  })
})

// ─── Contour de repos dérivé (story 26-2, ADR-26-02) ──────────────────────────
//
// Miroir strict des assertions de `PartitionChart.test.tsx` : les deux reprs SVG maison peignent
// désormais le MÊME contour que le modifier `['darker', 0.6]` de Nivo sur la Mosaïque/Galaxie.

describe('SunburstChart — contour de repos dérivé du fill', () => {
  it('le contour d’un secteur NON actif est le `darker(0.6)` de SON PROPRE fill — jamais du blanc', () => {
    const { container } = setup()
    // Scopé aux `<path>` de SEGMENT et débarrassé des secteurs sous le plancher du fondu, qui
    // rendent `stroke="none"` par conception (cf. `PartitionChart.test.tsx` pour le raisonnement).
    // Sans ce filtre, le prochain réglage d'écran de `FADE_ZERO` ferait rougir ce test à côté de
    // sa cause : le fixture `Turdidae` n'est qu'à ~1,9 px du plancher.
    const paths = Array.from(container.querySelectorAll('[data-node-key] > path')).filter(
      (p) => p.getAttribute('stroke') !== 'none'
    )
    expect(paths.length).toBeGreaterThan(0)
    for (const p of paths) {
      const fill = p.getAttribute('fill')!
      expect(p.getAttribute('stroke')).toBe(darkenHex(fill, SEGMENT_STROKE_DARKEN))
    }
  })

  it('AC4b — au moins un contour vaut une valeur LITTÉRALE connue (anti-tautologie)', () => {
    // Miroir de l'assertion de `PartitionChart.test.tsx` : comparer le rendu à `darkenHex(fill lu
    // dans le DOM)` prouve la liaison, pas la valeur — un `darkenHex` rendant `#000000` pour toute
    // la rampe passerait. `Animalia` (`classeIndex: -1`, `siblingIndex: 0`) ⇒ **bande de TRONC**
    // (26-1 / ADR-26-20 R2, qui abroge le `ramp[0]` d'origine) ⇒ `#0a1e00` ⇒ `#081800`.
    const { container } = setup()
    const p = container.querySelector('[data-node-key="regne:Animalia"] path')!
    expect(p.getAttribute('fill')).toBe('#0a1e00')
    expect(p.getAttribute('stroke')).toBe('#081800')
  })

  it('le contour de repos ne se scale PAS avec le zoom (poids en espace écran, comme son fondu)', () => {
    // Story `backlog-halo-labels-zoom-trois-moteurs` (D2) : la largeur est posée en UNITÉS
    // UTILISATEUR (`SEGMENT_STROKE_WIDTH / scale`) : le `scale()` CSS du viewport la ramène à
    // `SEGMENT_STROKE_WIDTH` px d'écran. Sans cela, le trait grossirait sous le zoom pendant que le
    // fondu, voyant un segment « large à l'écran », remonterait à 1 : le code-barres reviendrait.
    // ⛔ Plus de `vector-effect: non-scaling-stroke`, faux dans les trois moteurs sous ce transform
    // (spike P1). jsdom ne peint pas : la preuve à l'écran est le harnais `e2e/halo/` (AC4).
    for (const scale of [0.5, 1, 4]) {
      const repos = setup({}, scale).container.querySelector('[data-node-key="regne:Animalia"] path')!
      expect(Number(repos.getAttribute('stroke-width')) * scale).toBeCloseTo(SEGMENT_STROKE_WIDTH, 10)
      expect(repos.getAttribute('vector-effect')).toBeNull()
    }
    // L'actif (2.5) est hors périmètre (D6 de 26-2) : il reste scalé comme avant.
    const actif = setup(
      { activeSelection: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' } },
      4
    ).container.querySelector('[data-active="true"] path')!
    expect(actif.getAttribute('stroke-width')).toBe('2.5')
  })

  it('largeur de repos = la constante partagée SEGMENT_STROKE_WIDTH', () => {
    const { container } = setup()
    const p = container.querySelector('[data-node-key="phylum:Chordata"] path')!
    expect(p.getAttribute('stroke-width')).toBe(String(SEGMENT_STROKE_WIDTH))
  })

  it('AC-2c — la sélection ACTIVE est intacte : accent thème + 2.5, opacité pleine', () => {
    const active: SupraCoord = { kind: 'supra', rang: 'phylum', lbNom: 'Chordata' }
    const { container } = setup({ activeSelection: active })
    const p = container.querySelector('[data-active="true"] path')!
    expect(p.getAttribute('stroke')).toBe('var(--color-primary, #2d5016)')
    expect(p.getAttribute('stroke-width')).toBe('2.5')
    expect(p.getAttribute('stroke-opacity')).toBe('1')
  })

  it('AC-2c, sous sélection, le contour de repos s’estompe AVEC son fill, par sa couleur (D1-4)', () => {
    // Story `backlog-arbre-couleurs-1` : miroir de `PartitionChart`, segment et trait pré-mélangés à
    // la même opacité, `stroke-opacity` réduit au fondu d'écran, aucune opacité de remplissage.
    const active: SupraCoord = { kind: 'supra', rang: 'phylum', lbNom: 'Chordata' }
    const base = setup().container.querySelector('[data-node-key="regne:Animalia"] path')!.getAttribute('fill')!
    const { container } = setup({ activeSelection: active })
    const inactifs = Array.from(container.querySelectorAll('g:not([data-active="true"]) > path'))
    expect(inactifs.length).toBeGreaterThan(0)
    for (const p of inactifs) {
      expect(p.getAttribute('fill-opacity')).toBeNull()
      expect(Number(p.getAttribute('stroke-opacity'))).toBeLessThanOrEqual(1)
    }
    // Anneau interne « Animalia » : balayage plein ⇒ aucun fondu ⇒ trait plein, estompé en couleur.
    const large = container.querySelector('[data-node-key="regne:Animalia"] path')!
    expect(large.getAttribute('stroke-opacity')).toBe('1')
    expect(large.getAttribute('fill')).toBe(couleurPeinte(base, DIMMED_OPACITY, PAGE_BACKGROUND))
    expect(large.getAttribute('stroke')).toBe(
      couleurPeinte(darkenHex(base, SEGMENT_STROKE_DARKEN), DIMMED_OPACITY, PAGE_BACKGROUND),
    )
  })
})

describe('SunburstChart — fondu du contour des secteurs fins (AC5b)', () => {
  const strokeOpacityOf = (c: HTMLElement, key: string) =>
    Number(c.querySelector(`[data-node-key="${key}"] path`)!.getAttribute('stroke-opacity'))

  it('un secteur au balayage minuscule a un contour PLUS FAIBLE qu’un anneau plein', () => {
    const { container } = setup()
    // « Turdidae » : balayage 0.004·2π sur le dernier anneau ⇒ arc écran de quelques pixels.
    expect(strokeOpacityOf(container, 'famille:Turdidae')).toBeLessThan(
      strokeOpacityOf(container, 'regne:Animalia')
    )
    expect(strokeOpacityOf(container, 'regne:Animalia')).toBe(1)
  })

  it('le ZOOM rend son contour au secteur fin (seuil en espace ÉCRAN)', () => {
    const { container: zoome } = render(
      <PanZoomScaleContext.Provider value={8}>
        <SunburstChart
          nodes={NODES}
          width={600}
          height={400}
          activeSelection={null}
          onFilterNode={vi.fn()}
          reducedMotion={false}
          ramp={RAMP}
        />
      </PanZoomScaleContext.Provider>
    )
    expect(strokeOpacityOf(zoome, 'famille:Turdidae')).toBe(1)
  })
})

describe('SunburstChart — reduced-motion', () => {
  it('reducedMotion → aucune transition CSS sur les secteurs', () => {
    const { container } = setup({ reducedMotion: true })
    const path = container.querySelector('path')!
    expect(path.style.transition).toBe('none')
  })
})

// ─── Révélation par niveau — SUPPRIMÉE en 26-13 ──────────────────────────────
//
// ⭐ Miroir du retrait opéré dans `PartitionChart.test.tsx`. Le `describe` qui vivait ici montait
// deux secteurs également confortables que seule la PROFONDEUR distinguait, et exigeait que le plus
// profond se taise.
//
// ⚠️ **Le Rayonnement est pourtant l'une des deux surfaces où le proxy de rang était SAIN** (son axe
// d'écriture est l'épaisseur d'anneau, uniforme par rang) : ce test-ci n'était donc pas faux, il
// était devenu SANS OBJET. Le porteur a tranché pour les 4 surfaces (D2) afin qu'une seule phrase
// gouverne l'ensemble — la place se mesure. ⛔ Ne pas le rétablir « puisqu'il était légitime ici » :
// ce serait rouvrir la distinction que la story a fermée, et la 8ᵉ repr n'aurait plus de règle
// unique à hériter.
