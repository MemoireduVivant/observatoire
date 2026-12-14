// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T1, AC-R5/AC-R6) — golden du NOYAU PUR du radial tree.
 *
 * Ce fichier ne monte aucun DOM et n'importe aucun composant : tout ce qu'il assert est de la
 * géométrie déterministe. C'est l'argument de la story mis à l'épreuve — « le seul des deux dont
 * je sais écrire le test ».
 */
import { describe, it, expect } from 'vitest'
import {
  radialTreeLayout,
  radialLabelPlacement,
  linkRadialPath,
  LABEL_GAP,
  type RadialTreeDatum,
} from '../radialTreeLayout'

const TAU = Math.PI * 2

/** Arbre jouet à 2 niveaux — valeurs volontairement dans le DÉSORDRE (le tri doit les remettre). */
const TOY: RadialTreeDatum = {
  name: 'Vivant',
  children: [
    {
      name: 'Animalia',
      children: [
        { name: 'Insecta', value: 100 },
        { name: 'Aves', value: 300 },
        { name: 'Mammalia', value: 20 },
      ],
    },
    {
      name: 'Plantae',
      children: [{ name: 'Magnoliopsida', value: 50 }],
    },
  ],
}

describe('radialTreeLayout — déterminisme et bornes', () => {
  it('rend exactement les mêmes coordonnées à deux appels (déterminisme)', () => {
    const a = radialTreeLayout(TOY, 300)
    const b = radialTreeLayout(TOY, 300)
    expect(a.nodes.map((n) => [n.data.name, n.angle, n.radius])).toEqual(
      b.nodes.map((n) => [n.data.name, n.angle, n.radius])
    )
    expect(a.links.map((l) => l.path)).toEqual(b.links.map((l) => l.path))
  })

  it('monte tous les nœuds en pré-ordre DFS, racine en tête', () => {
    const { nodes } = radialTreeLayout(TOY, 300)
    expect(nodes).toHaveLength(7) // Vivant + 2 règnes + 4 classes
    expect(nodes[0].data.name).toBe('Vivant')
    expect(nodes[0].depth).toBe(0)
    // Animalia (420) avant Plantae (50) — tri par valeur décroissante.
    expect(nodes[1].data.name).toBe('Animalia')
  })

  it('trie la fratrie par valeur DÉCROISSANTE (parité stricte avec `buildPartition`)', () => {
    const { nodes } = radialTreeLayout(TOY, 300)
    const classes = nodes.filter((n) => n.depth === 2).map((n) => n.data.name)
    // Sous Animalia : Aves 300 > Insecta 100 > Mammalia 20 ; puis Magnoliopsida (Plantae).
    expect(classes).toEqual(['Aves', 'Insecta', 'Mammalia', 'Magnoliopsida'])
  })

  it('tie-break `localeCompare(\'fr\')` à valeurs ÉGALES (déterminisme du golden)', () => {
    const ties: RadialTreeDatum = {
      name: 'r',
      children: [
        { name: 'zèbre', value: 10 },
        { name: 'âne', value: 10 },
        { name: 'bison', value: 10 },
      ],
    }
    const noms = radialTreeLayout(ties, 100)
      .nodes.filter((n) => n.depth === 1)
      .map((n) => n.data.name)
    expect(noms).toEqual(['âne', 'bison', 'zèbre'])
  })

  it('un élagage ne réordonne PAS la couronne : la valeur agrégée d’une feuille de la vue fait foi', () => {
    // Squelette Règne→Classe où les classes portent leur agrégat complet (`computeAggregates`).
    // Si `.sum()` sommait les nœuds internes, l'ordre changerait au dépliage — c'est le défaut visé.
    const squelette: RadialTreeDatum = {
      name: 'Vivant',
      children: [
        { name: 'Animalia', value: 420, children: [{ name: 'Aves', value: 300 }] },
        { name: 'Plantae', value: 50 },
      ],
    }
    const noms = radialTreeLayout(squelette, 100)
      .nodes.filter((n) => n.depth === 1)
      .map((n) => n.data.name)
    expect(noms).toEqual(['Animalia', 'Plantae'])
  })

  it('angles dans [0, 2π] et rayons dans [0, radius] — la racine au centre', () => {
    const { nodes } = radialTreeLayout(TOY, 300)
    for (const n of nodes) {
      expect(n.angle).toBeGreaterThanOrEqual(0)
      expect(n.angle).toBeLessThanOrEqual(TAU)
      expect(n.radius).toBeGreaterThanOrEqual(0)
      expect(n.radius).toBeLessThanOrEqual(300)
    }
    expect(nodes[0].radius).toBe(0)
    // ⚠️ `toBeCloseTo`, pas `toBe(0)` : au rayon nul la projection rend un ZÉRO SIGNÉ (`-0`) dès
    // que l'angle de la racine est non nul. `Object.is(-0, 0)` est faux — asserter l'égalité
    // stricte ferait rougir un test sur une identité de signe qui n'a aucun sens géométrique.
    expect(nodes[0].x).toBeCloseTo(0, 10)
    expect(nodes[0].y).toBeCloseTo(0, 10)
  })

  it('un lien par arête, jamais pour la racine', () => {
    const { nodes, links } = radialTreeLayout(TOY, 300)
    expect(links).toHaveLength(nodes.length - 1)
  })

  it('entrées dégénérées → vide, jamais de throw ni de NaN', () => {
    // Story `backlog-couronne-labels-2` : `pasAnneau` nul, jamais `NaN`.
    expect(radialTreeLayout(null, 300)).toEqual({ nodes: [], links: [], pasAnneau: 0 })
    expect(radialTreeLayout(TOY, 0)).toEqual({ nodes: [], links: [], pasAnneau: 0 })
    expect(radialTreeLayout(TOY, -10)).toEqual({ nodes: [], links: [], pasAnneau: 0 })
    expect(radialTreeLayout(TOY, Number.NaN)).toEqual({ nodes: [], links: [], pasAnneau: 0 })
  })

  it('aucune coordonnée non finie ne fuite (aucun NaN dans un attribut SVG)', () => {
    const { nodes, links } = radialTreeLayout(TOY, 300)
    for (const n of nodes) {
      expect(Number.isFinite(n.x)).toBe(true)
      expect(Number.isFinite(n.y)).toBe(true)
    }
    for (const l of links) expect(l.path).not.toMatch(/NaN/)
  })
})

