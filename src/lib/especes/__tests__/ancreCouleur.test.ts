// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-2` (D2-1 à D2-3) : **chaque grande branche a sa couleur, même sans
 * classe dans TaxRef.**
 *
 * TaxRef v18 ne donne aucune classe aux 1 032 reptiles valides (Reptilia est paraphylétique) : sous
 * `Chordata`, l'ordre `Squamata` est le FRÈRE de la classe `Amphibia`. Avant cette story,
 * `buildClasseIndex` ne reconnaissait une branche colorée qu'au niveau classe : Squamata et toute sa
 * descendance tombaient au brun du tronc (capture du 2026-10-26, `#463200`).
 *
 * L'**ancre** est le premier nœud de `level ≥ CLASSE_LEVEL` sur le chemin depuis la racine. Les
 * classes sont indexées d'abord (0..N−1, exactement comme avant), les ancres sans classe ensuite
 * (N..N+M−1) : aucune classe réelle ne change de couleur.
 *
 * ⚠️ La fixture synthétique `representations/__tests__/fixtures/arbreVivantSynthetique.ts` donne une
 * classe `Reptilia` à Squamata et ne reproduit PAS le défaut : elle ne sert pas ici.
 */
import { describe, it, expect } from 'vitest'
import type { TaxonDatum } from '../buildTaxoTree'
import { arbre, HERPETO, sp } from './fixtures/arbresAncres'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'
import {
  buildAncres,
  buildClasseIndex,
  buildPartition,
  colorForNode,
  CLASSE_LEVEL,
} from '../partitionLayout'
import { buildTreemap } from '../treemapLayout'
import { buildRadialTree, type RadialDatum } from '../radialTreeAdapter'
import { arbreDeSource, racineImplicite } from '../arbreFiltre'

/**
 * **L'algorithme d'avant la story, recopié tel quel** (commit `d8f84ce0`, une seule marche) : la
 * référence de la propriété de non-régression. Il ne doit JAMAIS être importé du code.
 */
function ancienBuildClasseIndex(root: TaxonDatum): Map<TaxonDatum, number> {
  const classeOf = new Map<TaxonDatum, number>()
  let counter = 0
  const walk = (node: TaxonDatum, depth: number, current: number) => {
    const level = node.level ?? depth
    let idx = current
    if (level === CLASSE_LEVEL) idx = node.indexClasse ?? counter++
    classeOf.set(node, level < CLASSE_LEVEL ? -1 : idx)
    node.children?.forEach((c) => walk(c, depth + 1, idx))
  }
  walk(root, 0, -1)
  return classeOf
}

/** Tous les nœuds de l'arbre, en pré-ordre. */
function tous(root: TaxonDatum): TaxonDatum[] {
  const out: TaxonDatum[] = []
  const walk = (n: TaxonDatum) => {
    out.push(n)
    n.children?.forEach(walk)
  }
  walk(root)
  return out
}

/** Premier nœud (pré-ordre) de ce rang et de ce nom. */
function noeud(root: TaxonDatum, level: number, name: string): TaxonDatum {
  const n = tous(root).find((d) => d.level === level && d.name === name)
  if (!n) throw new Error(`${level}:${name} absent de la fixture`)
  return n
}

// ── Fixtures ────────────────────────────────────────────────────────────────

// `HERPETO` vit dans `fixtures/arbresAncres.ts`, partagée avec la story 4.

/** Herpéto sans les reptiles : l'index d'Amphibia de référence. */
const HERPETO_SANS_REPTILES = HERPETO.filter(([, s]) => s.classe === 'Amphibia')

/**
 * Comme une base réelle : des classes réelles, et les trois ancres sans classe mesurées en base le
 * 2026-10-26 (Chelonii et Squamata sous Chordata, Tricladida sous Platyhelminthes).
 */
