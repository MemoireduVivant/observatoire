// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-9 (AC-9b) — noyau PUR du pavage de la Mosaïque (`buildTreemap`), prouvé **sans DOM**.
 *
 * ⭐ **Ce fichier est la moitié « règle » de la preuve de la story.** L'autre moitié — le dessin —
 * ne peut PAS être vue ici : jsdom ne mesure rien, et un carreau étiré par une normalisation
 * fautive (`size([1,1])`, D2) passerait tous les tests de ce fichier sans broncher. Les captures
 * d'AC-9g sont l'autre moitié, et les deux ne se remplacent pas.
 *
 * Le jumeau de ce fichier est `partitionLayout.test.ts` : les quatre gestes qui font l'identité des
 * données (somme sur les FEUILLES seules, tri richesse ↓ puis nom, index de classe/fratrie sur
 * l'arbre complet, DFS pré-ordre racine exclue) sont recopiés **verbatim** de `buildPartition`,
 * donc les invariants qui les gardent le sont aussi.
 */
import { describe, it, expect } from 'vitest'
import { buildTreemap, indexParentsDessines, TREEMAP_HEADER_PX, type TreemapRect } from '../treemapLayout'
import { buildTaxoTree } from '../buildTaxoTree'
import { buildPartition } from '../partitionLayout'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'

/**
 * ⚠️ **Défaut `''` et NON `null`** — tâche 0 d'AC0 (`backlog-arbre-inconnu-libelle-honnete`, D3).
 * En base les rangs manquants sont des CHAÎNES VIDES, pas des `NULL` (la VM catalogue ne passe
 * pas de `NULLIF` ; ~160 cd_ref mesurés). Une fixture à `null` exerçait donc une donnée qui
 * n'existe pas, et laissait passer verte la régression que la story ferme : le remplacement de
 * `||` par `??`, qui n'attrape pas `''` et ferait perdre au nœud son marquage — donc le rendrait
 * cliquable, re-rootable et sérialisable dans un lien de partage, en silence.
 */
function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: '', phylum: '', classe: '', ordre: '', famille: '', ...o }
}

/**
 * Fixture MULTI-BRANCHES : deux règnes, deux phylums, trois classes, un bucket « Inconnu ».
 * Une fixture mono-branche rendrait l'imbrication et le non-chevauchement vrais par accident.
 */
const source = new Map<string, TaxoSpecies>([
  ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
  ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 2 })],
  ['3', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 3 })],
  ['4', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae', cdRefSp: 4 })],
  ['5', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 5 })],
  ['6', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae', cdRefSp: 6 })],
  // ⚠️ Story `backlog-rangs-taxo-compaction-trou-mobile` : ce taxon ne fabrique plus quatre
  // buckets, sa lignée S'ARRÊTE au règne. `Animalia` porte donc une part PROPRE (`ownValue`)
  // en plus de ses branches — le cas qui distingue un `.sum()` juste d'un `.sum()` qui perd
  // des espèces sans le dire.
  ['9', sp({ regne: 'Animalia', cdRefSp: 9 })],
])
const root = buildTaxoTree(source, new Set(['1', '2', '3', '4', '5', '6', '9']), new Map())

const W = 800
const H = 500
const build = (opts: Partial<{ width: number; height: number; headerPx: number }> = {}) =>
  buildTreemap(root, { width: W, height: H, ...opts })

/** Index `key → rect` pour retrouver un parent depuis un enfant. */
function byKey(rects: TreemapRect[]): Map<string, TreemapRect> {
  return new Map(rects.map((r) => [`${r.coord.rang}:${r.name}`, r]))
}

describe('buildTreemap — bornes et cas dégradés', () => {
  it('root null (catalogue vide) → []', () => {
    expect(buildTreemap(null, { width: W, height: H })).toEqual([])
  })

  it('width ou height ≤ 0 → [] (cadre non mesuré : aucun carreau n’a de sens)', () => {
    expect(buildTreemap(root, { width: 0, height: H })).toEqual([])
    expect(buildTreemap(root, { width: W, height: 0 })).toEqual([])
    expect(buildTreemap(root, { width: -10, height: H })).toEqual([])
  })

  it('la racine « Vivant » est ABSENTE du résultat (comme buildPartition)', () => {
    expect(build().some((r) => r.name === 'Vivant')).toBe(false)
    expect(build().every((r) => r.level >= 1)).toBe(true)
  })
})

