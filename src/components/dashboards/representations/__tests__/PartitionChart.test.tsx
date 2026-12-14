// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-5 — rendu SVG icicle (`PartitionChart`), couche présentationnelle privée. Testée avec
 * des tailles EXPLICITES (pas de mesure container) : rectangles, labels tronqués/masqués, clic
 * TOGGLE, highlight actif, bucket Inconnu non cliquable, `aria-hidden`. La géométrie pure est
 * prouvée à part (`partitionLayout.test.ts`).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import PartitionChart from '../PartitionChart'
import { PanZoomScaleContext, PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'
import { darkenHex } from '@/utils/colors'
import { SEGMENT_STROKE_WIDTH, SEGMENT_STROKE_DARKEN } from '@/lib/especes/segmentStroke'
import { DIMMED_OPACITY, PAGE_BACKGROUND, couleurPeinte } from '@/lib/especes/segmentPaint'
import type { PartitionNode } from '@/lib/especes/partitionLayout'
import type { SupraCoord } from '../types'

const RAMP = ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513']

function node(o: Partial<PartitionNode> & { name: string; level: number; x0: number; x1: number; y0: number; y1: number }): PartitionNode {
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
  node({ name: 'Animalia', level: 1, x0: 0, x1: 1, y0: 0.1667, y1: 0.3333, coord: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' }, classeIndex: -1 }),
  node({ name: 'Chordata', level: 2, x0: 0, x1: 0.8, y0: 0.3333, y1: 0.5, coord: { kind: 'supra', rang: 'phylum', lbNom: 'Chordata' } }),
  node({ name: 'Turdidae', level: 5, x0: 0, x1: 0.8, y0: 0.8333, y1: 1, coord: { kind: 'supra', rang: 'famille', lbNom: 'Turdidae' } }),
  node({ name: 'Inconnu', level: 2, x0: 0.8, x1: 1, y0: 0.3333, y1: 0.5, isUnknown: true, coord: { kind: 'supra', rang: 'phylum', lbNom: 'Inconnu' } }),
]

function setup(overrides: Partial<React.ComponentProps<typeof PartitionChart>> = {}, scale = 1) {
  const onFilterNode = vi.fn()
  const onHoverNode = vi.fn()
  const { container } = render(
    <PanZoomScaleContext.Provider value={scale}>
    <PartitionChart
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

describe('PartitionChart — rendu', () => {
  it('le SVG est aria-hidden (a11y déléguée au backbone table)', () => {
    const { container } = setup()
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.getAttribute('focusable')).toBe('false')
  })

  it('rend un rect par nœud', () => {
    const { container } = setup()
    expect(container.querySelectorAll('rect')).toHaveLength(NODES.length)
  })

  it('width/height nuls → svg vide (guard)', () => {
    const { container } = setup({ width: 0, height: 0 })
    expect(container.querySelectorAll('rect')).toHaveLength(0)
  })
})

describe('PartitionChart — cross-filter (toggle, miroir table)', () => {
  it('clic sur un rectangle non actif → onFilterNode(SupraCoord)', () => {
    const { container, onFilterNode } = setup()
    const g = container.querySelector('[data-node-key="phylum:Chordata"]')!
    fireEvent.click(g)
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'phylum', lbNom: 'Chordata' })
  })

  it('clic sur le rectangle ACTIF → onFilterNode(null) (toggle clear)', () => {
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
 * Story 26-7 (AC-7a) — **le curseur distingue le forable du non-forable.** Avant cette story, un
 * règne (forable) et une famille (feuille, non forable) portaient exactement `cursor: pointer` :
 * le double-clic re-root, livré depuis `backlog-especes-repr-polish`, n'avait AUCUN affordage.
 *
 * ⚠️ **L'assertion porte sur la DIFFÉRENCE, jamais sur le mot-clé CSS retenu** (D4) : la valeur se
 * tranche à la revue navigateur (`zoom-in` vs autre chose), et ce test ne doit pas la figer.
 */
describe('PartitionChart — curseur d’affordance du drill (AC-7a)', () => {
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

describe('PartitionChart — hover', () => {
  it('mouseEnter émet onHoverNode(node), mouseLeave émet null', () => {
    const { container, onHoverNode } = setup()
    const g = container.querySelector('[data-node-key="phylum:Chordata"]')!
    fireEvent.mouseEnter(g, { clientX: 10, clientY: 20 })
    expect(onHoverNode).toHaveBeenCalledWith(expect.objectContaining({ name: 'Chordata' }), 10, 20)
    fireEvent.mouseLeave(g, { clientX: 10, clientY: 20 })
    expect(onHoverNode).toHaveBeenLastCalledWith(null, 10, 20)
  })
})

// ─── Contour de repos dérivé (story 26-2, ADR-26-02) ──────────────────────────
//
// ⚠️ Avant cette story, AUCUN test de ce dossier n'assertait un attribut de contour — c'est
// précisément pourquoi le trait blanc (« on dirait qu'il y a des trous ») a survécu à sa livraison.
// Les assertions ci-dessous sont donc neuves, pas un durcissement d'existant.

describe('PartitionChart — contour de repos dérivé du fill', () => {
  it('le contour d’un rectangle NON actif est le `darker(0.6)` de SON PROPRE fill — jamais du blanc', () => {
    const { container } = setup()
    // Scopé aux rectangles de SEGMENT (`[data-node-key] > rect`) et non à tout `<rect>` du SVG :
    // un futur rect de fond ou de clip rendrait `getAttribute('fill')` nul et l'échec illisible.
    // Et on écarte les lamelles sous le plancher du fondu, qui rendent `stroke="none"` par
    // conception — sans ce filtre, le test rougirait au prochain réglage d'écran de `FADE_ZERO`
    // (que `segmentStroke.ts` annonce lui-même comme mouvant) avec un message pointant à côté.
    const rects = Array.from(container.querySelectorAll('[data-node-key] > rect')).filter(
      (r) => r.getAttribute('stroke') !== 'none'
    )
    expect(rects.length).toBeGreaterThan(0)
    for (const rect of rects) {
      const fill = rect.getAttribute('fill')!
      expect(rect.getAttribute('stroke')).toBe(darkenHex(fill, SEGMENT_STROKE_DARKEN))
    }
  })

  it('AC4b — au moins un contour vaut une valeur LITTÉRALE connue (et non `darkenHex` de lui-même)', () => {
    // ⚠️ **C'est l'assertion anti-tautologie du fichier.** Les autres comparent le `stroke` rendu à
    // `darkenHex(fill lu dans le DOM)` : elles prouvent la LIAISON contour↔remplissage, mais pas la
    // valeur. Si `darkenHex` se mettait à rendre `#000000` pour toute la rampe (entrée non reconnue
    // par `hexToRgb` — le cas d'un tenant à rampe seedée hors route admin), l'attendu deviendrait
    // noir lui aussi et l'arbre serait cerné de noir en prod avec une suite verte.
    // `Animalia` a `classeIndex: -1` et `siblingIndex: 0` ⇒ **bande de TRONC** (story 26-1 /
    // ADR-26-20 R2, qui abroge le `fallback ramp[0]` d'origine) : teinte de marque, chroma quasi
    // nulle, clarté `0,24 − 0,03` ⇒ `#0a1e00` ⇒ darker(0.6) = `#081800`.
    const { container } = setup()
    const rect = container.querySelector('[data-node-key="regne:Animalia"] rect')!
    expect(rect.getAttribute('fill')).toBe('#0a1e00')
    expect(rect.getAttribute('stroke')).toBe('#081800')
  })

  it('le contour de repos ne se scale PAS avec le zoom (poids en espace écran, comme son fondu)', () => {
    // Story `backlog-halo-labels-zoom-trois-moteurs` (D2) : la largeur est posée en UNITÉS
    // UTILISATEUR (`SEGMENT_STROKE_WIDTH / scale`) : le `scale()` CSS du viewport la ramène à
    // `SEGMENT_STROKE_WIDTH` px d'écran. Sans cela, le trait grossirait sous le zoom pendant que le
    // fondu, voyant un segment « large à l'écran », remonterait à 1 : le code-barres reviendrait.
    // ⛔ Plus de `vector-effect: non-scaling-stroke`, faux dans les trois moteurs sous ce transform
    // (spike P1). jsdom ne peint pas : la preuve à l'écran est le harnais `e2e/halo/` (AC4).
    for (const scale of [0.5, 1, 4]) {
      const repos = setup({}, scale).container.querySelector('[data-node-key="regne:Animalia"] rect')!
      expect(Number(repos.getAttribute('stroke-width')) * scale).toBeCloseTo(SEGMENT_STROKE_WIDTH, 10)
      expect(repos.getAttribute('vector-effect')).toBeNull()
    }
    // L'actif (2.5) est hors périmètre (D6 de 26-2) : il reste scalé comme avant.
    const actif = setup(
      { activeSelection: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' } },
      4
    ).container.querySelector('[data-active="true"] rect')!
    expect(actif.getAttribute('stroke-width')).toBe('2.5')
  })

  it('largeur de repos = la constante partagée SEGMENT_STROKE_WIDTH (source unique des 4 reprs)', () => {
    const { container } = setup()
    const rect = container.querySelector('[data-node-key="phylum:Chordata"] rect')!
    expect(rect.getAttribute('stroke-width')).toBe(String(SEGMENT_STROKE_WIDTH))
  })

  it('AC-2c — la sélection ACTIVE est intacte : accent thème + 2.5, opacité pleine', () => {
    const active: SupraCoord = { kind: 'supra', rang: 'phylum', lbNom: 'Chordata' }
    const { container } = setup({ activeSelection: active })
    const rect = container.querySelector('[data-active="true"] rect')!
    expect(rect.getAttribute('stroke')).toBe('var(--color-primary, #2d5016)')
    expect(rect.getAttribute('stroke-width')).toBe('2.5')
    expect(rect.getAttribute('stroke-opacity')).toBe('1')
  })

  it('AC-2c, sous sélection, le contour de repos s’estompe AVEC son fill, par sa couleur (D1-4)', () => {
    // Story `backlog-arbre-couleurs-1` : segment ET trait sont pré-mélangés à la même opacité sur le
    // fond de page ; `stroke-opacity` ne porte plus que le fondu d'écran, et aucune opacité de
    // remplissage ne subsiste. C'est toujours ce qui empêche la grille sombre de survivre à
    // l'estompage, mais par la couleur.
    const active: SupraCoord = { kind: 'supra', rang: 'phylum', lbNom: 'Chordata' }
    const base = setup().container.querySelector('[data-node-key="regne:Animalia"] rect')!.getAttribute('fill')!
    const { container } = setup({ activeSelection: active })
    const inactifs = Array.from(container.querySelectorAll('g:not([data-active="true"]) > rect'))
    expect(inactifs.length).toBeGreaterThan(0)
    for (const rect of inactifs) {
      expect(rect.getAttribute('fill-opacity')).toBeNull()
      expect(Number(rect.getAttribute('stroke-opacity'))).toBeLessThanOrEqual(1)
    }
    // Un cas NOMMÉ, assez large pour échapper au fondu : trait plein en opacité, estompé en couleur.
    const large = container.querySelector('[data-node-key="regne:Animalia"] rect')!
    expect(large.getAttribute('stroke-opacity')).toBe('1')
    expect(large.getAttribute('fill')).toBe(couleurPeinte(base, DIMMED_OPACITY, PAGE_BACKGROUND))
    expect(large.getAttribute('stroke')).toBe(
      couleurPeinte(darkenHex(base, SEGMENT_STROKE_DARKEN), DIMMED_OPACITY, PAGE_BACKGROUND),
    )
  })
})

describe('PartitionChart — fondu du contour des lamelles fines (AC5b)', () => {
  // Une bande LARGE et une lamelle FINE côte à côte, aux mêmes profondeurs : seule la largeur
  // change, donc seul le fondu peut expliquer une différence de contour.
  const LARGE = node({ name: 'Large', level: 5, x0: 0, x1: 0.96, y0: 0.8333, y1: 1, coord: { kind: 'supra', rang: 'famille', lbNom: 'Large' } })
  // ~5 px de large à l'échelle 1 (0.01 × 600 − PARTITION_PAD) : entre les deux seuils, donc dans le
  // régime interpolé — c'est elle qui doit RETROUVER son trait plein au zoom.
  const FINE = node({ name: 'Fine', level: 5, x0: 0.96, x1: 0.97, y0: 0.8333, y1: 1, coord: { kind: 'supra', rang: 'famille', lbNom: 'Fine' } })
  // ⚠️ Lamelle résiduelle : `(0.978 − 0.976) × 600 − PARTITION_PAD` = **0,2 px** de large. Elle sert
  // ici à prouver le plancher `stroke="none"` — et elle y tombe par le FONDU (0,2 ≤ `FADE_ZERO`),
  // pas parce que le padding l'aurait réduite à zéro. `w` est de toute façon clampé à 0 dans le
  // composant (`Math.max(…, 0)`), donc aucune largeur négative ne peut atteindre l'attribut.
  const INFIME = node({ name: 'Infime', level: 5, x0: 0.976, x1: 0.978, y0: 0.8333, y1: 1, coord: { kind: 'supra', rang: 'famille', lbNom: 'Infime' } })

  function renderAtScale(scale: number) {
    return render(
      <PanZoomScaleContext.Provider value={scale}>
        <PartitionChart
          nodes={[LARGE, FINE, INFIME]}
          width={600}
          height={400}
          activeSelection={null}
          onFilterNode={vi.fn()}
          reducedMotion={false}
          ramp={RAMP}
        />
      </PanZoomScaleContext.Provider>
    )
  }

  const strokeOpacityOf = (c: HTMLElement, key: string) =>
    Number(c.querySelector(`[data-node-key="famille:${key}"] rect`)!.getAttribute('stroke-opacity'))

  it('deux segments de largeurs écran très différentes ⇒ opacités de contour différentes', () => {
    const c = renderAtScale(1).container
    expect(strokeOpacityOf(c, 'Fine')).toBeLessThan(strokeOpacityOf(c, 'Large'))
    expect(strokeOpacityOf(c, 'Large')).toBe(1)
  })

  it('une lamelle sous le plancher ne rend AUCUN trait (stroke="none", pas un trait transparent)', () => {
    const c = renderAtScale(1).container
    expect(c.querySelector('[data-node-key="famille:Infime"] rect')!.getAttribute('stroke')).toBe('none')
    expect(strokeOpacityOf(c, 'Infime')).toBe(0)
  })

  it('le ZOOM REND son contour à la lamelle fine (seuil en espace ÉCRAN, promesse ADR-26-10)', () => {
    const zoome = renderAtScale(8).container
    expect(strokeOpacityOf(zoome, 'Fine')).toBeGreaterThan(0)
    expect(zoome.querySelector('[data-node-key="famille:Fine"] rect')!.getAttribute('stroke')).not.toBe('none')
  })

  it('le contour de la lamelle fine reste visible quand elle est ACTIVE (le fondu ne masque pas une sélection)', () => {
    const { container } = render(
      <PartitionChart
        nodes={[LARGE, FINE, INFIME]}
        width={600}
        height={400}
        activeSelection={{ kind: 'supra', rang: 'famille', lbNom: 'Infime' }}
        onFilterNode={vi.fn()}
        reducedMotion={false}
        ramp={RAMP}
      />
    )
    const rect = container.querySelector('[data-active="true"] rect')!
    expect(rect.getAttribute('stroke')).toBe('var(--color-primary, #2d5016)')
    expect(rect.getAttribute('stroke-opacity')).toBe('1')
  })
})

describe('PartitionChart — labels', () => {
  it('un rectangle large affiche un label, un rectangle plat (hauteur ~0) n’en affiche pas', () => {
    const flat: PartitionNode = node({ name: 'Ecrase', level: 5, x0: 0, x1: 1, y0: 0.5, y1: 0.5 })
    const { container } = render(
      <PartitionChart
        nodes={[NODES[0], flat]}
        width={600}
        height={400}
        activeSelection={null}
        onFilterNode={vi.fn()}
        reducedMotion={false}
        ramp={RAMP}
      />
    )
    const texts = Array.from(container.querySelectorAll('text')).map((t) => t.textContent)
    // Le label est le libellé FR (`translateTaxonLabel` : Animalia → Animaux).
    expect(texts).toContain('Animaux')
    expect(texts).not.toContain('Ecrase') // rectangle de hauteur nulle → pas de label
  })
})

describe('PartitionChart — labels SCALE-AWARE (fix zoom)', () => {
  /**
   * Rectangle étroit (60 px) portant un nom long : tronqué à scale 1, entier au zoom.
   *
   * ⚠️ **La case a été rendue CARRÉE en 26-13 (`y1` 0,6667 → 0,2917), et ce n'est pas cosmétique.**
   * Elle était haute de 240 px pour 54 de large : depuis que `verticalAllowed` vaut `true` littéral
   * (le vertical ne dépend plus du palier de profondeur), un tel couloir se COUCHE et écrit son nom
   * ENTIER dès l'échelle 1 — la troncature que ce test veut observer n'existait donc plus. Une case
   * `w ≥ h` reste horizontale par la branche 1 de `fitOrientedLabel`, et redonne au test son objet :
   * ce qu'il mesure est le fit-to-segment, pas l'orientation (celle-ci a son propre `describe`).
   */
  const LONG = node({ name: 'Stylommatophores', level: 4, x0: 0, x1: 0.1, y0: 0.1667, y1: 0.2917, coord: { kind: 'supra', rang: 'ordre', lbNom: 'Stylommatophores' } })
  function renderAtScale(scale: number) {
    return render(
      <PanZoomScaleContext.Provider value={scale}>
        <PartitionChart
          nodes={[LONG]}
          width={600}
          height={400}
          activeSelection={null}
          onFilterNode={vi.fn()}
          reducedMotion={false}
          ramp={RAMP}
        />
      </PanZoomScaleContext.Provider>
    )
  }

  it('la police est fit-to-segment, bornée en taille ÉCRAN [7, 15] à tout zoom', () => {
    for (const scale of [1, 4]) {
      const t = renderAtScale(scale).container.querySelector('text')!
      const screenFont = parseFloat(t.getAttribute('font-size')!) * scale // svg × scale = écran
      expect(screenFont).toBeGreaterThanOrEqual(7)
      expect(screenFont).toBeLessThanOrEqual(15)
    }
  })

  it('le zoom RÉVÈLE le mot entier : tronqué à scale 1 (rect étroit), entier au zoom', () => {
    const one = renderAtScale(1).container.querySelector('text')!.textContent ?? ''
    const four = renderAtScale(4).container.querySelector('text')!.textContent ?? ''
    expect(one).toMatch(/…$/) // tronqué à scale 1 (rectangle étroit)
    expect(four).toBe('Stylommatophores') // entier au zoom (la place est là)
    expect(four.length).toBeGreaterThan(one.length)
  })
})

// ─── Révélation par niveau — SUPPRIMÉE en 26-13 ──────────────────────────────
//
// ⭐⭐ Un `describe('révélation par niveau au zoom (LOD)')` vivait ici (26-8, AC-8e). Il montait
// deux nœuds également CONFORTABLES que seule la PROFONDEUR distinguait, et vérifiait que le plus
// profond se taisait — c'est-à-dire qu'il verrouillait, en test, le proxy que 26-13 a réfuté devant
// l'écran : `Diptères` masqué par son rang alors qu'un bandeau de ~470 px l'attendait.
//
// ⛔ **Ne pas le ressusciter.** Le contrat qui le remplace n'a pas besoin d'être écrit : il ne reste
// que la garde géométrique, déjà partagée par les 4 SVG et testée dans `labelFit.test.ts`. Un
// contrat qu'on n'a plus besoin d'écrire est le meilleur résultat de ce chantier (D8).

// ─── Orientation dictée par la case (story 26-4, ADR-26-14) ──────────────────
//
// ⚠️ **Ces tests portent sur le RENDU, pas sur la règle** — la règle des 4 branches est prouvée
// dans `labelFit.test.ts` (fonction pure, sans DOM). Ce que ce fichier doit prouver, et lui seul,
// c'est que le composant PEINT ce que la primitive a tranché : un seul sens de rotation, ancré au
// centre de la case, et rien du tout à l'atterrissage.

describe('PartitionChart — orientation des labels (26-4)', () => {
  // Couloir : ~29 px de large pour 399 px de haut à l'échelle 1. Le nom n'y tient PAS en largeur
  // (`Rhyp…`) mais y tient ENTIER en hauteur — c'est exactement la case qu'ADR-26-14 vise.
  // `level: 2` (Phylum) ⇒ il a le droit d'écrire dès le fit : sans ça, les assertions « aucune
  // rotation à l'atterrissage » seraient VACUES (aucun label rendu du tout).
  const COULOIR = node({
    name: 'Rhyparochromidae', level: 2, x0: 0, x1: 0.05, y0: 0, y1: 1,
    coord: { kind: 'supra', rang: 'phylum', lbNom: 'Rhyparochromidae' },
  })
  // Case franchement plus large que haute : elle ne doit JAMAIS se coucher, à aucun zoom.
  const LARGE_CASE = node({
    name: 'Coleoptera', level: 2, x0: 0.1, x1: 0.95, y0: 0, y1: 0.2,
    coord: { kind: 'supra', rang: 'phylum', lbNom: 'Coleoptera' },
  })

  /** `z === undefined` ⇒ AUCUN provider de zoom (défaut `null` du contexte : hors viewport). */
  function renderIcicle(z?: number) {
    const chart = (
      <PartitionChart
        nodes={[COULOIR, LARGE_CASE]}
        width={600}
        height={400}
        activeSelection={null}
        onFilterNode={vi.fn()}
        reducedMotion={false}
        ramp={RAMP}
      />
    )
    return render(
      <PanZoomScaleContext.Provider value={1}>
        {z === undefined ? chart : <PanZoomZoomContext.Provider value={z}>{chart}</PanZoomZoomContext.Provider>}
      </PanZoomScaleContext.Provider>
    )
  }

  const textOf = (c: HTMLElement, key: string) => c.querySelector(`[data-node-key="${key}"] text`)

  it('AC-4c — tout `<text>` rendu porte un transform ABSENT ou `rotate(-90, …)`, jamais autre chose', () => {
    // ⚠️ **Scopé à l'Empilement, et c'est délibéré** (D9) : le Rayonnement et la Couronne rendent
    // `rotate(midAngle − 90 [+180])`, donc TOUTES les valeurs de −90° à +270° sur un tour complet.
    // C'est leur lisibilité radiale (le flip d'hémisphère évite le texte tête en bas), pas deux sens
    // de couchage — une assertion « aucun rotate positif dans le SVG » écrite globalement rougirait
    // sur deux reprs saines. Vérifié par mutation : poser `+90` dans le composant fait rougir ceci.
    let pivotes = 0
    for (const z of [undefined, 0.5, 1, 1.6, 2.4, 3.2, 4]) {
      const { container } = renderIcicle(z)
      const textes = Array.from(container.querySelectorAll('text'))
      expect(textes.length).toBeGreaterThan(0)
      for (const t of textes) {
        const transform = t.getAttribute('transform')
        if (transform === null) continue
        pivotes += 1
        expect(transform).toMatch(/^rotate\(-90, [\d.]+, [\d.]+\)$/)
      }
    }
    // ⚠️ **La garde compte les PIVOTÉS, pas les `<text>`** — c'est la correction de la revue 26-4.
    // Le compteur d'origine était incrémenté AVANT le `continue`, donc il comptait tout le monde :
    // instrumenté, il valait 14 pour seulement 4 rotations. Supprimer entièrement l'attribut
    // `transform` du composant le laissait donc VERT — soit exactement le mode vacu que la garde
    // est censée fermer. Ainsi écrite, elle rougit sur la disparition comme sur le mauvais sens.
    expect(pivotes).toBeGreaterThan(0)
  })

  /**
   * ⭐⭐ **Story 26-13 — ces deux cas REMPLACENT les ex-AC-4d « aucun label pivoté au palier
   * initial / hors viewport », révoqués avec le LOD par rang.**
   *
   * L'ancien contrat couplait la rotation au *palier de profondeur* : `verticalAllowedAtDepth(null)`
   * valait `false`, donc hors viewport rien ne se couchait. En retirant le palier, `depth` disparaît
   * — et un retrait naïf aurait supprimé TOUS les labels couchés, sans erreur ni type qui proteste
   * (piège n°1, D3). Les composants posent donc `verticalAllowed: true` littéral, et **c'est la
   * GÉOMÉTRIE SEULE qui décide** : `h ≥ VERTICAL_RATIO × w` plus un fit vertical honorant son
   * plancher de 8 caractères réels.
   *
   * ⚠️ Ces deux tests sont la SEULE chose qui rougit si le `true` littéral repasse à `false` : la
   * disparition du vertical est totalement muette autrement.
   */
  it('26-13 — le couloir se couche DÈS le fit et écrit son nom ENTIER (le rang n’entre plus)', () => {
    const { container } = renderIcicle(1)
    const couloir = textOf(container, 'phylum:Rhyparochromidae')!
    expect(couloir).not.toBeNull()
    expect(couloir.getAttribute('transform')).toMatch(/^rotate\(-90, /)
    expect(couloir.textContent).toBe('Rhyparochromidae')
  })

  it('26-13 — HORS viewport le vertical reste actif : aucune mesure de zoom n’est requise pour coucher', () => {
    const { container } = renderIcicle()
    const textes = Array.from(container.querySelectorAll('text'))
    expect(textes.length).toBe(2) // les deux nœuds écrivent
    const couloir = textOf(container, 'phylum:Rhyparochromidae')!
    expect(couloir.getAttribute('transform')).toMatch(/^rotate\(-90, /)
    // …et la case large reste à plat : la géométrie tranche dans les DEUX sens.
    expect(textOf(container, 'phylum:Coleoptera')!.getAttribute('transform')).toBeNull()
  })

  it('le couloir reste couché et entier à tout zoom (aucun palier ne le reprend)', () => {
    for (const z of [1, 1.6, 2.4, 4]) {
      const couloir = textOf(renderIcicle(z).container, 'phylum:Rhyparochromidae')!
      expect(couloir.getAttribute('transform')).toMatch(/^rotate\(-90, /)
      expect(couloir.textContent).toBe('Rhyparochromidae')
    }
  })

  it('une case LARGE ne se couche jamais, même au zoom maximal', () => {
    for (const z of [1, 1.6, 2.4, 3.2, 4]) {
      const { container } = renderIcicle(z)
      expect(textOf(container, 'phylum:Coleoptera')!.getAttribute('transform')).toBeNull()
    }
  })

  it('la rotation est ANCRÉE au centre de la case (mêmes `x`/`y` que le texte à plat)', () => {
    // Un ancrage sur (0,0) ferait sortir le texte du cadre sans qu'aucun compteur ne bouge : le
    // label existerait dans le DOM, invisible à l'écran. Seule cette assertion l'attrape.
    const { container } = renderIcicle(1.6)
    const t = textOf(container, 'phylum:Rhyparochromidae')!
    const [, cx, cy] = /^rotate\(-90, ([\d.]+), ([\d.]+)\)$/.exec(t.getAttribute('transform')!)!
    expect(Number(cx)).toBeCloseTo(Number(t.getAttribute('x')), 6)
    expect(Number(cy)).toBeCloseTo(Number(t.getAttribute('y')), 6)
  })

  it('le contre-scale de police survit à la rotation (taille ÉCRAN toujours bornée [7, 15])', () => {
    for (const scale of [1, 4]) {
      const { container } = render(
        <PanZoomScaleContext.Provider value={scale}>
          <PanZoomZoomContext.Provider value={2.4}>
            <PartitionChart
              nodes={[COULOIR, LARGE_CASE]}
              width={600}
              height={400}
              activeSelection={null}
              onFilterNode={vi.fn()}
              reducedMotion={false}
              ramp={RAMP}
            />
          </PanZoomZoomContext.Provider>
        </PanZoomScaleContext.Provider>
      )
      for (const t of Array.from(container.querySelectorAll('text'))) {
        const screenFont = parseFloat(t.getAttribute('font-size')!) * scale
        expect(screenFont).toBeGreaterThanOrEqual(7)
        expect(screenFont).toBeLessThanOrEqual(15)
      }
    }
  })
})
