// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-couronne-labels-1` (AC1, AC2, AC4) : le repli des chaînes d'enfants uniques de la
 * Couronne, testé PUR sur la vue montée (`buildRadialTree`), sans DOM.
 *
 * ⚠️ La fixture `HERPETO` reproduit le TROU de classe des reptiles (`Squamata` pend sous
 * `Chordata`, comme dans TaxRef). La fixture synthétique des représentations
 * (`arbreVivantSynthetique.ts`) donne une classe `Reptilia` à Squamata : elle ne verrait pas le cas.
 */
import { describe, it, expect } from 'vitest'
import { computeAggregates, type TaxonDatum } from '../buildTaxoTree'
import { buildRadialTree, type RadialDatum } from '../radialTreeAdapter'
import { replierChaines, titreCentre } from '../radialChaines'
import { libelleNoeudTaxo } from '../libelleTaxon'
import { radialTreeLayout } from '../radialTreeLayout'
import { colorForNode } from '../partitionLayout'
import { listerAncres } from '../listerAncres'

/** Feuille (famille) portant `n` espèces. */
const feuille = (name: string, n: number): TaxonDatum => ({ name, level: 5, value: n })
const noeud = (name: string, level: number, children: TaxonDatum[], extra: Partial<TaxonDatum> = {}): TaxonDatum => ({
  name,
  level,
  children,
  ...extra,
})
const vivant = (children: TaxonDatum[]): TaxonDatum => {
  const root = noeud('Vivant', 0, children)
  computeAggregates(root)
  return root
}

/** Arbre servi par l'instance herpéto : chaîne au centre (Animalia > Chordata), chaîne en
 *  profondeur (Urodela > Salamandridae), trou de classe (Squamata sous Chordata). */
const herpeto = (urodelaExtra: Partial<TaxonDatum> = {}) =>
  vivant([
    noeud('Animalia', 1, [
      noeud('Chordata', 2, [
        noeud('Amphibia', 3, [
          noeud('Anura', 4, [feuille('Ranidae', 3), feuille('Bufonidae', 2)]),
          noeud('Urodela', 4, [feuille('Salamandridae', 2)], urodelaExtra),
        ]),
        noeud('Squamata', 4, [feuille('Lacertidae', 4), feuille('Colubridae', 2)]),
      ]),
    ]),
  ])

const vue = (root: TaxonDatum, baseLevel = 5) => buildRadialTree(root, { baseLevel, racine: null })
const noms = (n: RadialDatum | undefined) => (n?.children ?? []).map((c) => c.name)
const chaine = (n: RadialDatum | undefined) => (n?.chaine ?? []).map((m) => m.name)
const trouver = (n: RadialDatum, name: string): RadialDatum | undefined => {
  if (n.name === name) return n
  for (const c of n.children ?? []) {
    const r = trouver(c, name)
    if (r) return r
  }
  return undefined
}

