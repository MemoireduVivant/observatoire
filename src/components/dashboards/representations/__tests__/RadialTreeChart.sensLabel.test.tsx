// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Couronne (`?repr=radial`) — **un seul sens de lecture : tous les labels courent vers l'EXTÉRIEUR.**
 *
 * ⭐ **Le défaut, tel qu'il se voit** (rapport porteur, revue navigateur) : les familles d'Insectes
 * portaient leur nom à l'extérieur de la couronne, celles de Crustacés, Collemboles et Arachnides
 * vers le CENTRE — même vue, même rang. Une famille est toujours le dernier nœud : son nom doit
 * toujours partir dans le vide de la frange.
 *
 * ⭐⭐ **Deux causes empilées, et la seconde n'apparaît qu'une fois la première levée.**
 *
 * 1. **Double compensation de la contre-rotation.** La règle du notebook
 *    (`d.x < Math.PI === !d.children`) inverse déjà ancrage ET signe du décalage au passage dans
 *    l'hémisphère gauche — c'est elle qui absorbe le +180°. Le composant réappliquait l'inversion
 *    (`p.flip ? -p.dx : p.dx`, ancrage retourné), ce qui l'ANNULAIT sur la seule moitié gauche :
 *    miroir parfait, donc invisible à qui ne regarde qu'un côté du dessin.
 * 2. **La règle du notebook elle-même ne tient pas ici.** Une fois (1) corrigée, les nœuds INTERNES
 *    rentraient leur nom vers le centre — et comme le premier anneau vit à `r ≈ 66` px pendant qu'un
 *    mot court jusqu'à `LABEL_RUN = 84` px, les labels de règnes TRAVERSAIENT le centre et
 *    s'entretuaient au glouton anti-collision : **5 labels écrits sur 27** au repos, la parenté
 *    emportant tout le reste. D'où la décision : `isLeaf` ne décide plus rien, tout sort.
 *    Mesuré sur la fixture synthétique — `27/27` au repos, `41/46` déplié (contre `39/46` avant).
 *
 * ⚠️ **Aucun test existant ne pouvait voir (1).** `radialTreeLayout.test.ts` teste le noyau, qui
 * était juste ; `RadialTreeChart.clip.test.tsx` demande qu'il EXISTE des labels hors de la boîte —
 * et il en restait, ceux de l'hémisphère droit. La grandeur qui manquait est le **rayon atteint par
 * le mot**, comparé au rayon de son nœud : c'est elle qu'on mesure ici, dans les deux hémisphères,
 * sur du DOM relu à la main (jsdom ne calcule aucune bbox SVG).
 */
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import RadialTreeChart from '../RadialTreeChart'
import { radialTreeLayout } from '@/lib/especes/radialTreeLayout'
import { CHAR_RATIO } from '@/lib/especes/labelFit'
import type { RadialDatum } from '@/lib/especes/radialTreeAdapter'

const RAMP = ['#2d5016', '#4a7c23', '#6b9c3a', '#8fbc5a', '#b8d47e', '#cd853f', '#daa520']

/** Marges RÉELLES de la Couronne (`ESPECES_RADIAL_MARGINS`) — le test mesure le livré. */
const MARGIN = { top: 10, right: 10, bottom: 10, left: 10 }
const WIDTH = 900
const HEIGHT = 900

function datum(o: Partial<RadialDatum> & { id: string; name: string; level: number }): RadialDatum {
  return {
    value: 10,
    coord: o.level === 0 ? null : { kind: 'supra', rang: 'famille', lbNom: o.name },
    isUnknown: false,
    classeIndex: 0,
    siblingIndex: 0,
    subtreeSize: 0,
    hasHiddenChildren: false,
    ...o,
  } as RadialDatum
}

/**
 * Deux classes, chacune avec ses familles — la forme d'une vue dépliée au rang famille. Les
 * familles se répartissent sur TOUT le tour, donc nécessairement des deux côtés de l'axe vertical :
 * c'est la condition pour que le miroir gauche/droite soit observable.
 */
const FAMILLES_A = ['Carabidae', 'Curculionidae', 'Chrysomelidae', 'Staphylinidae', 'Cerambycidae', 'Dytiscidae']
const FAMILLES_B = ['Oniscidae', 'Porcellionidae', 'Armadillidiidae', 'Trichoniscidae', 'Ligiidae', 'Philosciidae']

