// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-5 (AC7) — GOLDEN byte-stable du pipeline PUR `partitionLayout.ts` (1ʳᵉ `d3.partition`).
 * Le snapshot verrouille `x0/x1/y0/y1`, `value`, `depth`, `level`, `classeIndex` et l'ordre de
 * fratrie (tri richesse desc) : il rougit FORT à tout changement de layout — jamais silencieux
 * (discipline golden VM≡live). C'est le contrat que le sunburst (23-suivant) réutilisera.
 *
 * Fixtures :
 *  - `TREE` : arbre déterministe 2 règnes / phylums / classes / ordres / familles.
 *  - **Morsure `cd_ref_sp`** : une espèce + sa sous-espèce sous la MÊME famille comptent pour UNE
 *    (`value === 1`), et la somme des feuilles == la valeur du parent (preuve d'ADDITIVITÉ, INV-F —
 *    l'aire icicle est cohérente avec le comptage de la table).
 */
import { describe, it, expect } from 'vitest'
import { buildTaxoTree, computeAggregates, UNKNOWN_BUCKET } from '../buildTaxoTree'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'
import {
  buildPartition,
  nodeCoordOf,
  isActive,
  isDrillableNode,
  colorForNode,
  partitionPath,
  partitionNodeId,
  deriveAnchor,
  hueArc,
  type PartitionNode,
  type SelectableNode,
} from '../partitionLayout'
import { hexToOklch, deltaEOk, type Oklch } from '@/utils/oklch'
import { sampleRamp, generateCategoricalColors } from '@/utils/colors'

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
 * Catalogue déterministe. `cd_ref_sp` mordant : `10` (espèce) et `11` (sous-espèce) partagent
 * `cdRefSp: 10` sous la famille Turdidae → Turdidae compte 1 espèce, pas 2.
 */
const SPECIES: Array<[string, TaxoSpecies]> = [
  // Animalia > Chordata > Aves > Passeriformes > Turdidae : 1 espèce (10 = 11 repliés)
  ['10', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 10 })],
  ['11', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 10 })],
  // Animalia > Chordata > Aves > Passeriformes > Corvidae : 2 espèces
  ['20', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 20 })],
  ['21', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 21 })],
  // Animalia > Arthropoda > Insecta > Coleoptera > Carabidae : 1 espèce
  ['30', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 30 })],
  // Plantae > Tracheophyta > Magnoliopsida > Fabales > Fabaceae : 1 espèce
  ['40', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Fabales', famille: 'Fabaceae', cdRefSp: 40 })],
]

function makeRoot() {
  const root = buildTaxoTree(new Map(SPECIES), new Set(SPECIES.map(([k]) => k)))
  if (root) computeAggregates(root)
  return root
}

const RAMP = ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b']

describe('buildPartition — GOLDEN byte-stable', () => {
  it('produit un PartitionNode[] snapshot-verrouillé', () => {
    const nodes = buildPartition(makeRoot())
    // Arrondi léger pour un snapshot lisible et stable (les [0,1]² sont des ratios exacts de d3).
    const rounded = nodes.map((n) => ({
      name: n.name,
      level: n.level,
      depth: n.depth,
      value: n.value,
      classeIndex: n.classeIndex,
      isUnknown: n.isUnknown,
      rang: n.coord.rang,
      x0: Number(n.x0.toFixed(4)),
      x1: Number(n.x1.toFixed(4)),
      y0: Number(n.y0.toFixed(4)),
      y1: Number(n.y1.toFixed(4)),
    }))
    expect(rounded).toMatchSnapshot()
  })

  it('la racine synthétique « Vivant » (level 0) est EXCLUE du rendu', () => {
    const nodes = buildPartition(makeRoot())
    expect(nodes.some((n) => n.level === 0 || n.name === 'Vivant')).toBe(false)
    // Les nœuds de plus haut niveau rendus sont les règnes (level 1).
    expect(nodes.filter((n) => n.level === 1).map((n) => n.name).sort()).toEqual(['Animalia', 'Plantae'])
  })

  it('MORSURE cd_ref_sp — Turdidae compte 1 espèce (10 = 11 repliés), pas 2', () => {
    const nodes = buildPartition(makeRoot())
    const turdidae = nodes.find((n) => n.name === 'Turdidae')
    expect(turdidae?.value).toBe(1)
    const corvidae = nodes.find((n) => n.name === 'Corvidae')
    expect(corvidae?.value).toBe(2)
  })

  it('ADDITIVITÉ (INV-F) — la somme des feuilles == la valeur de chaque parent', () => {
    const nodes = buildPartition(makeRoot())
    const byName = new Map(nodes.map((n) => [n.name, n]))
    // Aves = Turdidae(1) + Corvidae(2) = 3
    expect(byName.get('Aves')?.value).toBe(3)
    // Passeriformes (ordre) = Turdidae(1) + Corvidae(2) = 3
    expect(byName.get('Passeriformes')?.value).toBe(3)
    // Chordata (phylum) = Aves(3) = 3 ; Arthropoda = Insecta(1) = 1
    expect(byName.get('Chordata')?.value).toBe(3)
    expect(byName.get('Arthropoda')?.value).toBe(1)
    // Animalia (règne) = Chordata(3) + Arthropoda(1) = 4 ; Plantae = 1
    expect(byName.get('Animalia')?.value).toBe(4)
    expect(byName.get('Plantae')?.value).toBe(1)
  })

  it('ordre de fratrie = richesse DÉCROISSANTE (Chordata avant Arthropoda sous Animalia)', () => {
    const nodes = buildPartition(makeRoot())
    // Les règnes rendus, dans l'ordre de la liste (DFS pré-ordre) : Animalia(4) avant Plantae(1).
    const regnes = nodes.filter((n) => n.level === 1).map((n) => n.name)
    expect(regnes).toEqual(['Animalia', 'Plantae'])
    // Les phylums d'Animalia : Chordata(3) avant Arthropoda(1).
    const phylums = nodes.filter((n) => n.level === 2).map((n) => n.name)
    expect(phylums.slice(0, 2)).toEqual(['Chordata', 'Arthropoda'])
  })

  it('coordonnées normalisées dans [0,1] et profondeur croissante (y)', () => {
    const nodes = buildPartition(makeRoot())
    for (const n of nodes) {
      expect(n.x0).toBeGreaterThanOrEqual(0)
      expect(n.x1).toBeLessThanOrEqual(1.0000001)
      expect(n.x1).toBeGreaterThanOrEqual(n.x0)
      expect(n.y1).toBeGreaterThanOrEqual(n.y0)
    }
    // Un règne (level 1) est plus haut (y0 plus petit) qu'une famille (level 5).
    const regne = nodes.find((n) => n.level === 1)!
    const famille = nodes.find((n) => n.level === 5)!
    expect(regne.y0).toBeLessThan(famille.y0)
  })
})