const BASE_REELLE_LIKE: Array<[string, TaxoSpecies]> = [
  ['10', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 10 })],
  ['11', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Chelonii', famille: 'Emydidae', cdRefSp: 11 })],
  ['12', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Chiroptera', famille: 'Vespertilionidae', cdRefSp: 12 })],
  ['13', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Lacertidae', cdRefSp: 13 })],
  ['14', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 14 })],
  ['15', sp({ regne: 'Animalia', phylum: 'Platyhelminthes', ordre: 'Tricladida', famille: 'Planariidae', cdRefSp: 15 })],
  ['16', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Fabales', famille: 'Fabaceae', cdRefSp: 16 })],
]

const RAMP = ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513']

// ── AC1 ─────────────────────────────────────────────────────────────────────

describe('AC1 : Squamata a une couleur de la rampe', () => {
  it('Squamata a un classeIndex ≥ 0, Amphibia garde le sien, aucun nœud de niveau ≥ 3 au tronc', () => {
    const nodes = buildPartition(arbre(HERPETO))
    const squamata = nodes.find((n) => n.name === 'Squamata')!
    expect(squamata.classeIndex).toBeGreaterThanOrEqual(0)

    const amphibiaAvant = buildPartition(arbre(HERPETO_SANS_REPTILES)).find((n) => n.name === 'Amphibia')!
    expect(nodes.find((n) => n.name === 'Amphibia')!.classeIndex).toBe(amphibiaAvant.classeIndex)
    expect(squamata.classeIndex).not.toBe(amphibiaAvant.classeIndex)

    expect(nodes.filter((n) => n.level >= CLASSE_LEVEL && n.classeIndex < 0)).toEqual([])
  })

  it('les familles de Squamata héritent de son index', () => {
    const nodes = buildPartition(arbre(HERPETO))
    const idx = nodes.find((n) => n.name === 'Squamata')!.classeIndex
    expect(nodes.find((n) => n.name === 'Lacertidae')!.classeIndex).toBe(idx)
    expect(nodes.find((n) => n.name === 'Colubridae')!.classeIndex).toBe(idx)
  })
})

// ── AC2 ─────────────────────────────────────────────────────────────────────

describe('AC2 : aucune classe réelle ne change de couleur', () => {
  it('PROPRIÉTÉ : sur un arbre à lignées complètes, le résultat est exactement l’ancien', () => {
    const root = arbre(BASE_REELLE_LIKE.filter(([, s]) => s.classe !== ''))
    const nouveau = buildClasseIndex(root)
    const ancien = ancienBuildClasseIndex(root)
    for (const n of tous(root)) expect(nouveau.get(n), `${n.level}:${n.name}`).toBe(ancien.get(n))
  })

  it('comme une base réelle : les classes gardent leur index d’avant, les ancres valent N, N+1, N+2', () => {
    const root = arbre(BASE_REELLE_LIKE)
    const nouveau = buildClasseIndex(root)
    const ancien = ancienBuildClasseIndex(root)
    const classes = tous(root).filter((n) => n.level === CLASSE_LEVEL)
    for (const c of classes) expect(nouveau.get(c), c.name).toBe(ancien.get(c))

    const N = classes.length
    // Ordre DFS d'insertion : Chelonii (Chordata) puis Squamata (Chordata) puis Tricladida.
    expect(nouveau.get(noeud(root, 4, 'Chelonii'))).toBe(N)
    expect(nouveau.get(noeud(root, 4, 'Squamata'))).toBe(N + 1)
    expect(nouveau.get(noeud(root, 4, 'Tricladida'))).toBe(N + 2)
  })
})

// ── AC3 ─────────────────────────────────────────────────────────────────────

describe('AC3 : les trous de TaxRef', () => {
  it('reptiles : Squamata et Chelonii sont deux ancres distinctes', () => {
    const root = arbre([
      ['1', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Lacertidae', cdRefSp: 1 })],
      ['2', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Chelonii', famille: 'Emydidae', cdRefSp: 2 })],
    ])
    const idx = buildClasseIndex(root)
    const a = idx.get(noeud(root, 4, 'Squamata'))!
    const b = idx.get(noeud(root, 4, 'Chelonii'))!
    expect(a).toBeGreaterThanOrEqual(0)
    expect(b).toBeGreaterThanOrEqual(0)
    expect(a).not.toBe(b)
  })

  it('Fungi : phylum > ordre (sans classe) > famille ⇒ l’ordre est l’ancre, la famille hérite', () => {
    const root = arbre([
      ['1', sp({ regne: 'Fungi', phylum: 'Basidiomycota', ordre: 'Agaricales', famille: 'Amanitaceae', cdRefSp: 1 })],
    ])
    const { classeOf, niveauAncreOf } = buildAncres(root)
    const ordre = noeud(root, 4, 'Agaricales')
    const famille = noeud(root, 5, 'Amanitaceae')
    expect(classeOf.get(ordre)).toBe(0)
    expect(classeOf.get(famille)).toBe(0)
    expect(niveauAncreOf.get(ordre)).toBe(4)
    expect(niveauAncreOf.get(famille)).toBe(4)
    expect(classeOf.get(noeud(root, 2, 'Basidiomycota'))).toBe(-1)
  })

  it('Plantae : règne > classe (sans phylum) ⇒ classe normale, le règne reste au tronc', () => {
    const root = arbre([
      ['1', sp({ regne: 'Plantae', classe: 'Equisetopsida', ordre: 'Rosales', famille: 'Rosaceae', cdRefSp: 1 })],
    ])
    const { classeOf, niveauAncreOf } = buildAncres(root)
    const classe = noeud(root, 3, 'Equisetopsida')
    expect(classeOf.get(classe)).toBe(0)
    // Ancre au niveau classe : rien de posé, le palier se compte depuis CLASSE_LEVEL comme avant.
    expect(niveauAncreOf.has(classe)).toBe(false)
    expect(classeOf.get(noeud(root, 1, 'Plantae'))).toBe(-1)
  })

  it('un taxon arrêté au phylum reste au tronc (légitime)', () => {
    const root = arbre([['1', sp({ regne: 'Animalia', phylum: 'Porifera', cdRefSp: 1 })]])
    expect(buildClasseIndex(root).get(noeud(root, 2, 'Porifera'))).toBe(-1)
  })

  it('même `ordre:X` sous une classe et hors classe : deux nœuds, deux index, aucune collision', () => {
    const root = arbre([
      ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'X', famille: 'F1', cdRefSp: 1 })],
      ['2', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'X', famille: 'F2', cdRefSp: 2 })],
    ])
    const idx = buildClasseIndex(root)
    const x = tous(root).filter((n) => n.level === 4 && n.name === 'X')
    expect(x).toHaveLength(2)
    expect(x.map((n) => idx.get(n))).toEqual([0, 1])
    const parts = buildPartition(root).filter((n) => n.name === 'X')
    expect(parts.map((n) => n.classeIndex).sort()).toEqual([0, 1])
  })
})

