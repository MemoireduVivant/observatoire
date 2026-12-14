// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-10` — **Couronne en mode griser** (AC1, AC6) : un nœud éteint par
 * les filtres est atténué, porte `aria-disabled`, et un clic (ou un double clic) sur lui ne fait
 * rien. Un nœud actif reste cliquable comme avant. Harnais de `RadialTreeChart.lienRacine.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, fireEvent } from '@testing-library/react'
import RadialTreeChart from '../RadialTreeChart'
import { radialTreeLayout } from '@/lib/especes/radialTreeLayout'
import { buildRadialTree, type RadialDatum } from '@/lib/especes/radialTreeAdapter'
import { buildTaxoTree, computeAggregates } from '@/lib/especes/buildTaxoTree'
import { ETEINT_COULEUR, ETEINT_OPACITY, PAGE_BACKGROUND, couleurPeinte } from '@/lib/especes/segmentPaint'
import type { TaxoSpecies } from '../types'

const RAMP = ['#2d5016', '#4a7c23', '#6b9c3a', '#8fbc5a', '#b8d47e', '#cd853f', '#daa520']
const MARGIN = { top: 10, right: 10, bottom: 10, left: 10 }

const sp = (regne: string, phylum: string): TaxoSpecies => ({ regne, phylum, classe: null, ordre: null, famille: null })
const DATA = new Map<string, TaxoSpecies>([
  ['1', sp('Animalia', 'Chordata')],
  ['2', sp('Animalia', 'Arthropoda')],
  ['3', sp('Plantae', 'Tracheophyta')],
])

function rendre(selection: Set<string> | null, props: Partial<React.ComponentProps<typeof RadialTreeChart>> = {}) {
  const root = buildTaxoTree(DATA, new Set(DATA.keys()), undefined, selection ? { selection } : undefined)!
  computeAggregates(root)
  const tree = buildRadialTree(root, { baseLevel: 5, racine: null })
  const layout = radialTreeLayout<RadialDatum>(tree, 380)
  return render(
    <RadialTreeChart
      layout={layout}
      width={800}
      height={800}
      margin={MARGIN}
      activeSelection={null}
      onFilterNode={() => {}}
      reducedMotion
      ramp={RAMP}
      {...props}
    />
  )
}

const noeud = (c: HTMLElement, cle: string) => c.querySelector(`g[data-node-key="${cle}"]`) as SVGGElement

afterEach(cleanup)

describe('Couronne, mode griser', () => {
  it('sans filtre : aucun nœud éteint, aucun aria-disabled (statu quo)', () => {
    const { container } = rendre(null)
    expect(container.querySelectorAll('[aria-disabled]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-etat="eteint"]')).toHaveLength(0)
  })

  it('⭐ un nœud éteint porte aria-disabled et un rendu atténué ; un nœud actif non', () => {
    const { container } = rendre(new Set(['1']))
    const plantes = noeud(container, 'regne:Plantae')
    expect(plantes).toHaveAttribute('aria-disabled', 'true')
    expect(plantes).toHaveAttribute('data-etat', 'eteint')
    // Story `backlog-arbre-couleurs-1` (D1-1) : l'atténuation est pré-mélangée, aucune opacité au DOM.
    const cerclePlantes = plantes.querySelector('circle')!
    expect(cerclePlantes.getAttribute('fill')).toBe(couleurPeinte(ETEINT_COULEUR, ETEINT_OPACITY, PAGE_BACKGROUND))
    expect(cerclePlantes.getAttribute('fill-opacity')).toBeNull()
    const animaux = noeud(container, 'regne:Animalia')
    expect(animaux).not.toHaveAttribute('aria-disabled')
    const cercleAnimaux = animaux.querySelector('circle')!
    expect(cercleAnimaux.getAttribute('fill')).not.toBe(cerclePlantes.getAttribute('fill'))
    expect(cercleAnimaux.getAttribute('fill-opacity')).toBeNull()
    // Les deux éteints de la fixture, rien d'autre : Plantae, Tracheophyta, Arthropoda.
    expect(container.querySelectorAll('g[data-etat="eteint"]')).toHaveLength(3)
  })

  it('⭐ AC6 : clic et double clic sur un nœud éteint ne font rien', () => {
    const onFilterNode = vi.fn()
    const onDrillNode = vi.fn()
    const { container } = rendre(new Set(['1']), { onFilterNode, onDrillNode })
    const plantes = noeud(container, 'regne:Plantae')
    fireEvent.click(plantes)
    fireEvent.doubleClick(plantes)
    expect(onFilterNode).not.toHaveBeenCalled()
    expect(onDrillNode).not.toHaveBeenCalled()
    expect(plantes.style.cursor).toBe('default')
  })

  it('un nœud actif pose le filtre comme aujourd’hui', () => {
    const onFilterNode = vi.fn()
    const { container } = rendre(new Set(['1']), { onFilterNode })
    fireEvent.click(noeud(container, 'regne:Animalia'))
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
  })
})