describe('replierChaines : AC1, le repli', () => {
  it('herpéto : le centre devient Chordata, Animalia passe dans sa chaîne', () => {
    const r = replierChaines(vue(herpeto()))!
    expect(r.id).toBe('Animalia/Chordata')
    expect(chaine(r)).toEqual(['Animalia'])
    expect(r.chaine![0]).toMatchObject({ id: 'Animalia', level: 1, coord: { kind: 'supra', rang: 'regne', lbNom: 'Animalia' } })
    expect(noms(r)).toEqual(['Amphibia', 'Squamata'])
  })

  it('chaîne en profondeur : Salamandridae est dessinée à la place d’Urodela, avec son propre id', () => {
    const r = replierChaines(vue(herpeto()))!
    const amphibia = trouver(r, 'Amphibia')!
    expect(noms(amphibia)).toEqual(['Anura', 'Salamandridae'])
    const salam = trouver(r, 'Salamandridae')!
    expect(salam.id).toBe('Animalia/Chordata/Amphibia/Urodela/Salamandridae')
    expect(salam.level).toBe(5)
    expect(chaine(salam)).toEqual(['Urodela'])
    expect(trouver(r, 'Urodela')).toBeUndefined()
  })

  it('chaîne de plusieurs maillons sous une racine qui se ramifie : un seul nœud dessiné, maillons dans l’ordre', () => {
    const root = vivant([
      noeud('Animalia', 1, [noeud('Chordata', 2, [noeud('Aves', 3, [noeud('Passeriformes', 4, [feuille('Turdidae', 2), feuille('Paridae', 1)]), noeud('Accipitriformes', 4, [feuille('Accipitridae', 1), feuille('Pandionidae', 1)])])])]),
      noeud('Fungi', 1, [noeud('Basidiomycota', 2, [noeud('Agaricomycetes', 3, [noeud('Agaricales', 4, [feuille('Amanitaceae', 1)]), noeud('Boletales', 4, [feuille('Boletaceae', 1)])])])]),
    ])
    const r = replierChaines(vue(root))!
    // Deux règnes : `Vivant` reste la racine, muette.
    expect(r.id).toBe('')
    expect(noms(r)).toEqual(['Aves', 'Agaricomycetes'])
    expect(chaine(trouver(r, 'Aves'))).toEqual(['Animalia', 'Chordata'])
    expect(chaine(trouver(r, 'Agaricomycetes'))).toEqual(['Fungi', 'Basidiomycota'])
    // Les ordres à famille unique se replient aussi.
    expect(noms(trouver(r, 'Agaricomycetes'))).toEqual(['Amanitaceae', 'Boletaceae'])
    expect(chaine(trouver(r, 'Amanitaceae'))).toEqual(['Agaricales'])
  })

  it('arbre entier réduit à une chaîne : la feuille au centre, aucun anneau, aucun throw', () => {
    const root = vivant([noeud('Animalia', 1, [noeud('Chordata', 2, [noeud('Aves', 3, [noeud('Passeriformes', 4, [feuille('Turdidae', 2)])])])])])
    const r = replierChaines(vue(root))!
    expect(r.name).toBe('Turdidae')
    expect(chaine(r)).toEqual(['Animalia', 'Chordata', 'Aves', 'Passeriformes'])
    expect(r.children).toBeUndefined()
    const layout = radialTreeLayout(r, 200)
    expect(layout.nodes).toHaveLength(1)
    expect(layout.links).toHaveLength(0)
  })

  it('arbre sans chaîne : la sortie EST l’entrée (mêmes objets, mémos préservées)', () => {
    const root = vivant([
      noeud('Animalia', 1, [noeud('Chordata', 2, [feuille('A', 1), feuille('B', 1)]), noeud('Arthropoda', 2, [feuille('C', 1), feuille('D', 1)])]),
      noeud('Plantae', 1, [noeud('Tracheophyta', 2, [feuille('E', 1), feuille('F', 1)]), noeud('Bryophyta', 2, [feuille('G', 1), feuille('H', 1)])]),
    ])
    const v = vue(root)
    expect(replierChaines(v)).toBe(v)
  })

  it('`null` rend `null`', () => {
    expect(replierChaines(null)).toBeNull()
  })
})

describe('replierChaines : AC2, les gardes', () => {
  it('un maillon qui porte des espèces propres n’est PAS replié (INV-008)', () => {
    const root = herpeto({ ownValue: 2 })
    const r = replierChaines(vue(root))!
    const urodela = trouver(r, 'Urodela')!
    expect(urodela).toBeDefined()
    expect(noms(urodela)).toEqual(['Salamandridae'])
    expect(urodela.chaine).toBeUndefined()
  })

  it('un maillon dont un seul enfant est monté mais qui en a d’autres cachés n’est PAS replié', () => {
    // À `baseLevel = 3`, Squamata (ordre, level 4) n'est pas monté : Chordata n'a qu'un enfant
    // DESSINÉ (Amphibia) mais deux au catalogue.
    const v = vue(herpeto(), 3)!
    const chordataMonte = trouver(v, 'Chordata')!
    expect(chordataMonte.hasHiddenChildren).toBe(true)
    const r = replierChaines(v)!
    expect(r.id).toBe('Animalia/Chordata')
    expect(noms(r)).toEqual(['Amphibia'])
  })

  it('un bucket `isUnknown` n’est jamais replié', () => {
    const root = vivant([
      noeud('Animalia', 1, [noeud('Inconnu', 2, [noeud('Clitellata', 3, [feuille('X', 1), feuille('Y', 1)])], { isUnknown: true })]),
      noeud('Plantae', 1, [feuille('Z', 1), feuille('W', 1)]),
    ])
    const r = replierChaines(vue(root))!
    const inconnu = trouver(r, 'Inconnu')!
    expect(inconnu.isUnknown).toBe(true)
    expect(chaine(inconnu)).toEqual(['Animalia'])
    expect(noms(inconnu)).toEqual(['Clitellata'])
  })

  it('la racine d’une vue zoomée n’est jamais absorbée, même avec un seul enfant', () => {
    const v = buildRadialTree(herpeto(), { baseLevel: 5, racine: { path: 'Animalia', level: 5 } })!
    expect(v.id).toBe('Animalia')
    const r = replierChaines(v)!
    expect(r.id).toBe('Animalia')
    expect(r.chaine).toBeUndefined()
    expect(noms(r)).toEqual(['Chordata'])
  })

  it('le nœud dessiné garde sa valeur et ses champs de couleur', () => {
    const v = vue(herpeto())!
    const avant = trouver(v, 'Salamandridae')!
    const apres = trouver(replierChaines(v)!, 'Salamandridae')!
    expect(apres.value).toBe(avant.value)
    expect(apres.classeIndex).toBe(avant.classeIndex)
    expect(apres.siblingIndex).toBe(avant.siblingIndex)
    expect(apres.niveauAncre).toBe(avant.niveauAncre)
    expect(apres.coord).toEqual(avant.coord)
  })
})

