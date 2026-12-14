// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T2) — l'adapter du radial tree : **identité stable** et **montage de la vue**.
 *
 * Le test central de ce fichier est celui de l'homonymie. `buildTaxoTree` produit un bucket
 * `'Inconnu'` à CHAQUE niveau : un id nominal collerait `Animalia/Inconnu` et `Plantae/Inconnu` sur
 * la même clé, et déplier l'un ouvrirait l'autre — dans l'URL comme à l'écran. C'est la raison
 * d'être du chemin, et c'est ce que la story 26-10 (abandonnée) aurait dû réparer après coup.
 */
import { describe, it, expect } from 'vitest'
import type { TaxonDatum } from '../buildTaxoTree'
import { buildRadialTree, cheminDepuisCoord, flattenRadial, findByPath, type RadialDatum } from '../radialTreeAdapter'
import { buildPartition } from '../partitionLayout'

/** Arbre à homonymes multi-niveaux : `Inconnu` apparaît sous DEUX règnes ET à deux rangs.
 *
 *  ⚠️ Les buckets portent `isUnknown: true` depuis `backlog-arbre-inconnu-libelle-honnete`
 *  (AC0/D3) : le marquage est ÉMIS par `buildTaxoTree`, il n'est plus déduit du nom. Une
 *  fixture qui l'omettrait testerait un nœud que la production ne produit jamais — et le
 *  verrou d'homonymie ci-dessous resterait vert en ne prouvant plus rien sur le bucket. */
const HOMONYMES: TaxonDatum = {
  name: 'Vivant',
  level: 0,
  children: [
    {
      name: 'Animalia',
      level: 1,
      children: [
        {
          name: 'Inconnu',
          level: 2,
          isUnknown: true,
          children: [{ name: 'Inconnu', level: 3, isUnknown: true, children: [{ name: 'Xa', level: 4, value: 5 }] }],
        },
      ],
    },
    {
      name: 'Plantae',
      level: 1,
      children: [
        {
          name: 'Inconnu',
          level: 2,
          isUnknown: true,
          children: [{ name: 'Inconnu', level: 3, isUnknown: true, children: [{ name: 'Xb', level: 4, value: 7 }] }],
        },
      ],
    },
  ],
}

