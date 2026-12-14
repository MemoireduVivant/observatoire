// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Couronne (`?repr=radial`) — **aucun lien ne part de la racine synthétique `Vivant`.**
 *
 * ⭐ **Le défaut, tel qu'il se voit** (rapport porteur) : sur une instance dont le périmètre de
 * règnes n'en retient qu'un (Animalia), un trait part du centre exact du dessin
 * et rejoint « Animaux » sans venir de rien. Un segment dont une extrémité n'existe pas.
 *
 * ⭐⭐ **La cause est une asymétrie entre les nœuds et les liens.** Le composant écarte déjà la
 * racine du rendu des NŒUDS (`if (!d.id) return null` — `Vivant` n'est pas un taxon, c'est un
 * point de rattachement) mais peignait quand même les LIENS qui en partent. La règle honnête est
 * la même des deux côtés : **on ne relie que ce que l'on dessine.**
 *
 * ⚠️ **Ce n'est PAS un cas limite du mono-règne**, seulement son cas le plus visible. À plusieurs
 * règnes, les mêmes traits convergent en étoile vers un point vide au centre — on y lit un moyeu
 * là où il n'y a aucun taxon. Le correctif vaut donc pour tous les tenants, et la garde ci-dessous
 * le vérifie dans les deux configurations : un règne (le rapport) et trois (le cas d'une base réelle à
 * périmètre libre, où un correctif conditionnel se serait tu).
 *
 * ⚠️ La sonde est **géométrique et non tautologique** : la racine est le SEUL nœud au rayon 0
 * (`d3.tree().size([TAU, radius])` place `depth = 0` en `y = 0`), donc un chemin qui DÉBUTE à
 * l'origine du repère `<g translate(cx,cy)>` est nécessairement un lien issu d'elle. Aucun
 * attribut de test n'est ajouté au rendu pour l'occasion.
 */
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import RadialTreeChart from '../RadialTreeChart'
import { radialTreeLayout } from '@/lib/especes/radialTreeLayout'
import type { RadialDatum } from '@/lib/especes/radialTreeAdapter'

const RAMP = ['#2d5016', '#4a7c23', '#6b9c3a', '#8fbc5a', '#b8d47e', '#cd853f', '#daa520']
const MARGIN = { top: 10, right: 10, bottom: 10, left: 10 }
const WIDTH = 800
const HEIGHT = 800

function datum(o: Partial<RadialDatum> & { id: string; name: string; level: number }): RadialDatum {
  return {
    value: 10,
    coord: o.level === 0 ? null : { kind: 'supra', rang: 'regne', lbNom: o.name },
    isUnknown: false,
    classeIndex: 0,
    siblingIndex: 0,
    subtreeSize: 0,
    hasHiddenChildren: false,
    ...o,
  } as RadialDatum
}

/** Un règne et ses deux embranchements — la forme d'un tenant à périmètre resserré (le rapport). */
function arbre(regnes: string[]): RadialDatum {
  return datum({
    id: '',
    name: 'Vivant',
    level: 0,
    children: regnes.map((regne, r) =>
      datum({
        id: regne,
        name: regne,
        level: 1,
        siblingIndex: r,
        children: ['Alpha', 'Beta'].map((p, i) =>
          datum({ id: `${regne}/${p}`, name: `${regne}${p}`, level: 2, siblingIndex: i, value: 50 - i })
        ),
      })
    ),
  })
}

function chemins(racine: RadialDatum): string[] {
  const innerW = WIDTH - MARGIN.left - MARGIN.right
  const innerH = HEIGHT - MARGIN.top - MARGIN.bottom
  const layout = radialTreeLayout<RadialDatum>(racine, Math.min(innerW, innerH) / 2)
  const { container } = render(
    <RadialTreeChart
      layout={layout}
      width={WIDTH}
      height={HEIGHT}
      margin={MARGIN}
      activeSelection={null}
      onFilterNode={() => {}}
      reducedMotion
      ramp={RAMP}
    />
  )
  return Array.from(container.querySelectorAll('path')).map((p) => p.getAttribute('d') ?? '')
}

/** `linkRadialPath` formate à 3 décimales et écrase les `-0` : l'origine s'écrit exactement ainsi. */
const DEPART_ORIGINE = /^M0\.000,0\.000C/

afterEach(cleanup)

describe('Couronne — la racine synthétique ne pend au bout d’aucun trait', () => {
  it('UN seul règne (le cas rapporté) : aucun chemin ne part du centre', () => {
    const d = chemins(arbre(['Animalia']))
    expect(d.length).toBeGreaterThan(0) // non vacu : il reste bien des liens à dessiner
    expect(d.filter((s) => DEPART_ORIGINE.test(s))).toEqual([])
  })

  it('TROIS règnes (base réelle à périmètre libre) : pas davantage d’étoile au centre', () => {
    const d = chemins(arbre(['Animalia', 'Plantae', 'Fungi']))
    expect(d.length).toBeGreaterThan(0)
    expect(d.filter((s) => DEPART_ORIGINE.test(s))).toEqual([])
  })

  it('on ne perd QUE ceux-là — il reste un lien par nœud dessiné, hors les règnes', () => {
    // 3 règnes × 2 embranchements = 6 liens règne→embranchement ; les 3 liens racine→règne sautent.
    expect(chemins(arbre(['Animalia', 'Plantae', 'Fungi'])).length).toBe(6)
  })
})
