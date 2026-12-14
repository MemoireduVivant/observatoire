// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-4` (AC1, D4-2) : `listerAncres`, les grands groupes que l'admin
 * choisit pour voir l'intérieur d'une branche.
 */
import { describe, it, expect } from 'vitest'
import type { TaxonDatum } from '../buildTaxoTree'
import { buildAncres, buildPartition } from '../partitionLayout'
import { ancresParNom, libelleAncre, listerAncres } from '../listerAncres'
import { ANCRES_SANS_CLASSE, arbre, baseReelleLike, HERPETO, sp } from './fixtures/arbresAncres'

describe('listerAncres sur herpéto', () => {
  const ancres = listerAncres(arbre(HERPETO))

  it('rend Amphibia (classe) et Squamata (ordre), et rien d’autre', () => {
    expect(ancres.map((a) => [a.nom, a.rang])).toEqual(
      expect.arrayContaining([
        ['Amphibia', 'classe'],
        ['Squamata', 'ordre'],
      ]),
    )
    expect(ancres).toHaveLength(2)
  })

  it('porte la clé de re-root, le nom français et le libellé de liste', () => {
    const amphibia = ancres.find((a) => a.nom === 'Amphibia')!
    expect(amphibia.cle).toBe('classe:Amphibia')
    expect(amphibia.nomVern).toBe('Amphibiens')
    expect(libelleAncre(amphibia)).toBe('Amphibiens · classe')
    expect(libelleAncre(ancres.find((a) => a.nom === 'Squamata')!)).toBe('Squamates · ordre')
  })

  it('la clé re-roote `buildPartition` sur la branche', () => {
    const root = arbre(HERPETO)
    const nodes = buildPartition(root, { rootId: listerAncres(root)[0].cle })
    expect(nodes.map((n) => n.name)).toEqual(expect.arrayContaining(['Anura', 'Urodela']))
    expect(nodes.some((n) => n.name === 'Squamata' || n.name === 'Amphibia')).toBe(false)
  })
})

describe('listerAncres sur une base réelle', () => {
  const { especes, classes } = baseReelleLike()
  const root = arbre(especes)
  const ancres = listerAncres(root)

  it('rend les 32 classes et les 5 ancres sans classe', () => {
    expect(ancres).toHaveLength(37)
    expect(ancres.filter((a) => a.rang === 'classe').map((a) => a.nom).sort()).toEqual([...classes].sort())
    expect(ancres.filter((a) => a.rang === 'ordre').map((a) => a.nom).sort()).toEqual(
      ANCRES_SANS_CLASSE.map((a) => a.ordre).sort(),
    )
  })

  it('autant d’ancres que `buildAncres` en indexe : la liste ne recopie pas la règle', () => {
    expect(ancres).toHaveLength(buildAncres(root).nbAncres)
  })

  it('`nbEspeces` est la valeur de l’arbre, et la liste va de la plus riche à la plus pauvre', () => {
    const valeurs = new Map(buildPartition(root).map((n) => [`${n.coord.rang}:${n.name}`, n.value]))
    for (const a of ancres) expect(a.nbEspeces).toBe(valeurs.get(a.cle))
    // Classe `k` : `k + 1` espèces ; la dernière classe (32) est la plus riche.
    expect(ancres[0].nom).toBe(classes[31])
    expect(ancres[0].nbEspeces).toBe(32)
    const comptes = ancres.map((a) => a.nbEspeces)
    expect(comptes).toEqual([...comptes].sort((a, b) => b - a))
  })

  it('`ancresParNom` range par nom affiché, en ordre alphabétique français', () => {
    const noms = ancresParNom(ancres).map((a) => a.nomVern ?? a.nom)
    expect(noms).toEqual([...noms].sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' })))
    expect(noms).toContain('Oiseaux')
  })
})

describe('listerAncres écarte ce qui n’est pas un grand groupe', () => {
  it('aucune ancre sans espèce', () => {
    const root = arbre(HERPETO)
    const amphibia = root.children![0].children![0].children!.find((c) => c.name === 'Amphibia')!
    amphibia.value = 0
    expect(listerAncres(root).map((a) => a.nom)).toEqual(['Squamata'])
  })

  it('aucun nœud de rang non renseigné', () => {
    const inconnu: TaxonDatum = { name: 'Inconnu', level: 3, value: 4, isUnknown: true, children: [] }
    const root: TaxonDatum = {
      name: 'Vivant',
      level: 0,
      value: 5,
      children: [{ name: 'Animalia', level: 1, value: 5, children: [{ name: 'Chordata', level: 2, value: 5, children: [inconnu, { name: 'Aves', level: 3, value: 1 }] }] }],
    }
    expect(listerAncres(root).map((a) => a.nom)).toEqual(['Aves'])
  })

  it('un arbre absent, ou sans rang d’ancre, ne rend rien', () => {
    expect(listerAncres(null)).toEqual([])
    expect(listerAncres(arbre([['1', sp({ regne: 'Animalia', phylum: 'Chordata', cdRefSp: 1 })]]))).toEqual([])
  })
})