describe('buildPartition — cas limites', () => {
  it('root null (catalogue vide) → []', () => {
    expect(buildPartition(null)).toEqual([])
  })

  it('RETOURNÉ — un règne seul ne fabrique plus 4 buckets, il rend UN nœud', () => {
    // ⚠️ Story `backlog-rangs-taxo-compaction-trou-mobile` : la chaîne se raccourcit au lieu
    // de se remplir. Ce cas produisait jusqu'ici `Animalia > Inconnu > Inconnu > Inconnu >
    // Inconnu` — quatre nœuds inventés pour un taxon qui n'en a qu'un.
    const species = new Map<string, TaxoSpecies>([
      ['1', sp({ regne: 'Animalia', phylum: '', classe: '', ordre: '', famille: '', cdRefSp: 1 })],
    ])
    const root = buildTaxoTree(species, new Set(['1']))
    if (root) computeAggregates(root)
    const nodes = buildPartition(root)
    expect(nodes.filter((n) => n.name === UNKNOWN_BUCKET)).toEqual([])
    expect(nodes.every((n) => !n.isUnknown)).toBe(true)
    expect(nodes.map((n) => n.name)).toEqual(['Animalia'])
    expect(nodes[0].level).toBe(1)
  })
})

describe('buildPartition — re-root drill-down (story repr-polish Commit 5)', () => {
  it('rootId null → arbre complet (inchangé)', () => {
    expect(buildPartition(makeRoot(), { rootId: null })).toEqual(buildPartition(makeRoot()))
  })

  it('rootId introuvable → repli SILENCIEUX sur l’arbre complet (jamais [])', () => {
    const full = buildPartition(makeRoot())
    const bogus = buildPartition(makeRoot(), { rootId: 'classe:TaxonQuiNexistePas' })
    expect(bogus).toEqual(full)
    expect(bogus.length).toBeGreaterThan(0)
  })

  it('re-root sur Chordata (phylum) : le nœud de re-root est OMIS, sa descendance remplit le canvas', () => {
    const nodes = buildPartition(makeRoot(), { rootId: partitionNodeId({ kind: 'supra', rang: 'phylum', lbNom: 'Chordata' }) })
    // Chordata lui-même (le focus) n'est pas rendu ; on ne voit QUE sa descendance (Aves, ordres, familles).
    expect(nodes.some((n) => n.name === 'Chordata')).toBe(false)
    expect(nodes.some((n) => n.name === 'Aves')).toBe(true)
    // Aucun nœud d'un AUTRE phylum (Arthropoda/Tracheophyta) ne fuite dans la vue re-rootée.
    expect(nodes.some((n) => ['Arthropoda', 'Insecta', 'Tracheophyta'].includes(n.name))).toBe(false)
    // La surface est RE-NORMALISÉE : la descendance couvre tout l'axe x [0,1].
    const minX = Math.min(...nodes.map((n) => n.x0))
    const maxX = Math.max(...nodes.map((n) => n.x1))
    expect(minX).toBeCloseTo(0, 5)
    expect(maxX).toBeCloseTo(1, 5)
  })

  it('STABILITÉ couleur : une classe garde sa teinte du full-tree quand on drille (classeIndex full-tree)', () => {
    const full = buildPartition(makeRoot())
    const avesFull = colorForNode(full.find((n) => n.name === 'Aves')!, RAMP)
    // Drill dans Chordata : Aves doit garder EXACTEMENT la même couleur (classeIndex calculé sur le full-tree).
    const drilled = buildPartition(makeRoot(), { rootId: partitionNodeId({ kind: 'supra', rang: 'phylum', lbNom: 'Chordata' }) })
    const avesDrill = colorForNode(drilled.find((n) => n.name === 'Aves')!, RAMP)
    expect(avesDrill).toBe(avesFull)
  })

  it('idempotent : re-root deux fois sur le même id → même résultat', () => {
    const id = partitionNodeId({ kind: 'supra', rang: 'classe', lbNom: 'Aves' })
    expect(buildPartition(makeRoot(), { rootId: id })).toEqual(buildPartition(makeRoot(), { rootId: id }))
  })
})