// ── AC4 ─────────────────────────────────────────────────────────────────────

describe('AC4 : stabilité sous filtre et parité des trois constructeurs', () => {
  const source = (selection: string[]) => ({
    speciesData: new Map(HERPETO),
    observedCdRefs: new Set(HERPETO.map(([k]) => k)),
    cdRefByNode: new Map<string, number>(),
    filtrage: { selection: new Set(selection), mode: 'retirer' as const },
  })
  const complet = buildPartition(arbre(HERPETO))
  const couleurComplete = (name: string) => colorForNode(complet.find((n) => n.name === name)!, RAMP)

  it('mode retirer : élaguer Amphibia laisse Squamata à son index (`figerIndexDeTeinte` fige les ancres)', () => {
    const elague = buildPartition(arbreDeSource(source(['3', '4'])))
    expect(elague.some((n) => n.name === 'Amphibia')).toBe(false)
    const squamata = elague.find((n) => n.name === 'Squamata')!
    expect(squamata.classeIndex).toBe(complet.find((n) => n.name === 'Squamata')!.classeIndex)
    expect(colorForNode(squamata, RAMP)).toBe(couleurComplete('Squamata'))
  })

  it('Mosaïque en mode retirer (sous-arbre de la racine implicite) : mêmes couleurs que l’arbre complet', () => {
    const root = arbreDeSource(source(['3', '4']))
    const dessin = racineImplicite(root)?.at(-1) ?? root
    // La racine implicite descend jusqu'à Squamata (premier nœud qui se ramifie).
    expect(dessin?.name).toBe('Squamata')
    const rects = buildTreemap(dessin, { width: 800, height: 600 })
    for (const nom of ['Lacertidae', 'Colubridae']) {
      expect(colorForNode(rects.find((r) => r.name === nom)!, RAMP), nom).toBe(couleurComplete(nom))
    }
  })

  it('drill sur Squamata : couleur des familles inchangée', () => {
    const drill = buildPartition(arbre(HERPETO), { rootId: 'ordre:Squamata' })
    for (const nom of ['Lacertidae', 'Colubridae']) {
      expect(colorForNode(drill.find((n) => n.name === nom)!, RAMP), nom).toBe(couleurComplete(nom))
    }
  })

  it('parité : buildTreemap et buildRadialTree rendent les index et niveaux d’ancre de buildPartition', () => {
    const root = arbre(BASE_REELLE_LIKE)
    const cle = (n: { level: number; name: string; classeIndex: number; niveauAncre?: number }) =>
      `${n.level}:${n.name}:${n.classeIndex}:${n.niveauAncre ?? '-'}`
    const partition = buildPartition(root).map(cle).sort()
    const treemap = buildTreemap(root, { width: 800, height: 600 }).map(cle).sort()
    const radial: string[] = []
    const plat = (d: RadialDatum) => {
      if (d.id !== '') radial.push(cle(d))
      d.children?.forEach(plat)
    }
    plat(buildRadialTree(root, { baseLevel: 5, racine: null })!)
    expect(treemap).toEqual(partition)
    expect(radial.sort()).toEqual(partition)
  })
})