const ARBRE: RadialDatum = datum({
  id: '',
  name: 'Vivant',
  level: 0,
  children: [
    datum({
      id: 'Animalia',
      name: 'Animalia',
      level: 1,
      children: [
        datum({
          id: 'Animalia/Insecta',
          name: 'Insecta',
          level: 3,
          children: FAMILLES_A.map((nom, i) =>
            datum({ id: `Animalia/Insecta/${nom}`, name: nom, level: 5, siblingIndex: i, value: 100 - i })
          ),
        }),
        datum({
          id: 'Animalia/Malacostraca',
          name: 'Malacostraca',
          level: 3,
          children: FAMILLES_B.map((nom, i) =>
            datum({ id: `Animalia/Malacostraca/${nom}`, name: nom, level: 5, siblingIndex: i, value: 90 - i })
          ),
        }),
      ],
    }),
  ],
})

function monter(): SVGSVGElement {
  const innerW = WIDTH - MARGIN.left - MARGIN.right
  const innerH = HEIGHT - MARGIN.top - MARGIN.bottom
  const layout = radialTreeLayout<RadialDatum>(ARBRE, Math.min(innerW, innerH) / 2)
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
  return container.querySelector('svg') as SVGSVGElement
}

/**
 * Rayon du nœud, et rayon atteint par le MILIEU du mot — mesure indépendante du composant : on
 * relit `transform`, `dx`, `font-size` et `text-anchor` du DOM et on refait la trigonométrie.
 *
 * Le repère est celui du `<g translate(cx,cy)>`, donc l'origine EST le centre de la couronne :
 * `hypot(x, y)` est directement un rayon. Le milieu (plutôt qu'une extrémité) est insensible au
 * choix d'ancrage — c'est ce qui rend la comparaison honnête dans les deux hémisphères.
 */
function rayons(t: SVGTextElement): { noeud: number; mot: number; nom: string } {
  // ⚠️ `[-\d.e+]` et pas `[-\d.]` : React sérialise les coordonnées en notation SCIENTIFIQUE dès
  // qu'un sinus vaut ~1e-14 (les nœuds pile sur un axe), et une regex naïve les rate en silence.
  const m = (t.getAttribute('transform') ?? '').match(
    /translate\(([-\d.e+]+),([-\d.e+]+)\)\s*rotate\(([-\d.e+]+)\)/
  )
  if (!m) throw new Error(`transform illisible: ${t.getAttribute('transform')}`)
  const [x, y, deg] = [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3])]
  const dx = parseFloat(t.getAttribute('dx') ?? '0')
  const font = parseFloat(t.getAttribute('font-size') ?? '0')
  const texte = t.textContent ?? ''
  const largeur = texte.length * font * CHAR_RATIO
  const debut = t.getAttribute('text-anchor') === 'start' ? dx : dx - largeur
  const milieu = debut + largeur / 2
  const rad = (deg * Math.PI) / 180
  return {
    noeud: Math.hypot(x, y),
    mot: Math.hypot(x + milieu * Math.cos(rad), y + milieu * Math.sin(rad)),
    nom: texte,
  }
}

/** Les labels rendus, indexés par le texte peint (les libellés sont uniques dans ce fixture). */
function labelsRendus(svg: SVGSVGElement): SVGTextElement[] {
  return Array.from(svg.querySelectorAll('text')) as SVGTextElement[]
}

afterEach(cleanup)

describe('Couronne — sens de lecture des labels, identique dans les deux hémisphères', () => {
  it('TOUTE famille (feuille) écrit son nom VERS L’EXTÉRIEUR, quel que soit son hémisphère', () => {
    const svg = monter()
    const feuilles = [...FAMILLES_A, ...FAMILLES_B]
    const rendus = labelsRendus(svg)
      .map(rayons)
      .filter((r) => feuilles.includes(r.nom))

    // Sans labels des deux côtés, l'assertion ne prouverait rien : on exige les deux hémisphères.
    expect(rendus.length).toBeGreaterThanOrEqual(4)

    const rentrants = rendus.filter((r) => r.mot <= r.noeud).map((r) => r.nom)
    expect(rentrants).toEqual([])
  })

  it('un nœud INTERNE écrit vers l’extérieur LUI AUSSI — un seul sens sur toute la couronne', () => {
    const svg = monter()
    const internes = labelsRendus(svg)
      .map(rayons)
      // ⚠️ Le texte peint passe par `translateTaxonLabel` : `Insecta` → « Insectes ». On filtre
      // donc sur le libellé RENDU, pas sur le `lb_nom` du fixture.
      .filter((r) => r.nom === 'Insectes' || r.nom === 'Malacostracés')

    expect(internes.length).toBeGreaterThan(0)
    for (const r of internes) expect(r.mot).toBeGreaterThan(r.noeud)
  })
})
