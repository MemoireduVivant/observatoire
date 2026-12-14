// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11ter (revue navigateur) — **le SVG de la Couronne ne clippe pas ses propres labels.**
 *
 * ⭐ **Le défaut, tel qu'il se voit** : sur une branche dépliée (les familles de Coléoptères), les
 * noms de familles sont tranchés net **au milieu de l'écran**, sur une ligne droite qui ne
 * correspond à aucun bord de cadre — `Carab`, `Curcu`, `Chrys`… La coupe est d'autant plus sévère
 * que le label est vertical, ce qui trahit une ligne de coupe HORIZONTALE et non une troncature de
 * texte (une troncature `fitRadialLabel` rendrait un nombre de caractères **constant** — `lengthScreen`
 * ne dépend pas du nœud — et se terminerait par `…`).
 *
 * ⭐⭐ **La cause n'est pas la marge, c'est la BOÎTE DU SVG.** Les labels de frange sont posés au rayon
 * de leur nœud puis courent vers l'EXTÉRIEUR du disque (`LABEL_GAP` + jusqu'à `LABEL_RUN = 84` px
 * SVG) : ils sortent donc, par construction, de la boîte `width × height` que le `<svg>` clippe par
 * défaut. `ESPECES_RADIAL_MARGINS` (10 px depuis 26-11bis) ne peut pas les contenir, et l'augmenter
 * annulerait le « collé aux bords » tranché devant l'écran.
 *
 * ⚠️ **Ce qui rend la coupe VISIBLE — et donc le défaut réel — c'est l'overscroll du pan.**
 * `DEFAULT_OVERSCROLL_RATIO = 0,25` (`panZoomMath.ts`) autorise `ty` jusqu'à +25 % de la hauteur du
 * viewport : le bord du SVG **entre dans le champ**, et sa ligne de clip se met à trancher au milieu
 * du dessin. Sans overscroll, le bord du SVG coïnciderait toujours avec celui de la fenêtre et le
 * rognage serait indiscernable d'un « il faut paner pour aller le chercher ». C'est cette
 * interaction — clip interne + débord autorisé — qui produit le symptôme, et elle n'est visible sur
 * AUCUN test qui ne monte pas les deux ensemble.
 *
 * ⛔ **Le clip légitime est celui du VIEWPORT** (`PanZoomViewport`, `overflow-hidden`) : c'est la
 * fenêtre de pan/zoom, elle doit couper. Celui du `<svg>` est une seconde coupe, plus petite,
 * arbitraire — et c'est la seule qu'on retire ici.
 */
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import RadialTreeChart from '../RadialTreeChart'
import { radialTreeLayout } from '@/lib/especes/radialTreeLayout'
import { CHAR_RATIO } from '@/lib/especes/labelFit'
import type { RadialDatum } from '@/lib/especes/radialTreeAdapter'

const RAMP = ['#2d5016', '#4a7c23', '#6b9c3a', '#8fbc5a', '#b8d47e', '#cd853f', '#daa520']

/** Marges RÉELLES de la Couronne (`ESPECES_RADIAL_MARGINS`, 26-11bis) — le test mesure le livré. */
const MARGIN = { top: 10, right: 10, bottom: 10, left: 10 }
const WIDTH = 800
const HEIGHT = 400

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
 * Une classe et ses 12 familles — la forme EXACTE d'une branche dépliée (le geste du rapport de
 * bug). 12 feuilles couvrent tout le tour : il s'en trouve nécessairement près du haut et du bas,
 * là où la boîte du SVG est la plus proche du disque.
 */
const FAMILLES = [
  'Carabidae', 'Curculionidae', 'Chrysomelidae', 'Staphylinidae',
  'Cerambycidae', 'Dytiscidae', 'Scarabaeidae', 'Coccinellidae',
  'Elateridae', 'Hydrophilidae', 'Tenebrionidae', 'Cantharidae',
]