describe('buildTreemap — identité des données (jumelle de buildPartition)', () => {
  it('ordre DFS pré-ordre GOLDEN — même séquence que buildPartition (même tri, même parcours)', () => {
    // ⭐ Le golden n'est PAS une liste recopiée à la main : il est l'ordre de `buildPartition` sur
    // la MÊME fixture. C'est l'assertion la plus forte de la story — elle rougit si le tri
    // (richesse ↓ puis nom `localeCompare 'fr'`) ou le parcours divergent d'un cran, et elle ne
    // peut pas « dériver avec le code » puisque les deux moteurs sont indépendants.
    const treemapKeys = build().map((r) => `${r.coord.rang}:${r.name}`)
    const partitionKeys = buildPartition(root).map((n) => `${n.coord.rang}:${n.name}`)
    expect(treemapKeys).toEqual(partitionKeys)
    expect(treemapKeys.length).toBeGreaterThan(10) // fixture non triviale
  })

  it('classeIndex / siblingIndex sont ceux de buildPartition (une classe = UNE couleur sur la page)', () => {
    const t = byKey(build())
    for (const p of buildPartition(root)) {
      const r = t.get(`${p.coord.rang}:${p.name}`)!
      expect(r, `${p.coord.rang}:${p.name}`).toBeDefined()
      expect(r.classeIndex, `classeIndex ${p.name}`).toBe(p.classeIndex)
      expect(r.siblingIndex, `siblingIndex ${p.name}`).toBe(p.siblingIndex)
    }
  })

  it('ADDITIVITÉ — la valeur d’un parent est la somme des parts PROPRES sous lui (jamais de double-comptage)', () => {
    // ⚠️ Reformulé par `backlog-rangs-taxo-compaction-trou-mobile` : « somme des FEUILLES » a
    // cessé d'être exact le jour où un nœud INTERNE a pu porter ses propres espèces (celles
    // dont la lignée s'arrête sur lui). La propriété — aucun double-comptage, rien de perdu —
    // n'a pas changé ; ce qu'on additionne, si.
    const rects = build()
    const animalia = rects.find((r) => r.name === 'Animalia')!
    // 5 espèces en feuilles sous Animalia (cd_ref_sp 1..5) + 1 qui s'arrête sur le règne (9).
    expect(animalia.value).toBe(6)
    const feuilles = rects.filter((r) => r.isLeaf)
    // Le taxon 9 n'a PAS de feuille : Animalia est son terminus, et il est un nœud interne.
    expect(feuilles.reduce((s, r) => s + r.value, 0)).toBe(6)
    // La somme des règnes = total du catalogue : 6 sous Animalia + 1 sous Plantae.
    const regnes = rects.filter((r) => r.level === 1)
    expect(regnes.reduce((s, r) => s + r.value, 0)).toBe(7)
  })

  it('RETOURNÉ — plus aucun bucket « Inconnu » n’est pavé', () => {
    // Le taxon qui en produisait quatre (phylum→famille) s'arrête désormais sur son règne.
    expect(build().some((r) => r.name === 'Inconnu')).toBe(false)
    expect(build().every((r) => !r.isUnknown)).toBe(true)
  })
})