/** Arbre à 6 rangs (jusqu'à l'ESPÈCE, level 6) — la profondeur que le dépliage atteint. */
const PROFOND: TaxonDatum = {
  name: 'Vivant',
  level: 0,
  children: [
    {
      name: 'Animalia',
      level: 1,
      children: [
        {
          name: 'Chordata',
          level: 2,
          children: [
            {
              name: 'Aves',
              level: 3,
              children: [
                {
                  name: 'Passeriformes',
                  level: 4,
                  children: [
                    {
                      name: 'Turdidae',
                      level: 5,
                      value: 2,
                      children: [
                        { name: 'Turdus merula', level: 6, value: 1 },
                        { name: 'Turdus philomelos', level: 6, value: 1 },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
}

const idsOf = (root: RadialDatum | null) => flattenRadial(root).map((n) => n.id)

describe('buildRadialTree : identité par CHEMIN (D9)', () => {
  it('la racine `Vivant` porte l’id VIDE, jamais `Vivant` (elle n’est pas un taxon)', () => {
    const t = buildRadialTree(PROFOND, { baseLevel: 1, racine: null })!
    expect(t.id).toBe('')
    expect(t.name).toBe('Vivant')
    // Un chemin `Vivant` ne doit jamais pouvoir désigner quoi que ce soit.
    expect(findByPath(t, 'Vivant')).toBeNull()
  })

  it('l’id est le chemin taxonomique complet depuis le RÈGNE', () => {
    const t = buildRadialTree(PROFOND, { baseLevel: 6, racine: null })
    expect(idsOf(t)).toContain('Animalia/Chordata/Aves/Passeriformes')
    expect(idsOf(t)).toContain('Animalia/Chordata/Aves/Passeriformes/Turdidae/Turdus merula')
  })

  it('⭐ HOMONYMIE : deux buckets « Inconnu » de règnes différents ont des ids DISTINCTS', () => {
    const t = buildRadialTree(HOMONYMES, { baseLevel: 4, racine: null })
    const ids = idsOf(t)
    expect(ids).toContain('Animalia/Inconnu')
    expect(ids).toContain('Plantae/Inconnu')
    expect(ids).toContain('Animalia/Inconnu/Inconnu')
    expect(ids).toContain('Plantae/Inconnu/Inconnu')
    // Aucun doublon d'id sur TOUT l'arbre : la propriété qui rend le chemin de la racine de vue non ambigu.
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('⭐ STABILITÉ : l’id d’un nœud NE BOUGE PAS quand la profondeur montée change', () => {
    // C'est le défaut exact de `galaxieAdapter` (`${lbNom}|${compteur DFS}`) : son compteur dépend
    // du nombre de nœuds montés, donc l'identité change au dépliage.
    const court = buildRadialTree(PROFOND, { baseLevel: 3, racine: null })
    const long = buildRadialTree(PROFOND, { baseLevel: 6, racine: null })
    const communs = idsOf(court)
    expect(communs).toEqual(['', 'Animalia', 'Animalia/Chordata', 'Animalia/Chordata/Aves'])
    for (const id of communs) expect(idsOf(long)).toContain(id)
  })

  it('le bucket « Inconnu » est marqué (non filtrable côté rendu, miroir strict de la table)', () => {
    const t = buildRadialTree(HOMONYMES, { baseLevel: 3, racine: null })
    const inconnus = flattenRadial(t).filter((n) => n.isUnknown)
    expect(inconnus.length).toBe(4) // 2 phylums + 2 classes
    expect(flattenRadial(t).find((n) => n.id === 'Animalia')!.isUnknown).toBe(false)
  })

  it('`coord` est nulle pour la racine ET pour l’espèce (rangs hors 1..5, non cross-filtrables)', () => {
    const t = buildRadialTree(PROFOND, { baseLevel: 6, racine: null })!
    expect(t.coord).toBeNull()
    const espece = flattenRadial(t).find((n) => n.level === 6)!
    expect(espece.coord).toBeNull()
    const famille = flattenRadial(t).find((n) => n.level === 5)!
    expect(famille.coord).toEqual({ kind: 'supra', rang: 'famille', lbNom: 'Turdidae' })
  })
})

describe('buildRadialTree : montage de la vue globale', () => {
  it('`baseLevel` borne la profondeur montée', () => {
    expect(idsOf(buildRadialTree(PROFOND, { baseLevel: 3, racine: null }))).toHaveLength(4)
    expect(idsOf(buildRadialTree(PROFOND, { baseLevel: 5, racine: null }))).toHaveLength(6)
  })

  it('`hasHiddenChildren` signale une frange tronquée (affordance AC-R11)', () => {
    const t = buildRadialTree(PROFOND, { baseLevel: 3, racine: null })
    const aves = flattenRadial(t).find((n) => n.name === 'Aves')!
    expect(aves.hasHiddenChildren).toBe(true)
    const complet = buildRadialTree(PROFOND, { baseLevel: 6, racine: null })
    expect(flattenRadial(complet).find((n) => n.name === 'Aves')!.hasHiddenChildren).toBe(false)
  })

  it('`subtreeSize` compte le catalogue COMPLET, pas la vue montée', () => {
    // Aves : 1 ordre + 1 famille + 2 espèces = 4 descendants, même monté au rang Classe.
    const t = buildRadialTree(PROFOND, { baseLevel: 3, racine: null })
    expect(flattenRadial(t).find((n) => n.name === 'Aves')!.subtreeSize).toBe(4)
  })

  it('catalogue vide → `null`, jamais un throw', () => {
    expect(buildRadialTree(null, { baseLevel: 5, racine: null })).toBeNull()
    expect(flattenRadial(null)).toEqual([])
    expect(findByPath(null, 'Animalia')).toBeNull()
  })
})

/**
 * Story `backlog-especes-vue-derivee-du-filtre-2` (C1) : la Couronne ne déplie plus une branche
 * au milieu d'un squelette (option B, abrogée), elle se RE-ROOTE : le sous-arbre seul, sa racine
 * au centre. Ce que ces cas verrouillent, c'est que le re-root ne change NI l'identité des nœuds
 * (la transition et les clés React en dépendent) NI leur couleur (Oiseaux garde sa teinte une
 * fois centré).
 */
describe('buildRadialTree : vue ZOOMÉE (`racine`)', () => {
  const ARBRE: TaxonDatum = {
    name: 'Vivant',
    level: 0,
    children: [
      {
        name: 'Animalia',
        level: 1,
        children: [
          {
            name: 'Chordata',
            level: 2,
            children: [
              { name: 'Aves', level: 3, children: [{ name: 'Passeriformes', level: 4, value: 3 }] },
              { name: 'Mammalia', level: 3, children: [{ name: 'Carnivora', level: 4, value: 2 }] },
            ],
          },
          { name: 'Arthropoda', level: 2, children: [{ name: 'Insecta', level: 3, value: 9 }] },
        ],
      },
    ],
  }

  it('⭐ la racine de la vue est le taxon, avec son id COMPLET ; rien hors de son sous-arbre', () => {
    const t = buildRadialTree(ARBRE, { baseLevel: 1, racine: { path: 'Animalia/Chordata', level: 6 } })!
    expect(t.id).toBe('Animalia/Chordata')
    expect(t.coord).toEqual({ kind: 'supra', rang: 'phylum', lbNom: 'Chordata' })
    expect(idsOf(t)).toEqual([
      'Animalia/Chordata',
      'Animalia/Chordata/Aves',
      'Animalia/Chordata/Aves/Passeriformes',
      'Animalia/Chordata/Mammalia',
      'Animalia/Chordata/Mammalia/Carnivora',
    ])
  })

  it('`racine.level` borne la profondeur SOUS la racine', () => {
    const t = buildRadialTree(ARBRE, { baseLevel: 1, racine: { path: 'Animalia/Chordata', level: 3 } })
    expect(idsOf(t)).toEqual(['Animalia/Chordata', 'Animalia/Chordata/Aves', 'Animalia/Chordata/Mammalia'])
    expect(flattenRadial(t).find((n) => n.name === 'Aves')!.hasHiddenChildren).toBe(true)
  })

  it('⭐ STABILITÉ d’identité : un nœud a le même id en vue globale et en vue zoomée', () => {
    const globale = idsOf(buildRadialTree(ARBRE, { baseLevel: 6, racine: null }))
    const zoomee = idsOf(buildRadialTree(ARBRE, { baseLevel: 1, racine: { path: 'Animalia/Chordata', level: 6 } }))
    for (const id of zoomee) expect(globale).toContain(id)
  })

  it('⭐ STABILITÉ de couleur : index de classe et de fratrie identiques à la vue globale', () => {
    const cle = (n: RadialDatum) => `${n.id}:${n.classeIndex}:${n.siblingIndex}`
    const globale = flattenRadial(buildRadialTree(ARBRE, { baseLevel: 6, racine: null })).map(cle)
    const zoomee = flattenRadial(
      buildRadialTree(ARBRE, { baseLevel: 1, racine: { path: 'Animalia/Chordata/Mammalia', level: 6 } })
    ).map(cle)
    for (const c of zoomee) expect(globale).toContain(c)
  })

  it('⭐ chemin INTROUVABLE ⇒ repli SILENCIEUX sur la vue globale, jamais `null` ni throw', () => {
    const perime = buildRadialTree(PROFOND, {
      baseLevel: 3,
      racine: { path: 'Animalia/Chordata/Dinosauria', level: 6 },
    })
    expect(idsOf(perime)).toEqual(idsOf(buildRadialTree(PROFOND, { baseLevel: 3, racine: null })))
  })
})

describe('cheminDepuisCoord : coordonnée du filtre ⇒ chemin de la Couronne', () => {
  it('rend le chemin depuis le règne, segments par `name`', () => {
    expect(cheminDepuisCoord(PROFOND, { kind: 'supra', rang: 'classe', lbNom: 'Aves' })).toBe(
      'Animalia/Chordata/Aves'
    )
    expect(cheminDepuisCoord(PROFOND, { kind: 'supra', rang: 'regne', lbNom: 'Animalia' })).toBe('Animalia')
  })

  it('introuvable, coordonnée ou arbre nuls ⇒ `null`', () => {
    expect(cheminDepuisCoord(PROFOND, { kind: 'supra', rang: 'classe', lbNom: 'Reptilia' })).toBeNull()
    expect(cheminDepuisCoord(PROFOND, null)).toBeNull()
    expect(cheminDepuisCoord(null, { kind: 'supra', rang: 'classe', lbNom: 'Aves' })).toBeNull()
  })

  it('homonymie : même première occurrence en pré-ordre que `racineEffective` (partitionPath)', () => {
    const chemin = cheminDepuisCoord(HOMONYMES, { kind: 'supra', rang: 'classe', lbNom: 'Inconnu' })
    expect(chemin).toBe('Animalia/Inconnu/Inconnu')
  })
})

describe('buildRadialTree : parité de COULEUR avec `buildPartition` (point de verrouillage unique)', () => {
  /**
   * ⭐ Le test qui justifie d'avoir EXPORTÉ `buildClasseIndex`/`buildSiblingIndex` plutôt que de les
   * recopier : si la couronne recalculait ses propres index, `Aves` aurait deux couleurs sur la même
   * page — une dans le Rayonnement, une dans la Couronne — et **rien ne rougirait**.
   */
  it('classeIndex et siblingIndex sont IDENTIQUES à ceux de `buildPartition`', () => {
    // ⚠️ Comparaison de MULTI-ENSEMBLES triés, pas d'appariement par `(rang, nom)` : sur cet arbre
    // à homonymes, `(2, 'Inconnu')` désigne DEUX nœuds distincts — un `find` apparierait les deux
    // à la même entrée et le test passerait ou échouerait pour la mauvaise raison. C'est la
    // démonstration en creux de pourquoi l'identité de la couronne est un CHEMIN.
    const cle = (n: { level: number; name: string; classeIndex: number; siblingIndex: number }) =>
      `${n.level}:${n.name}:${n.classeIndex}:${n.siblingIndex}`
    const radial = flattenRadial(buildRadialTree(HOMONYMES, { baseLevel: 5, racine: null }))
      .filter((n) => n.id !== '') // `buildPartition` omet le nœud racine de la vue
      .map(cle)
      .sort()
    const partition = buildPartition(HOMONYMES).map(cle).sort()
    expect(radial).toEqual(partition)
  })
})

describe('findByPath', () => {
  it('résout un chemin exact et élague les branches qui ne le préfixent pas', () => {
    const t = buildRadialTree(PROFOND, { baseLevel: 6, racine: null })
    expect(findByPath(t, 'Animalia/Chordata/Aves')!.name).toBe('Aves')
    expect(findByPath(t, 'Animalia/Chordata/Reptilia')).toBeNull()
  })

  it('ne confond PAS deux chemins dont l’un préfixe l’autre en TEXTE mais pas en SEGMENTS', () => {
    const piege: TaxonDatum = {
      name: 'Vivant',
      level: 0,
      children: [
        { name: 'Aves', level: 1, value: 1 },
        { name: 'Avesta', level: 1, value: 1 },
      ],
    }
    const t = buildRadialTree(piege, { baseLevel: 1, racine: null })
    expect(findByPath(t, 'Avesta')!.name).toBe('Avesta')
    expect(findByPath(t, 'Aves')!.name).toBe('Aves')
  })
})