const ARBRE: RadialDatum = datum({
  id: '',
  name: 'Vivant',
  level: 0,
  children: [
    datum({
      id: 'Animalia',
      name: 'Animalia',
      level: 1,
      children: FAMILLES.map((nom, i) =>
        datum({ id: `Animalia/${nom}`, name: nom, level: 5, siblingIndex: i, value: 100 - i })
      ),
    }),
  ],
})

function monter() {
  const innerW = WIDTH - MARGIN.left - MARGIN.right
  const innerH = HEIGHT - MARGIN.top - MARGIN.bottom
  const radius = Math.min(innerW, innerH) / 2
  const layout = radialTreeLayout<RadialDatum>(ARBRE, radius)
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
 * Étendue d'un `<text>` le long de son axe d'écriture, projetée dans le repère du `<g translate>`.
 *
 * ⚠️ **Mesure INDÉPENDANTE du composant** (jsdom ne calcule aucune bbox SVG) : on relit `transform`,
 * `dx`, `font-size` et `text-anchor` du DOM, et on refait la trigonométrie à la main. C'est ce qui
 * rend l'assertion non tautologique — si le composant cessait de pousser ses labels vers
 * l'extérieur, ce calcul cesserait de déborder et le test le dirait.
 */
function etendue(t: SVGTextElement): { pts: Array<{ x: number; y: number }> } {
  const tr = t.getAttribute('transform') ?? ''
  const m = tr.match(/translate\(([-\d.]+),([-\d.]+)\)\s*rotate\(([-\d.]+)\)/)
  if (!m) return { pts: [] }
  const [x, y, deg] = [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3])]
  const dx = parseFloat(t.getAttribute('dx') ?? '0')
  const font = parseFloat(t.getAttribute('font-size') ?? '0')
  const largeur = (t.textContent ?? '').length * font * CHAR_RATIO
  const debut = t.getAttribute('text-anchor') === 'start' ? dx : dx - largeur
  const fin = debut + largeur
  const rad = (deg * Math.PI) / 180
  const proj = (s: number) => ({ x: x + s * Math.cos(rad), y: y + s * Math.sin(rad) })
  return { pts: [proj(debut), proj(fin)] }
}

afterEach(cleanup)

/**
 * ⚠️ Story `backlog-couronne-labels-4` : le chart est monté SEUL, au disque plein et sans course de
 * base (`courseFrangeBase` absente), soit la géométrie d'un dessin zoomé ou pané. À la position de
 * base, `RadialTreeRepresentation` réduit le rayon et plus aucun nom ne sort du cadre
 * (`RadialTreeRepresentation.cadrageSansCoupure.test.tsx`) ; après un pan, il y en a de nouveau, et
 * c'est ce cas que ce fichier garde.
 */
describe('Couronne — le SVG ne clippe pas ses labels de frange (26-11ter)', () => {
  it("des labels sortent RÉELLEMENT de la boîte du SVG — sinon le clip n'aurait rien à couper", () => {
    const svg = monter()
    const cx = MARGIN.left + (WIDTH - MARGIN.left - MARGIN.right) / 2
    const cy = MARGIN.top + (HEIGHT - MARGIN.top - MARGIN.bottom) / 2

    const textes = Array.from(svg.querySelectorAll('text')) as SVGTextElement[]
    expect(textes.length).toBeGreaterThan(0)

    const dehors = textes.filter((t) =>
      etendue(t).pts.some((p) => p.x < -cx || p.x > WIDTH - cx || p.y < -cy || p.y > HEIGHT - cy)
    )
    expect(dehors.length).toBeGreaterThan(0)
  })

  it('le SVG racine est en overflow VISIBLE — le seul clip est celui du viewport de pan/zoom', () => {
    const svg = monter()
    // Attribut de présentation ET style : `overflow` sur un `<svg>` racine se pilote par le style
    // dans tous les navigateurs modernes ; l'attribut est la ceinture (UA stylesheets anciennes).
    expect(svg.getAttribute('overflow')).toBe('visible')
    expect(svg.style.overflow).toBe('visible')
  })
})