describe('buildTreemap — géométrie en PIXELS de la boîte de contenu (D2)', () => {
  it('les rectangles sont en px et tiennent dans la boîte — jamais des coordonnées normalisées', () => {
    const rects = build()
    // ⚠️ Garde ANTI-`size([1,1])` : si le layout était normalisé au carré unité, chaque `w`/`h`
    // serait ≤ 1 et cette assertion rougirait. C'est la traduction testable de D2 — la partie du
    // fait visuel qu'un test PEUT porter (l'étirement, lui, ne se voit qu'à la capture).
    expect(rects.some((r) => r.w > 1 && r.h > 1)).toBe(true)
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(-0.001)
      expect(r.y).toBeGreaterThanOrEqual(-0.001)
      expect(r.x + r.w).toBeLessThanOrEqual(W + 0.001)
      expect(r.y + r.h).toBeLessThanOrEqual(H + 0.001)
      expect(r.w).toBeGreaterThanOrEqual(0)
      expect(r.h).toBeGreaterThanOrEqual(0)
    }
  })

  it('la géométrie SUIT la boîte : doubler la largeur double les abscisses (pas de normalisation cachée)', () => {
    const large = buildTreemap(root, { width: W * 2, height: H })
    expect(Math.max(...large.map((r) => r.x + r.w))).toBeCloseTo(W * 2, 3)
    expect(Math.max(...build().map((r) => r.x + r.w))).toBeCloseTo(W, 3)
  })

  it('IMBRICATION STRICTE — tout enfant tient dans la boîte de son parent DIMINUÉE du bandeau', () => {
    // ⭐ C'est l'assertion que la mutation d'AC-9j vise : retirer le `paddingTop` du layout doit
    // la faire rougir. Sans bandeau, un enfant démarrerait à `y === parent.y` et le label de
    // parent serait écrit SOUS ses enfants (D3).
    const rects = build()
    const parents = new Map<string, TreemapRect>()
    for (const r of rects) parents.set(`${r.coord.rang}:${r.name}`, r)

    // Reconstruction parent → enfants par imbrication de niveau (level n+1 contenu dans level n).
    let paires = 0
    for (const enfant of rects) {
      const parent = rects.find(
        (p) =>
          p.level === enfant.level - 1 &&
          enfant.x >= p.x - 0.001 &&
          enfant.x + enfant.w <= p.x + p.w + 0.001 &&
          enfant.y >= p.y - 0.001 &&
          enfant.y + enfant.h <= p.y + p.h + 0.001,
      )
      if (!parent) continue
      paires++
      // Le haut de l'enfant est SOUS le bandeau réservé du parent.
      expect(enfant.y, `${enfant.name} sous le bandeau de ${parent.name}`).toBeGreaterThanOrEqual(
        parent.y + TREEMAP_HEADER_PX - 0.001,
      )
    }
    expect(paires).toBeGreaterThan(5) // la reconstruction doit bien avoir trouvé des paires
    expect(parents.size).toBe(rects.length)
  })

  it('CADRE ÉTROIT — un parent plus bas que le bandeau ne fait PAS disparaître son sous-arbre', () => {
    // ⭐ Correctif de revue de code 26-9. Sans le plafond `headerHeightFor`, `d3-hierarchy` fait
    // `y0 = y1 = (y0 + y1) / 2` dès que `paddingTop` dépasse la hauteur du carreau : la bande de
    // tuilage devient de hauteur NULLE **et tombe SOUS le bas du parent**. Tout le sous-arbre
    // disparaît du dessin (un `<rect>` de hauteur 0 n'est pas rendu), récursivement — et le zoom ne
    // le ramène jamais, puisque le layout n'est recalculé qu'au resize (D2).
    //
    // On force le cas par un cadre bas ET un bandeau épais : le test doit rougir si le plafond
    // saute, pas seulement sur une géométrie de laboratoire.
    const etroit = buildTreemap(root, { width: 300, height: 120, headerPx: 40 })
    expect(etroit.length).toBeGreaterThan(5)

    // (1) Aucun carreau d'aire nulle : chacun reste peignable.
    const effondres = etroit.filter((r) => r.h <= 0)
    expect(effondres.map((r) => r.name), 'carreaux effondrés à hauteur nulle').toEqual([])

    // (2) Aucun carreau ne sort de la boîte — l'échappée par le bas est la signature du défaut.
    for (const r of etroit) {
      expect(r.y, `${r.name} au-dessus du cadre`).toBeGreaterThanOrEqual(-0.001)
      expect(r.y + r.h, `${r.name} sous le cadre`).toBeLessThanOrEqual(120 + 0.001)
    }

    // (3) Le bandeau ne prend jamais plus que la moitié du carreau : il reste TOUJOURS de la place
    //     pour les enfants. C'est la forme testable de « la place prise au bandeau est prise aux
    //     enfants » (D3) — bornée, au lieu de les faire disparaître.
    for (const r of etroit.filter((x) => !x.isLeaf)) {
      expect(r.headerH, `bandeau de ${r.name}`).toBeLessThanOrEqual(r.h / 2 + 0.001)
    }
  })

  it('headerH est la bande RÉELLEMENT réservée — le rendu n’a rien à recalculer', () => {
    // Garde de non-désynchronisation : le label d'un parent est écrit dans `headerH`, et c'est
    // exactement ce que le layout a retiré à ses enfants. Si les deux divergeaient, un nom serait
    // peint SOUS ses enfants — en silence (D3).
    const rects = build()
    for (const parent of rects.filter((r) => !r.isLeaf)) {
      const enfants = rects.filter(
        (e) =>
          e.level === parent.level + 1 &&
          e.x >= parent.x - 0.001 &&
          e.x + e.w <= parent.x + parent.w + 0.001 &&
          e.y >= parent.y - 0.001 &&
          e.y + e.h <= parent.y + parent.h + 0.001,
      )
      if (!enfants.length) continue
      expect(Math.min(...enfants.map((e) => e.y)), `enfants de ${parent.name}`).toBeCloseTo(
        parent.y + parent.headerH,
        3,
      )
    }
    // Sur un cadre confortable, le plafond n'agit PAS : le bandeau vaut la constante, donc le
    // dessin arbitré à la capture T7 est inchangé là où il a été jugé.
    expect(rects.find((r) => r.name === 'Animalia')!.headerH).toBe(TREEMAP_HEADER_PX)
    // …et une feuille n'a pas de bandeau du tout (son label prend le carreau entier).
    expect(rects.filter((r) => r.isLeaf).every((r) => r.headerH === 0)).toBe(true)
  })

  it('headerPx = 0 → les enfants touchent le haut de leur parent (le bandeau est bien LE levier)', () => {
    const sans = buildTreemap(root, { width: W, height: H, headerPx: 0 })
    const animalia = sans.find((r) => r.name === 'Animalia')!
    const enfants = sans.filter(
      (r) => r.level === 2 && r.x >= animalia.x - 0.001 && r.x + r.w <= animalia.x + animalia.w + 0.001,
    )
    expect(enfants.length).toBeGreaterThan(0)
    expect(Math.min(...enfants.map((r) => r.y))).toBeCloseTo(animalia.y, 3)
  })

  it('NON-CHEVAUCHEMENT des frères (même parent, même niveau)', () => {
    const rects = build()
    const chevauche = (a: TreemapRect, b: TreemapRect) =>
      a.x < b.x + b.w - 0.001 &&
      b.x < a.x + a.w - 0.001 &&
      a.y < b.y + b.h - 0.001 &&
      b.y < a.y + a.h - 0.001
    // Les règnes (level 1) sont frères par construction : aucun ne doit en recouvrir un autre.
    const regnes = rects.filter((r) => r.level === 1)
    expect(regnes.length).toBeGreaterThan(1)
    for (let i = 0; i < regnes.length; i++) {
      for (let j = i + 1; j < regnes.length; j++) {
        expect(chevauche(regnes[i], regnes[j]), `${regnes[i].name} × ${regnes[j].name}`).toBe(false)
      }
    }
  })

  it('isLeaf marque les FAMILLES (feuilles de l’arbre), jamais un nœud interne', () => {
    const rects = build()
    expect(rects.filter((r) => r.isLeaf).every((r) => r.level === 5)).toBe(true)
    expect(rects.filter((r) => r.level === 5).every((r) => r.isLeaf)).toBe(true)
  })
})