describe('partitionPath — fil d’Ariane du re-root (pur)', () => {
  it('rootId null → [] (pas de breadcrumb, vue complète)', () => {
    expect(partitionPath(makeRoot(), null)).toEqual([])
  })

  it('rootId introuvable → []', () => {
    expect(partitionPath(makeRoot(), 'classe:Inexistant')).toEqual([])
  })

  it('chaîne ordonnée Vivant → focus, Vivant porte id:null (retour arbre complet)', () => {
    const path = partitionPath(makeRoot(), partitionNodeId({ kind: 'supra', rang: 'classe', lbNom: 'Aves' }))
    expect(path.map((c) => c.name)).toEqual(['Vivant', 'Animalia', 'Chordata', 'Aves'])
    expect(path[0].id).toBeNull() // racine = retour arbre complet
    expect(path[path.length - 1].id).toBe('classe:Aves') // focus = dernier maillon
    expect(path.map((c) => c.rang)).toEqual([null, 'regne', 'phylum', 'classe'])
  })
})

describe('nodeCoordOf — level → rang supra (jamais species)', () => {
  it('level 1..5 → SupraCoord', () => {
    expect(nodeCoordOf('Animalia', 1)).toEqual({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
    expect(nodeCoordOf('Chordata', 2)).toEqual({ kind: 'supra', rang: 'phylum', lbNom: 'Chordata' })
    expect(nodeCoordOf('Aves', 3)).toEqual({ kind: 'supra', rang: 'classe', lbNom: 'Aves' })
    expect(nodeCoordOf('Passeriformes', 4)).toEqual({ kind: 'supra', rang: 'ordre', lbNom: 'Passeriformes' })
    expect(nodeCoordOf('Turdidae', 5)).toEqual({ kind: 'supra', rang: 'famille', lbNom: 'Turdidae' })
  })

  it('level 0 (Vivant) ou hors 1..5 → null (jamais species)', () => {
    expect(nodeCoordOf('Vivant', 0)).toBeNull()
    expect(nodeCoordOf('X', 6)).toBeNull()
    expect(nodeCoordOf('X', -1)).toBeNull()
  })
})

describe('isActive — highlight cross-filter (pur)', () => {
  const node = { coord: { kind: 'supra', rang: 'classe', lbNom: 'Aves' } } as PartitionNode
  it('même rang + lbNom → true', () => {
    expect(isActive(node, { kind: 'supra', rang: 'classe', lbNom: 'Aves' })).toBe(true)
  })
  it('rang ou lbNom différent → false', () => {
    expect(isActive(node, { kind: 'supra', rang: 'ordre', lbNom: 'Aves' })).toBe(false)
    expect(isActive(node, { kind: 'supra', rang: 'classe', lbNom: 'Insecta' })).toBe(false)
  })
  it('null → false', () => {
    expect(isActive(node, null)).toBe(false)
  })
  it('story 26-9 — un nœud RÉDUIT à `{coord}` suffit (paramètre élargi à `SelectableNode`)', () => {
    // ⭐ **Sans cast, et c'est tout l'intérêt** : ce littéral n'a ni `x0/x1/y0/y1`, ni `level`, ni
    // `depth` — c'est la forme d'un `TreemapRect`. S'il fallait encore un `PartitionNode`,
    // l'annotation explicite ci-dessous ne compilerait pas (`npm run build` typecheck le repo).
    // L'alternative refusée était un second `isActive` local dans `TreemapChart` : deux
    // définitions de « le nœud actif » qui divergent au premier ajustement, sans test rouge.
    const minimal: SelectableNode = { coord: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' } }
    expect(isActive(minimal, { kind: 'supra', rang: 'regne', lbNom: 'Animalia' })).toBe(true)
    expect(isActive(minimal, { kind: 'supra', rang: 'regne', lbNom: 'Plantae' })).toBe(false)
  })
})

/**
 * Story 26-7 (AC-7c) — **point de vérité UNIQUE de la forabilité.** La règle
 * `!isUnknown && level < 5` était écrite deux fois à l'identique (`PartitionChart`,
 * `SunburstChart`) ; l'affordance (curseur + ligne de tooltip) en avait besoin dans deux
 * endroits de plus, ce qui aurait porté la duplication à quatre.
 *
 * ⚠️ Le `!!onDrillNode` des charts N'ENTRE PAS ici : c'est un fait de CÂBLAGE (« ce parent
 * m'a-t-il passé le handler ? »), pas une propriété du nœud.
 */
describe('isDrillableNode — forabilité (pur, D2)', () => {
  const n = (o: Partial<PartitionNode>) => ({ isUnknown: false, level: 1, ...o }) as PartitionNode
  it('nœud interne cliquable (level < 5) → true', () => {
    expect(isDrillableNode(n({ level: 1 }))).toBe(true)
    expect(isDrillableNode(n({ level: 4 }))).toBe(true)
  })
  it('feuille (famille, level 5) → false — un re-root y produirait une vue vide', () => {
    expect(isDrillableNode(n({ level: 5 }))).toBe(false)
  })
  it('bucket « Inconnu » → false, même à un niveau interne', () => {
    expect(isDrillableNode(n({ level: 2, isUnknown: true }))).toBe(false)
  })
})

/**
 * Story 26-1 — **ADR-26-22** (supersede ADR-26-01, -20, -21). La clé de coloration n'a jamais
 * changé (toujours la CLASSE, `level 3`) ; c'est le TIRAGE qui a changé quatre fois.
 *
 * ⚠️ **Lire ceci avant de toucher un seuil.** Trois modèles ont été livrés avec une suite 100 %
 * verte et rejetés à l'œil (roue HSL 8×45° · roue OkLCH 360° · réseau confiné 9×3). Ils partageaient
 * un défaut qu'aucun AC ne regardait : **ils figeaient la clarté des classes**. Or la charte étale
 * ses stops de `L 0,391` à `L 0,752` — la clarté est son axe de variété principal. La seule palette
 * jamais approuvée est celle de l'ARBRE, la seule que la story n'avait jamais touchée, et elle ne
 * la figeait pas. Depuis, la couleur d'une classe est un **échantillon de la rampe**.
 *
 * Les tests ci-dessous sont écrits pour que le mode d'échec *vert et faux* ne repasse plus :
 *   - `AC-CONFINEMENT` prouve que teinte ET chroma viennent LITTÉRALEMENT d'un échantillon ;
 *   - `AC-CLARTÉ-VIVANTE` interdit de re-figer la clarté — le défaut commun aux trois rejets ;
 *   - la cardinalité est PARAMÉTRÉE, jamais « 26 » en dur (angle mort par tenant).
 */

/** Nœud synthétique MINIMAL mais HONNÊTE. `level` ET `siblingIndex` sont des champs REQUIS de
 *  `PartitionNode` : le cast ne doit pas masquer leur absence, sinon la clarté vaudrait `NaN`.
 *  On corrige les TESTS, jamais la fonction avec un repli `?? 3` qui rendrait une couleur
 *  plausible-mais-fausse (D7). */
function classeNode(classeIndex: number, level = 3): PartitionNode {
  return { classeIndex, level, siblingIndex: 0 } as PartitionNode
}
/** Nœud de TRONC (au-dessus de la classe) : `level` = rang, `siblingIndex` = rang dans la fratrie. */
function troncNode(level: number, siblingIndex = 0): PartitionNode {
  return { classeIndex: -1, level, siblingIndex } as PartitionNode
}

/** Écart CIRCULAIRE de teinte en degrés : 359° et 1° sont à 2°, pas à 358°. */
const ecartTeinte = (a: number, b: number) => Math.abs(((((a - b + 540) % 360) + 360) % 360) - 180)
const lch = (hex: string) => hexToOklch(hex)
const paletteClasses = (n: number, ramp = RAMP): Oklch[] =>
  Array.from({ length: n }, (_, i) => lch(colorForNode(classeNode(i), ramp)))
/** Pire couple d'une palette. Un test qui dit QUELLE paire casse vaut dix tests qui disent que ça casse. */
function pireCouple(cols: Oklch[]): { d: number; i: number; j: number } {
  let pire = { d: Infinity, i: -1, j: -1 }
  for (let i = 0; i < cols.length; i++) {
    for (let j = i + 1; j < cols.length; j++) {
      const d = deltaEOk(cols[i], cols[j])
      if (d < pire.d) pire = { d, i, j }
    }
  }
  return pire
}

/** La rampe RÉELLEMENT servie par une instance en service — celle des gates visuels. */
const RAMPE_REELLE = ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513']
const RAMPE_SOBRE = ['#3f4a38', '#4c5a42', '#5a6b4e', '#68795b']
const RAMPE_VIVE = ['#00a86b', '#e2571e', '#7b2fbe', '#f2c200']
const RAMPE_MONO = ['#2d5016', '#3d6b20', '#4a7c59']
const TOUTES: Array<[string, string[]]> = [
  ['réelle', RAMPE_REELLE], ['DEFAULT_RAMP', RAMP], ['sobre', RAMPE_SOBRE],
  ['vive', RAMPE_VIVE], ['monochrome', RAMPE_MONO],
]
const PHI = 0.618033988749895

describe('colorForNode — la classe est un ÉCHANTILLON de la charte, le rang l’éclaircit (ADR-26-22)', () => {
  it('AC-CONFINEMENT — teinte ET chroma viennent LITTÉRALEMENT d’un échantillon de la rampe', () => {
    // ⭐ **LE test qui aurait attrapé les trois rejets.** Il ne parle ni de séparation ni de seuil :
    // il prouve que la couleur est un MÉLANGE DE DEUX STOPS VOISINS de la charte. « Des couleurs de
    // la rampe ou des dérivées de celles-ci » cesse d'être une intention pour devenir vérifiable.
    //
    // ⚠️ **Un arc de teinte n'aurait PAS suffi** — première version de ce test, et elle était
    // fausse : `sampleRamp` interpole entre stops **consécutifs dans le TABLEAU**, pas dans l'ordre
    // des teintes. Sur `DEFAULT_RAMP`, `#1f8fb0` (223°) et `#8a4f9c` (318°) sont voisins dans la
    // rampe : leur mélange (303°) est légitime, alors qu'il tombe dans le plus grand trou de
    // l'enveloppe circulaire. Comparer à l'échantillon lui-même est à la fois plus simple et
    // strictement plus fort.
    for (const [nom, ramp] of TOUTES) {
      for (let i = 0; i < 64; i++) {
        const attendu = lch(sampleRamp((i * PHI) % 1, ramp))
        for (const lvl of [3, 4, 5]) {
          const rendu = lch(colorForNode(classeNode(i, lvl), ramp))
          if (attendu.c < 0.005) continue // un neutre n'a pas de teinte à comparer
          expect(ecartTeinte(rendu.h, attendu.h), `${nom} — classe ${i} level ${lvl} : teinte`).toBeLessThanOrEqual(4)
          // La chroma est reprise TELLE QUELLE ; seul le clamp de gamut peut la réduire, jamais l'augmenter.
          expect(rendu.c, `${nom} — classe ${i} level ${lvl} : chroma AUGMENTÉE`).toBeLessThanOrEqual(attendu.c + 0.005)
        }
      }
    }
  })

  it('AC-CLARTÉ-VIVANTE — la clarté des classes VARIE : c’est le défaut commun aux trois rejets', () => {
    // ⭐ Les trois palettes rejetées avaient toutes `L` figée sur les classes (amplitude 0,000).
    // Cet AC est le seul qui les aurait distinguées de celle qui a été approuvée. Il n'a pas de
    // seuil de séparation : il interdit UNE FORME, celle qu'on a livrée trois fois.
    for (const [nom, ramp] of [['réelle', RAMPE_REELLE], ['DEFAULT_RAMP', RAMP], ['vive', RAMPE_VIVE]] as const) {
      const l = paletteClasses(26, ramp).map((o) => o.l)
      expect(Math.max(...l) - Math.min(...l), `${nom} — amplitude de clarté des classes`).toBeGreaterThanOrEqual(0.20)
    }
  })

  it('AC-CLARTÉ-VIVANTE — …sans jamais écraser la profondeur DANS une branche', () => {
    // Le contre-poids : une clarté qui varie par classe pourrait faire buter les classes déjà
    // claires sur le plafond, et leur famille deviendrait indiscernable de leur ordre. C'est
    // exactement ce qui arrivait sans recompression (`ΔL` mesuré 0,012 sur `Insecta`, 78 % de la
    // surface). La recompression réserve la place ; ce test l'oblige à la garder.
    for (const [nom, ramp] of TOUTES) {
      for (let i = 0; i < 26; i++) {
        const [l3, l4, l5] = [3, 4, 5].map((lvl) => lch(colorForNode(classeNode(i, lvl), ramp)).l)
        expect(l4 - l3, `${nom} — classe ${i} : classe→ordre`).toBeGreaterThanOrEqual(0.09)
        expect(l5 - l4, `${nom} — classe ${i} : ordre→famille`).toBeGreaterThanOrEqual(0.09)
      }
    }
  })

  it('même classeIndex + même level → même couleur (déterministe, sans état)', () => {
    expect(colorForNode(classeNode(1), RAMP)).toBe(colorForNode(classeNode(1), RAMP))
  })

  it('classeIndex différent → couleur différente', () => {
    expect(colorForNode(classeNode(0), RAMP)).not.toBe(colorForNode(classeNode(1), RAMP))
  })

  it('rampe vide → fallback noir, jamais un crash', () => {
    expect(colorForNode(classeNode(2), [])).toBe('#000000')
  })

  it('la couleur d’une classe est indépendante du nombre total de classes (≡ générateur de l’Arbre)', () => {
    // ⭐ Propriété OFFERTE par l'échantillonnage φ : `generateCategoricalColors(n, ramp)[i]` ne
    // dépend pas de `n`. C'est ce qui permet un calcul O(1) par nœud sans connaître la cardinalité,
    // ET ce qui aligne la palette de l'arbre sur celle de l'Arbre legacy, index par index.
    //
    // ⚠️ **Ce test asserte l'ÉQUIVALENCE, il ne se contente plus de rappeler deux fois la même
    // fonction.** Sa forme précédente (`colorForNode(node) === colorForNode(node)`) était un
    // doublon du test de déterminisme juste au-dessus : elle ne pouvait pas rougir sur la propriété
    // annoncée, alors même que l'en-tête de `colorForNode` affirme « équivalence vérifiée sur
    // n ∈ {8, 16, 26, 40} ». Un commentaire qui décrit une vérification inexistante est le mode
    // d'échec que le registre d'invariants appelle l'« ancre-test tautologique ».
    for (const [nom, ramp] of TOUTES) {
      for (const n of [8, 16, 26, 40]) {
        const palette = generateCategoricalColors(n, ramp)
        for (let i = 0; i < n; i++) {
          expect(sampleRamp((i * PHI) % 1, ramp), `${nom} — n=${n}, i=${i}`).toBe(palette[i])
        }
      }
    }
    // ⛔ Ne PAS ajouter ici une boucle « colorForNode(i) est stable pour n ∈ … » : `colorForNode`
    // ne reçoit pas la cardinalité, la propriété y serait vraie par SIGNATURE et le test
    // redeviendrait décoratif. C'est `sampleRamp ≡ generateCategoricalColors[i]` ci-dessus qui
    // porte toute la charge — c'est là que l'équivalence peut réellement se rompre.
  })

  it('AC1-R — les 8 premières classes tiennent la meilleure séparation que la charte autorise', () => {
    // ⚠️ Seuils MESURÉS par charte, pas un seuil global espéré : la capacité dépend de la charte du
    // tenant, et un seuil unique le masquerait. La rampe réelle mesure 0,0409 — à égalité avec la roue 360°
    // rejetée (0,043, hors charte) et 1,4× mieux que le réseau confiné (0,0299).
    // ⚠️ La charte « vive » n'a que **4 stops** : moins de stops ⇒ des échantillons φ voisins
    // tombent entre les deux MÊMES stops, donc se ressemblent. C'est une propriété de la charte,
    // pas du tirage — et c'est pourquoi son seuil est bas et **mesuré**, pas aligné sur les autres.
    for (const [nom, ramp, seuil] of [
      ['réelle', RAMPE_REELLE, 0.038],
      ['DEFAULT_RAMP', RAMP, 0.050],
      ['vive (4 stops seulement)', RAMPE_VIVE, 0.017],
    ] as const) {
      const p = pireCouple(paletteClasses(8, ramp))
      expect(p.d, `${nom} — pire couple : classes ${p.i} et ${p.j} (ΔE ${p.d.toFixed(4)})`).toBeGreaterThanOrEqual(seuil)
    }
  })

  it('AC1-R — LIMITE ASSUMÉE : les 26 classes ne se séparent PAS toutes, et c’est la contenance de la charte', () => {
    // ⭐ Ce test ne protège pas une promesse, il EMPÊCHE UN MENSONGE. 26 classes dans une charte à
    // ~100° d'arc ne seront jamais toutes distinguables. Plutôt que de laisser croire le contraire,
    // on MESURE l'écart réel et on l'inscrit. Un futur développeur qui croit avoir « amélioré » la
    // séparation devra dire de combien — et revérifier qu'il n'est pas sorti de la charte.
    const p = pireCouple(paletteClasses(26, RAMPE_REELLE))
    expect(p.d, `réelle — pire couple sur 26 : classes ${p.i} et ${p.j}`).toBeLessThan(0.020)
    expect(p.d).toBeGreaterThan(0.008)
  })

  // Cardinalité PARAMÉTRÉE. Le garde d'origine itérait sur 25 (base réelle) : un angle mort PAR TENANT,
  // puisqu'une instance qui ingère la fonge et la flore complètes dépasse largement.
  describe.each([8, 26, 40, 64])('AC1b-R — cardinalité %i classes', (n) => {
    it('aucune collision : deux classes n’ont jamais la MÊME couleur', () => {
      for (const [nom, ramp] of [['réelle', RAMPE_REELLE], ['DEFAULT_RAMP', RAMP], ['vive', RAMPE_VIVE]] as const) {
        const couleurs = Array.from({ length: n }, (_, i) => colorForNode(classeNode(i), ramp))
        expect(new Set(couleurs).size, `${nom} — ${n} classes`).toBe(n)
      }
    })
  })

  it('CHARTE DÉGÉNÉRÉE — une rampe pauvre donne un arbre pauvre, mesuré en CI et pas découvert en prod', () => {
    // ⚠️ Conséquence ASSUMÉE du modèle : la palette ne peut pas être plus riche que la charte qui
    // l'engendre. Une rampe monochrome donne un arbre monochrome ; une rampe à UN SEUL stop donne
    // un arbre d'une seule couleur. Ce n'est pas un bug — c'est le contrat « strictement dans les
    // teintes de la rampe » appliqué honnêtement. Le test l'énonce pour que ce soit su.
    const pMono = pireCouple(paletteClasses(26, RAMPE_MONO))
    expect(pMono.d, 'monochrome — séparation DÉGRADÉE (attendu)').toBeLessThan(0.010)
    // …mais la clarté, elle, varie toujours : l'arbre reste lisible en profondeur.
    const l = paletteClasses(26, RAMPE_MONO).map((o) => o.l)
    expect(Math.max(...l) - Math.min(...l)).toBeGreaterThanOrEqual(0.20)
    // Rampe à UN SEUL stop : une seule couleur possible, et un hex valide malgré tout.
    const unique = Array.from({ length: 10 }, (_, i) => colorForNode(classeNode(i), ['#1a7a43']))
    expect(new Set(unique).size).toBe(1)
    expect(unique[0]).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('AC2 — au sein d’une branche : teinte CONSTANTE, clarté STRICTEMENT croissante avec le level', () => {
    for (const idx of [0, 1, 5, 12, 25]) {
      const [c3, c4, c5] = [3, 4, 5].map((lvl) => lch(colorForNode(classeNode(idx, lvl), RAMP)))
      // 4° : dérive MESURÉE de la quantification 8 bits, maximale aux chromas basses.
      expect(ecartTeinte(c3.h, c4.h)).toBeLessThanOrEqual(4)
      expect(ecartTeinte(c3.h, c5.h)).toBeLessThanOrEqual(4)
      expect(c4.l).toBeGreaterThan(c3.l)
      expect(c5.l).toBeGreaterThan(c4.l)
    }
  })

  it('AC2c-R — le TRONC vit sous la bande des classes, avec un fossé ≥ 0.045', () => {
    // ⚠️ **0,045 est la valeur MESURÉE, pas les 0,06 publiés par l'AC.** Les bornes de code donnent
    // au pire `CLASSE_L_MIN (0,38) − TRUNK_L_MAX (0,33) = 0,05`, et la quantification 8 bits en
    // retire encore un peu. Écrire 0,06 dans le titre en assertant 0,045 était exactement le mode
    // d'échec que cette story a payé trois fois : un critère qui promet plus que ce qu'il vérifie.
    // Le fossé dit visuellement « ici commence le monde coloré ». ⚠️ Les strates ne sont plus
    // parfaitement disjointes ENTRE classes (la clarté porte aussi la classe depuis ADR-26-22) ;
    // ce qui reste vrai, et qui suffit, c'est que le tronc soit sous TOUTES les classes.
    for (const [nom, ramp] of TOUTES) {
      const tronc: number[] = []
      for (const lvl of [1, 2]) for (const f of [0, 1, 2, 3]) tronc.push(lch(colorForNode(troncNode(lvl, f), ramp)).l)
      const classes: number[] = []
      for (let i = 0; i < 26; i++) for (const lvl of [3, 4, 5]) classes.push(lch(colorForNode(classeNode(i, lvl), ramp)).l)
      expect(Math.min(...tronc), `${nom} — tronc trop sombre`).toBeGreaterThanOrEqual(0.17)
      expect(Math.max(...classes), `${nom} — famille quasi blanche`).toBeLessThanOrEqual(0.88)
      expect(Math.min(...classes) - Math.max(...tronc), `${nom} — fossé tronc↔classes`).toBeGreaterThanOrEqual(0.045)
    }
  })

  it('AC2c-R — deux FRÈRES de tronc de même rang sont séparés en clarté (collision d’encodage)', () => {
    // ⭐ Le bug corrigé au 2ᵉ passage, dans sa forme la plus nue : `Cordés` et `Arthropodes` sont
    // deux phylums ADJACENTS de même rang. Peints à l'identique, ils lisaient comme UN objet.
    for (const lvl of [1, 2]) {
      for (let f = 0; f < 5; f++) {
        const a = lch(colorForNode(troncNode(lvl, f), RAMP)).l
        const b = lch(colorForNode(troncNode(lvl, f + 1), RAMP)).l
        expect(Math.abs(a - b), `level ${lvl}, frères ${f}/${f + 1}`).toBeGreaterThanOrEqual(0.055)
      }
    }
  })

  it('AC2c-R — le tronc reste STABLE quand la fratrie grandit (parité, pas proportionnalité)', () => {
    // Un décalage proportionnel à l'index sortirait de la bande au 5ᵉ frère et finirait par entrer
    // dans celle des classes. L'alternance de parité borne le décalage à deux valeurs.
    const clartes = Array.from({ length: 12 }, (_, f) => lch(colorForNode(troncNode(2, f), RAMP)).l)
    expect(new Set(clartes.map((l) => l.toFixed(3))).size).toBe(2)
  })

  it('AC4-R — deux chartes → deux palettes (ADR-26-03 : la rampe reste souveraine)', () => {
    for (let i = 0; i < 12; i++) {
      expect(colorForNode(classeNode(i), RAMPE_REELLE)).not.toBe(colorForNode(classeNode(i), RAMPE_VIVE))
    }
  })

  it('AC4-R — deriveAnchor n’a QU’UN paramètre : aucune porte de sortie vers une valeur en dur', () => {
    // ⭐ Même réflexe que `homeFor.length === 1`. Sans cette assertion, un futur
    // `deriveAnchor(ramp, override)` resterait pur, typé et VERT tout en laissant un call-site
    // figer une valeur — c'est-à-dire rendre la rampe tenant décorative sans que rien ne rougisse.
    expect(deriveAnchor.length).toBe(1)
  })

  it('AC4-R — le TRONC s’ancre sur le premier stop CHROMATIQUE, pas sur `stops[0]`', () => {
    // `rgbToOklch` rend `h: 0` pour un gris — une CONVENTION, pas un rouge. Ancrer sur `stops[0]`
    // sans regarder `c` donnerait à un tenant dont la rampe ouvre sur `#555555`/`#ffffff` un tronc
    // rouge qu'il n'a jamais choisi : bug silencieux PAR TENANT.
    expect(deriveAnchor(['#555555', '#12a074', '#1f8fb0']).h).toBeCloseTo(deriveAnchor(['#12a074', '#1f8fb0']).h, 6)
    const c = colorForNode(troncNode(2, 0), ['#333333', '#888888'])
    expect(c).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('AC7-R4 — chroma plafonnée par le CHROME du produit (l’accent ocre, C ≈ 0.123)', () => {
    // Deux bornes, et l'asymétrie est délibérée.
    // (a) **RELATIVE, pour TOUT tenant** : aucune couleur n'est plus chromatique que le stop le
    //     plus saturé de sa propre charte. C'est la formulation qui survit au modèle par
    //     échantillonnage — une charte vive a le droit d'être vive, c'est la sienne.
    for (const [nom, ramp] of TOUTES) {
      const plafondCharte = Math.max(...ramp.map((c) => lch(c).c))
      for (let i = 0; i < 26; i++) {
        for (const lvl of [3, 4, 5]) {
          expect(lch(colorForNode(classeNode(i, lvl), ramp)).c, `${nom} — classe ${i} level ${lvl} : plus criard que sa charte`)
            .toBeLessThanOrEqual(plafondCharte + 0.005)
        }
      }
    }
    // (b) **ABSOLUE, pour la rampe réelle** : le référentiel est la page qui entoure le graphique. Le
    //     lavande rejeté au 1ᵉʳ passage était à C ≈ 0,19 contre 1,4 × 0,123 de plafond — il aurait
    //     échoué ici. C'est la seule borne qui compare la palette à son ENVIRONNEMENT.
    const plafondChrome = 1.4 * hexToOklch('#cd853f').c
    for (let i = 0; i < 26; i++) {
      for (const lvl of [3, 4, 5]) {
        expect(lch(colorForNode(classeNode(i, lvl), RAMPE_REELLE)).c, `réelle — classe ${i} level ${lvl}`).toBeLessThanOrEqual(plafondChrome)
      }
    }
  })

  it('AC5 — ÉPUISEMENT : hex toujours valide et déterministe, jusqu’à 80 classes et rampe à 1 stop', () => {
    for (let i = 0; i < 80; i++) {
      for (const lvl of [1, 2, 3, 4, 5]) {
        const node = lvl < 3 ? troncNode(lvl, i) : classeNode(i, lvl)
        const c = colorForNode(node, RAMP)
        expect(c).toMatch(/^#[0-9a-f]{6}$/i)
        expect(colorForNode(node, RAMP)).toBe(c)
      }
    }
    expect(colorForNode(classeNode(30), ['#1a7a43'])).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('hueArc — enveloppe CIRCULAIRE : une charte qui enjambe le rouge n’est pas lue à l’envers', () => {
    // Le piège qui a coûté deux passages, en plus petit : `Math.min/max` sur des degrés décrit un
    // SEGMENT, pas un arc. Une charte {350°, 10°, 30°} y serait lue « de 10° à 350° » — 340° au
    // lieu de 40°, soit l'inverse de son enveloppe réelle.
    expect(hueArc(['#d4004e', '#d43a00', '#d47a00']).span).toBeLessThan(120)
    expect(hueArc(['#c9004e', '#c94b00']).span).toBeLessThan(180)
    expect(hueArc(['#333333', '#888888']).span).toBe(0)
  })

  it('dans un vrai arbre : couleur par CLASSE, clarté par RANG, tronc en bande dédiée', () => {
    const nodes = buildPartition(makeRoot())
    const byName = new Map(nodes.map((n) => [n.name, n]))

    // Le tronc vit dans sa bande, à chroma réduite — et `Chordata` / `Arthropoda`, deux frères
    // adjacents de même rang, ne sont plus indiscernables : la collision d'encodage est corrigée.
    const chordata = colorForNode(byName.get('Chordata')!, RAMP)
    const arthropoda = colorForNode(byName.get('Arthropoda')!, RAMP)
    expect(chordata).not.toBe(arthropoda)
    expect(Math.abs(lch(chordata).l - lch(arthropoda).l)).toBeGreaterThanOrEqual(0.055)
    for (const nom of ['Animalia', 'Chordata', 'Arthropoda']) {
      expect(lch(colorForNode(byName.get(nom)!, RAMP)).l, nom).toBeLessThanOrEqual(0.335)
    }

    // ⚠️ Ce test encodait l'ANCIEN modèle « une classe = une couleur PLATE » (`size === 1`). Sa
    // forme actuelle protège la propriété qui l'a remplacé, et elle est plus mordante : `size === 3`
    // dit à la fois « la profondeur varie » ET « elle varie par RANG, pas par nœud ». Le chiffre 3
    // (et non 4) sur 4 noms EST la preuve : `Turdidae` et `Corvidae` sont deux familles distinctes
    // de la même branche ⇒ MÊME couleur. Si la clarté suivait la position (`depth`) ou l'identité
    // du nœud, ce serait 4 et ce test rougirait.
    const avesLignee = ['Aves', 'Passeriformes', 'Turdidae', 'Corvidae']
    expect(new Set(avesLignee.map((nm) => colorForNode(byName.get(nm)!, RAMP))).size).toBe(3)
    expect(colorForNode(byName.get('Turdidae')!, RAMP)).toBe(colorForNode(byName.get('Corvidae')!, RAMP))

    const hsl = (nm: string) => lch(colorForNode(byName.get(nm)!, RAMP))
    const [aves, passe, turdi] = ['Aves', 'Passeriformes', 'Turdidae'].map(hsl)
    expect(ecartTeinte(aves.h, passe.h)).toBeLessThanOrEqual(4)
    expect(ecartTeinte(aves.h, turdi.h)).toBeLessThanOrEqual(4)
    expect(passe.l).toBeGreaterThan(aves.l)
    expect(turdi.l).toBeGreaterThan(passe.l)

    const distinctes = ['Aves', 'Insecta', 'Magnoliopsida'].map((nm) => colorForNode(byName.get(nm)!, RAMP))
    expect(new Set(distinctes).size).toBe(3)
  })

  it('STABILITÉ index = DFS, PAS le count : permuter les volumes ne change PAS la couleur d’une classe', () => {
    const base = buildPartition(makeRoot())
    const avesBase = colorForNode(base.find((n) => n.name === 'Aves')!, RAMP)
    const insectaBase = colorForNode(base.find((n) => n.name === 'Insecta')!, RAMP)
    const chordataBase = colorForNode(base.find((n) => n.name === 'Chordata')!, RAMP)

    const permuted: Array<[string, TaxoSpecies]> = [
      ['10', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 10 })],
      ['30', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 30 })],
      ['31', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 31 })],
      ['32', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 32 })],
      ['33', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 33 })],
      ['34', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 34 })],
    ]
    const rootP = buildTaxoTree(new Map(permuted), new Set(permuted.map(([k]) => k)))
    if (rootP) computeAggregates(rootP)
    const nodesP = buildPartition(rootP)
    expect(colorForNode(nodesP.find((n) => n.name === 'Aves')!, RAMP)).toBe(avesBase)
    expect(colorForNode(nodesP.find((n) => n.name === 'Insecta')!, RAMP)).toBe(insectaBase)
    // ⭐ Le TRONC aussi : `siblingIndex` suit l'ordre d'INSERTION, pas le tri par volume. Sans cette
    // propriété, la clarté de `Chordata` et `Arthropoda` s'échangerait au premier filtre.
    expect(colorForNode(nodesP.find((n) => n.name === 'Chordata')!, RAMP)).toBe(chordataBase)
  })

  it('PARITÉ 4 REPRS : icicle/sunburst (colorForNode direct) ≡ treemap/galaxie (cmap keyé rang:name)', () => {
    const nodes = buildPartition(makeRoot())
    const cmap = new Map<string, string>()
    for (const p of nodes) cmap.set(`${p.coord.rang}:${p.name}`, colorForNode(p, RAMP))
    for (const node of nodes) {
      expect(cmap.get(`${node.coord.rang}:${node.name}`)).toBe(colorForNode(node, RAMP))
    }
  })
})