describe('titreCentre : AC6, le titre horizontal du centre', () => {
  it('herpéto : « Chordés » en titre, « Animaux » en surtitre (noms affichables, jamais le latin brut)', () => {
    expect(titreCentre(replierChaines(vue(herpeto())))).toEqual({
      titre: libelleNoeudTaxo('Chordata', 'phylum', false),
      surtitre: [libelleNoeudTaxo('Animalia', 'regne', false)],
    })
    expect(libelleNoeudTaxo('Chordata', 'phylum', false)).toBe('Chordés')
  })

  it('vue multi-règne : `Vivant` au centre, aucun titre', () => {
    const root = vivant([noeud('Animalia', 1, [feuille('A', 1), feuille('B', 1)]), noeud('Plantae', 1, [feuille('C', 1), feuille('D', 1)])])
    expect(titreCentre(replierChaines(vue(root)))).toBeNull()
  })

  it('vue zoomée sans chaîne : le taxon centré en titre, sans surtitre', () => {
    const v = buildRadialTree(herpeto(), { baseLevel: 5, racine: { path: 'Animalia/Chordata/Squamata', level: 5 } })
    expect(titreCentre(replierChaines(v))).toEqual({ titre: 'Squamates', surtitre: [] })
  })

  it('surtitre plafonné à deux lignes : les deux maillons les plus proches, « … » devant', () => {
    const root = vivant([noeud('Animalia', 1, [noeud('Chordata', 2, [noeud('Aves', 3, [noeud('Passeriformes', 4, [feuille('Turdidae', 1), feuille('Paridae', 1)])])])])])
    const t = titreCentre(replierChaines(vue(root)))!
    expect(t.titre).toBe(libelleNoeudTaxo('Passeriformes', 'ordre', false))
    expect(t.surtitre).toEqual([`… ${libelleNoeudTaxo('Chordata', 'phylum', false)}`, libelleNoeudTaxo('Aves', 'classe', false)])
  })

  it('`null` rend `null`', () => {
    expect(titreCentre(null)).toBeNull()
  })
})

describe('replierChaines : AC3, aucune couleur ne bouge', () => {
  const RAMP = ['#1b9e77', '#d95f02', '#7570b3', '#e7298a', '#66a61e', '#e6ab02', '#a6761d']
  const parId = (n: RadialDatum, m = new Map<string, RadialDatum>()) => {
    m.set(n.id, n)
    n.children?.forEach((c) => parId(c, m))
    return m
  }

  it('chaque nœud dessiné a la couleur de son nœud d’origine, aux trois rôles', () => {
    const v = vue(herpeto())!
    const origine = parId(v)
    const replie = parId(replierChaines(v)!)
    expect(replie.size).toBeLessThan(origine.size)
    for (const [id, n] of replie) {
      for (const role of ['fill', 'node', 'link'] as const) {
        expect(colorForNode(n, RAMP, role)).toBe(colorForNode(origine.get(id)!, RAMP, role))
      }
    }
  })

  it('les ancres listées ne dépendent pas du repli (elles lisent l’arbre agrégé)', () => {
    const root = herpeto()
    const avant = listerAncres(root)
    replierChaines(vue(root))
    expect(listerAncres(root)).toEqual(avant)
    expect(avant.map((a) => a.nom)).toEqual(['Amphibia', 'Squamata'])
  })
})