describe('indexParentsDessines, le parent DESSINÉ de chaque carreau (backlog-arbre-couleurs-1, D1-2)', () => {
  it('chaque carreau pointe vers son parent taxonomique, qui le précède et le contient', () => {
    const rects = build()
    const parents = indexParentsDessines(rects)
    expect(parents).toHaveLength(rects.length)
    let racines = 0
    rects.forEach((r, i) => {
      const p = parents[i]
      if (p === -1) {
        racines++
        expect(r.depth).toBe(1)
        return
      }
      expect(p).toBeLessThan(i)
      expect(rects[p].depth).toBe(r.depth - 1)
      // Le contrôle géométrique ne sert qu'à prouver la structure, jamais à la calculer.
      expect(r.x).toBeGreaterThanOrEqual(rects[p].x - 1e-6)
      expect(r.y).toBeGreaterThanOrEqual(rects[p].y - 1e-6)
      expect(r.x + r.w).toBeLessThanOrEqual(rects[p].x + rects[p].w + 1e-6)
      expect(r.y + r.h).toBeLessThanOrEqual(rects[p].y + rects[p].h + 1e-6)
    })
    expect(racines).toBe(2) // Animalia, Plantae
  })

  it('un niveau absent retombe sur l\'ancêtre dessiné le plus proche', () => {
    expect(indexParentsDessines([{ depth: 1 }, { depth: 3 }, { depth: 4 }, { depth: 2 }, { depth: 1 }])).toEqual([
      -1, 0, 1, 0, -1,
    ])
    expect(indexParentsDessines([])).toEqual([])
  })
})