// ── AC5 ─────────────────────────────────────────────────────────────────────

describe('AC5 : le palier de clarté se compte depuis l’ancre', () => {
  const nodes = buildPartition(arbre(HERPETO))
  const get = (name: string) => nodes.find((n) => n.name === name)!

  it('Squamata est peint comme une classe de même index ; Lacertidae au palier 1', () => {
    const squamata = get('Squamata')
    expect(squamata.niveauAncre).toBe(4)
    expect(colorForNode(squamata, RAMP)).toBe(
      colorForNode({ level: CLASSE_LEVEL, classeIndex: squamata.classeIndex, siblingIndex: 0 }, RAMP),
    )
    expect(colorForNode(get('Lacertidae'), RAMP)).toBe(
      colorForNode({ level: CLASSE_LEVEL + 1, classeIndex: squamata.classeIndex, siblingIndex: 0 }, RAMP),
    )
  })

  it('branche complète : `niveauAncre` ABSENT, rendu identique à l’octet près', () => {
    for (const nom of ['Amphibia', 'Anura', 'Ranidae', 'Animalia', 'Chordata']) {
      const n = get(nom)
      expect('niveauAncre' in n, nom).toBe(false)
      expect(colorForNode(n, RAMP)).toBe(
        colorForNode({ level: n.level, classeIndex: n.classeIndex, siblingIndex: n.siblingIndex }, RAMP),
      )
    }
  })
})

// ── AC9 ─────────────────────────────────────────────────────────────────────

describe('AC9 : aucun nœud inventé', () => {
  it('ni « Reptiles » ni « Reptilia » dans l’arbre, et pas un nœud de plus', () => {
    const root = arbre(HERPETO)
    expect(tous(root).some((n) => /^Reptil/.test(n.name))).toBe(false)
    const avec = buildPartition(root)
    expect(avec.some((n) => /^Reptil/.test(n.name))).toBe(false)
    // Animalia, Chordata, Amphibia, Anura, Ranidae, Urodela, Salamandridae, Squamata, Lacertidae, Colubridae.
    expect(avec).toHaveLength(10)
  })
})