describe('buildRadialTree : AC4, la part propre est recopiée', () => {
  it('`ownValue` passe de `TaxonDatum` à `RadialDatum`', () => {
    const v = vue(herpeto({ ownValue: 2 }))!
    expect(trouver(v, 'Urodela')!.ownValue).toBe(2)
    expect(trouver(v, 'Anura')!.ownValue).toBeUndefined()
  })

  it('la part propre pèse dans le partage angulaire de la Couronne', () => {
    const sansPart = radialTreeLayout(vue(herpeto())!, 100)
    const avecPart = radialTreeLayout(vue(herpeto({ ownValue: 5 }))!, 100)
    const angle = (l: typeof sansPart, name: string) => l.nodes.find((n) => n.data.name === name)!.angle
    // Urodela porte 5 espèces propres : sa branche passe devant Anura dans le tri par valeur
    // (`valeurPropre` + somme), donc les angles changent. Sans `ownValue`, elle pèserait 2.
    expect(angle(avecPart, 'Urodela')).not.toBeCloseTo(angle(sansPart, 'Urodela'), 6)
  })
})

/**
 * Story `backlog-couronne-labels-3` (AC1, D3-1) : la fratrie se lit sur la vue REPLIÉE, celle que la
 * Couronne dessine. Un nœud replié porte le `level` du nœud dessiné : c'est lui qu'on compare.
 */
describe('replierChaines : la fratrie mixte est marquée après repli (couronne-labels-3)', () => {
  /** Herpéto sans chaîne sous Amphibia : ses deux ordres ont chacun deux familles. */
  const herpetoOrdresPleins = () =>
    vivant([
      noeud('Animalia', 1, [
        noeud('Chordata', 2, [
          noeud('Amphibia', 3, [
            noeud('Anura', 4, [feuille('Ranidae', 3), feuille('Bufonidae', 2)]),
            noeud('Urodela', 4, [feuille('Salamandridae', 2), feuille('Plethodontidae', 1)]),
          ]),
          noeud('Squamata', 4, [feuille('Lacertidae', 4), feuille('Colubridae', 2)]),
        ]),
      ]),
    ])
  const mixtes = (n: RadialDatum): string[] => [
    ...(n.fratrieMixte ? [n.name] : []),
    ...(n.children ?? []).flatMap(mixtes),
  ]

  it('centre Chordata : Amphibia (classe) et Squamata (ordre) sont marqués, rien d’autre', () => {
    const r = replierChaines(vue(herpetoOrdresPleins()))!
    expect(r.id).toBe('Animalia/Chordata')
    expect(mixtes(r).sort()).toEqual(['Amphibia', 'Squamata'])
  })

  it('le centre n’a pas de fratrie : jamais marqué', () => {
    const r = replierChaines(vue(herpetoOrdresPleins()))!
    expect(r.fratrieMixte).toBeUndefined()
  })

  it('chaîne en profondeur : Salamandridae (famille, repliée) est comparée à Anura (ordre) avec SON level', () => {
    const r = replierChaines(vue(herpeto()))!
    const amphibia = trouver(r, 'Amphibia')!
    expect(noms(amphibia)).toEqual(['Anura', 'Salamandridae'])
    expect(trouver(r, 'Anura')!.fratrieMixte).toBe(true)
    expect(trouver(r, 'Salamandridae')!.fratrieMixte).toBe(true)
  })

  it('le repli peut rendre une fratrie HOMOGÈNE : Amphibia > Anura replié au rang ordre, frère de Squamata', () => {
    const root = vivant([
      noeud('Animalia', 1, [
        noeud('Chordata', 2, [
          noeud('Amphibia', 3, [noeud('Anura', 4, [feuille('Ranidae', 3), feuille('Bufonidae', 2)])]),
          noeud('Squamata', 4, [feuille('Lacertidae', 4), feuille('Colubridae', 2)]),
        ]),
      ]),
    ])
    const r = replierChaines(vue(root))!
    expect(noms(r)).toEqual(['Anura', 'Squamata'])
    expect(mixtes(r)).toEqual([])
  })

  it('aucune chaîne mais une fratrie mixte : l’entrée n’est jamais mutée', () => {
    const v = vue(herpetoOrdresPleins())!
    const avant = JSON.stringify(v)
    replierChaines(v)
    expect(JSON.stringify(v)).toBe(avant)
    expect(mixtes(v)).toEqual([])
  })
})