describe('radialTreeLayout — `pasAnneau` : l’écart radial entre deux anneaux (story `backlog-couronne-labels-2`)', () => {
  it('vaut `radius / profondeurMax`, et chaque nœud est posé à `depth × pasAnneau`', () => {
    const { nodes, pasAnneau } = radialTreeLayout(TOY, 300)
    expect(pasAnneau).toBeCloseTo(150, 10) // profondeur max 2
    for (const n of nodes) expect(n.radius, n.data.name).toBeCloseTo(n.depth * pasAnneau, 9)
  })

  it('suit la profondeur de la VUE : un arbre moins profond a un pas plus grand', () => {
    const plat: RadialTreeDatum = { name: 'R', children: [{ name: 'a', value: 1 }, { name: 'b', value: 2 }] }
    expect(radialTreeLayout(plat, 300).pasAnneau).toBeCloseTo(300, 10)
  })

  it('un arbre d’un seul nœud a un pas NUL (aucun anneau suivant)', () => {
    expect(radialTreeLayout({ name: 'seul' }, 300).pasAnneau).toBe(0)
  })
})

describe('radialTreeLayout — `angleGap` : la place réellement disponible pour écrire', () => {
  /**
   * ⭐ **Ce champ est né de la revue navigateur d'AC-R10, pas d'une spécification.** `d3.tree()`
   * répartit l'angle par nombre de FEUILLES : sur une base réelle, les Champignons et les Plantes occupent
   * un secteur minuscule, et leurs classes s'y retrouvaient séparées de quelques dixièmes de degré.
   * La Couronne écrivait leurs noms QUAND MÊME — une dizaine de labels empilés en colonne illisible
   * au centre du dessin, sur la zone que l'utilisateur regarde en premier.
   */
  it('mesure l’écart au plus proche voisin de MÊME profondeur', () => {
    const { nodes } = radialTreeLayout(TOY, 300)
    const classes = nodes.filter((n) => n.depth === 2)
    for (const c of classes) {
      expect(Number.isFinite(c.angleGap), c.data.name).toBe(true)
      expect(c.angleGap).toBeGreaterThan(0)
    }
  })

  it('un nœud SEUL à sa profondeur n’a aucune contrainte de voisinage (`Infinity`)', () => {
    const { nodes } = radialTreeLayout(TOY, 300)
    expect(nodes[0].angleGap).toBe(Infinity) // la racine
  })

  it('⚠️ le cercle se REFERME : le premier et le dernier d’un anneau sont voisins', () => {
    // Sans l'arithmétique circulaire, ces deux-là auraient un `Infinity` imméritté — et ce sont
    // justement ceux du haut du dessin, les plus regardés.
    const cercle: RadialTreeDatum = {
      name: 'r',
      children: Array.from({ length: 8 }, (_, i) => ({ name: `n${i}`, value: 1 })),
    }
    const gaps = radialTreeLayout(cercle, 100)
      .nodes.filter((n) => n.depth === 1)
      .map((n) => n.angleGap)
    // 8 nœuds régulièrement répartis : TOUS ont le même écart, y compris aux extrémités du tri.
    expect(gaps.every((g) => Number.isFinite(g))).toBe(true)
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1e-9)
  })

  it('une branche pauvre a des écarts PLUS PETITS qu’une branche riche (le cas mesuré)', () => {
    const asymetrique: RadialTreeDatum = {
      name: 'r',
      children: [
        { name: 'riche', children: Array.from({ length: 40 }, (_, i) => ({ name: `R${i}`, value: 10 })) },
        { name: 'pauvre', children: [{ name: 'P0', value: 1 }, { name: 'P1', value: 1 }] },
      ],
    }
    const n = radialTreeLayout(asymetrique, 300).nodes
    const p0 = n.find((x) => x.data.name === 'P0')!
    const r0 = n.find((x) => x.data.name === 'R0')!
    // Les deux sont à depth 2 ; l'espace angulaire suit le nombre de feuilles, pas les nœuds.
    expect(p0.angleGap).toBeLessThan(r0.angleGap * 3)
  })
})

describe('radialTreeLayout — convention angulaire (0 = 12 h, horaire, comme `arcPath`)', () => {
  /** Nœud fictif projeté à la main via le layout : on vérifie la projection sur les 4 quadrants. */
  const quadrants: Array<[string, number, { x: number; y: number }]> = [
    ['12 h (haut)', 0, { x: 0, y: -100 }],
    ['3 h (droite)', Math.PI / 2, { x: 100, y: 0 }],
    ['6 h (bas)', Math.PI, { x: 0, y: 100 }],
    ['9 h (gauche)', (3 * Math.PI) / 2, { x: -100, y: 0 }],
  ]

  it.each(quadrants)('%s → projection attendue', (_nom, angle, attendu) => {
    const p = radialLabelPlacement(angle, 100)
    expect(p.x).toBeCloseTo(attendu.x, 6)
    expect(p.y).toBeCloseTo(attendu.y, 6)
  })
})

describe('radialLabelPlacement — TOUT label court vers l’extérieur (les deux hémisphères)', () => {
  /**
   * ⭐⭐ **La règle du notebook (`d.x < Math.PI === !d.children`) a été ÉCARTÉE, sciemment** —
   * défaut rapporté en revue navigateur : les familles d'Insectes écrivaient leur nom à l'extérieur
   * de la couronne, celles de Crustacés / Collemboles / Arachnides vers le centre. Une famille est
   * toujours le dernier nœud : son nom part toujours dans le vide de la frange.
   *
   * ⚠️ **La rentrer à nouveau ne serait pas seulement inesthétique, c'est MESURÉ** : les labels de
   * règnes (`r ≈ 66` px) courent jusqu'à `LABEL_RUN = 84` px et TRAVERSENT donc le centre, où le
   * glouton anti-collision les fait s'entretuer — **5 labels écrits sur 27** à la vue de repos, la
   * parenté emportant tout ce qui pend dessous. Cf. l'en-tête de `radialLabelPlacement`.
   *
   * Table dépliée exprès : un futur « je remets `isLeaf` » fait rougir la moitié des lignes.
   */
  const ancrages: Array<[string, number, 'start' | 'end']> = [
    ['12 h — hémisphère droit', 0, 'start'],
    ['3 h — hémisphère droit', Math.PI / 2, 'start'],
    ['6 h — hémisphère gauche (angle = π, cas limite)', Math.PI, 'end'],
    ['9 h — hémisphère gauche', (3 * Math.PI) / 2, 'end'],
  ]

  it.each(ancrages)('%s → text-anchor %s', (_nom, angle, attendu) => {
    expect(radialLabelPlacement(angle, 100).anchor).toBe(attendu)
  })

  it('la contre-rotation de 180° est DANS `rotateDeg`, jamais à composer en aval', () => {
    // Hémisphère droit : rotation nue (`θ − 90`). Gauche : `θ − 90 + 180`, le texte se relit.
    expect(radialLabelPlacement(Math.PI / 2, 100).rotateDeg).toBeCloseTo(0, 6)
    expect(radialLabelPlacement((3 * Math.PI) / 2, 100).rotateDeg).toBeCloseTo(360, 6)
  })

  it('le décalage `dx` est signé PAR l’ancrage (jamais deux réglages à tenir synchrones)', () => {
    expect(radialLabelPlacement(Math.PI / 2, 100).dx).toBe(LABEL_GAP)
    expect(radialLabelPlacement((3 * Math.PI) / 2, 100).dx).toBe(-LABEL_GAP)
  })

  /**
   * ⭐ **Le sens de lecture, mesuré en RAYON** — l'assertion qui aurait attrapé le défaut d'origine,
   * et la seule qui ne dépende d'aucune convention de signe : on projette le milieu du mot dans le
   * repère final et on compare son rayon à celui du nœud. Vers l'extérieur ⇒ strictement plus grand,
   * partout.
   */
  it.each([0, Math.PI / 3, Math.PI / 2, Math.PI - 0.01, Math.PI, 4, (3 * Math.PI) / 2, 6])(
    'angle %f — le milieu du mot est à un rayon PLUS GRAND que son nœud',
    (angle) => {
      const p = radialLabelPlacement(angle, 100)
      const largeur = 40 // largeur arbitraire du mot, en unités du repère
      const debut = p.anchor === 'start' ? p.dx : p.dx - largeur
      const milieu = debut + largeur / 2
      const rad = (p.rotateDeg * Math.PI) / 180
      const rMot = Math.hypot(p.x + milieu * Math.cos(rad), p.y + milieu * Math.sin(rad))
      expect(rMot).toBeGreaterThan(100)
    }
  )

  /**
   * ⚠️ Le cas qui justifie d'avoir UN seul prédicat d'hémisphère : à `angle = π` exactement,
   * `sin(π) = 0` ⇒ le `flip` de `labelTransform` dirait « droite » pendant que la règle d'ancrage
   * dit « gauche ». Un label tête-en-bas avec l'ancrage de l'autre côté, sur un nœud parmi des
   * centaines : invisible en revue, inattribuable six mois plus tard.
   */
  it('à angle = π exactement, rotation et ancrage sont décidés par le MÊME prédicat', () => {
    const p = radialLabelPlacement(Math.PI, 100)
    expect(p.anchor).toBe('end') // hémisphère gauche
    expect(p.rotateDeg).toBeCloseTo(270, 6) // (180 − 90) + 180 — contre-rotation appliquée
  })
})
