// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-rangs-taxo-compaction-trou-mobile` — l'ARBRE consomme le résolveur (AC7),
 * sans nœud vide (AC4), sans regroupement fabriqué (AC5), sans régression (AC12).
 *
 * ⚠️ Ce fichier remplace le contrat posé par `backlog-arbre-inconnu-libelle-honnete` :
 * l'arbre ne fabrique plus de bucket au rang manquant, il raccourcit la chaîne. Le libellé
 * honnête (« Embranchement non renseigné ») devient sans objet PAR CONSTRUCTION — c'est le
 * mécanisme lui-même qui disparaît, pas son texte.
 */
import { describe, it, expect } from 'vitest'
import { buildTaxoTree, computeAggregates, type TaxonDatum } from '@/lib/especes/buildTaxoTree'
import { ancestorKeysOfSpecies } from '@/lib/especes/flattenTaxoTree'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'

type Fixture = Record<string, TaxoSpecies>

const sp = (
  regne: string | null, phylum: string | null, classe: string | null,
  ordre: string | null, famille: string | null, cdRefSp?: number | null
): TaxoSpecies => ({ regne, phylum, classe, ordre, famille, cdRefSp })

function arbre(fixture: Fixture, cdRefByNode?: Map<string, number>): TaxonDatum | null {
  const map = new Map(Object.entries(fixture))
  return buildTaxoTree(map, new Set(Object.keys(fixture)), cdRefByNode)
}

/** Tous les noms de nœuds de l'arbre, racine comprise. */
function tousLesNoms(n: TaxonDatum | null): string[] {
  if (!n) return []
  return [n.name, ...(n.children ?? []).flatMap(tousLesNoms)]
}

/** Le nœud portant ce nom, ou `undefined`. */
function trouve(n: TaxonDatum | null, nom: string): TaxonDatum | undefined {
  if (!n) return undefined
  if (n.name === nom) return n
  for (const c of n.children ?? []) {
    const t = trouve(c, nom)
    if (t) return t
  }
  return undefined
}

/** Les noms des enfants directs d'un nœud. */
const enfants = (n: TaxonDatum | undefined) => (n?.children ?? []).map((c) => c.name)

describe('AC12 — non-régression : une branche complète est inchangée', () => {
  const complet: Fixture = {
    '1': sp('Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Paridae', 1),
    '2': sp('Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Corvidae', 2),
  }

  it('cinq niveaux, levels 1..5, et les valeurs agrégées ne bougent pas', () => {
    const root = arbre(complet)!
    computeAggregates(root)
    expect(root.name).toBe('Vivant')
    expect(enfants(root)).toEqual(['Animalia'])
    expect(enfants(trouve(root, 'Animalia'))).toEqual(['Chordata'])
    expect(enfants(trouve(root, 'Chordata'))).toEqual(['Aves'])
    expect(enfants(trouve(root, 'Passeriformes'))).toEqual(['Paridae', 'Corvidae'])
    expect(trouve(root, 'Paridae')!.level).toBe(5)
    expect(trouve(root, 'Aves')!.level).toBe(3)
    expect(root.value).toBe(2)
  })
})

describe('AC7 / AC2 — l’arbre raccourcit la chaîne au lieu de la remplir', () => {
  const plantae: Fixture = {
    '1': sp('Plantae', '', 'Equisetopsida', 'Asparagales', 'Orchidaceae', 1),
    '2': sp('Plantae', 'Rhodophyta', 'Florideophyceae', 'Ceramiales', 'Ceramiaceae', 2),
  }

  it('l’orchidée pend directement sous Plantae, l’algue garde son phylum', () => {
    const root = arbre(plantae)!
    expect(enfants(trouve(root, 'Plantae'))).toEqual(['Equisetopsida', 'Rhodophyta'])
  })

  it('⛔ le nœud remonté GARDE son level de rang — c’est la profondeur qui bouge, pas le rang', () => {
    const root = arbre(plantae)!
    const equi = trouve(root, 'Equisetopsida')!
    // Enfant direct de Plantae (profondeur de vue 2) mais CLASSE (level 3).
    expect(equi.level).toBe(3)
    // Son voisin de fratrie est un PHYLUM (level 2) : l'anneau mélange deux rangs, assumé
    // par D-B1-4 et compensé par l'étiquette de rang (AC9).
    expect(trouve(root, 'Rhodophyta')!.level).toBe(2)
  })

  it('AC4 — aucun libellé de substitution nulle part dans l’arbre', () => {
    const noms = tousLesNoms(arbre(plantae))
    expect(noms.join('|')).not.toMatch(/non renseign|inconnu|autre/i)
    expect(noms.every((n) => n.trim() !== '')).toBe(true)
  })

  it('le trou du MILIEU (Fungi sans classe) saute la classe, jamais le phylum', () => {
    const root = arbre({
      '1': sp('Fungi', 'Ascomycota', null, 'Abrothallales', 'Abrothallaceae', 1),
    })!
    expect(enfants(trouve(root, 'Ascomycota'))).toEqual(['Abrothallales'])
    expect(trouve(root, 'Abrothallales')!.level).toBe(4)
  })

  it('deux rangs consécutifs absents (Annelida) : la famille remonte de deux crans', () => {
    const root = arbre({ '1': sp('Animalia', 'Annelida', '', '', 'Aeolosomatidae', 1) })!
    expect(enfants(trouve(root, 'Annelida'))).toEqual(['Aeolosomatidae'])
    expect(trouve(root, 'Aeolosomatidae')!.level).toBe(5)
  })
})

describe('AC5 — deux taxons privés du même rang ne sont jamais regroupés', () => {
  it('deux Fungi sans classe n’ont AUCUN nœud commun sous leur phylum', () => {
    const root = arbre({
      '1': sp('Fungi', 'Basidiomycota', '', 'Agaricales', 'Amanitaceae', 1),
      '2': sp('Fungi', 'Basidiomycota', '', 'Russulales', 'Russulaceae', 2),
    })!
    // Les deux ordres sont frères SOUS le phylum : pas d'agrégat artificiel entre eux.
    expect(enfants(trouve(root, 'Basidiomycota'))).toEqual(['Agaricales', 'Russulales'])
  })

  it('⛔ un homonyme à DEUX rangs différents ne fusionne pas', () => {
    // La clé d'enfant porte le rang : sans ça, un nom partagé entre un phylum et une classe
    // remontée collapserait deux branches en une, silencieusement.
    const root = arbre({
      '1': sp('Regne', 'Homonyme', 'C1', 'O1', 'F1', 1),
      '2': sp('Regne', '', 'Homonyme', 'O2', 'F2', 2),
    })!
    const sousRegne = trouve(root, 'Regne')!.children ?? []
    expect(sousRegne).toHaveLength(2)
    expect(sousRegne.map((n) => n.level)).toEqual([2, 3])
  })
})

describe('un nœud à la fois TERMINAL et INTERNE compte juste', () => {
  it('l’ordre qui porte une feuille propre ET une famille additionne les deux', () => {
    const root = arbre({
      '1': sp('Animalia', 'Chordata', 'Aves', 'Passeriformes', '', 1), // s'arrête à l'ordre
      '2': sp('Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Paridae', 2),
    })!
    computeAggregates(root)
    const ordre = trouve(root, 'Passeriformes')!
    expect(enfants(ordre)).toEqual(['Paridae'])
    expect(ordre.value).toBe(2) // 1 espèce propre + 1 dans la famille
    expect(root.value).toBe(2)
  })

  it('computeAggregates est IDEMPOTENT sur un arbre mixte', () => {
    const root = arbre({
      '1': sp('Animalia', 'Chordata', 'Aves', 'Passeriformes', '', 1),
      '2': sp('Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Paridae', 2),
    })!
    computeAggregates(root)
    const premier = root.value
    computeAggregates(root)
    expect(root.value).toBe(premier)
  })
})

describe('lignée entièrement vide — 0 sur une base réelle, 3 sur TaxRef (mesuré 2026-09-22)', () => {
  it('le taxon n’entre pas dans l’arbre, et ne fabrique AUCUN nœud sans nom', () => {
    const root = arbre({
      '1': sp(null, null, null, null, null, 1),
      '2': sp('Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Paridae', 2),
    })!
    expect(tousLesNoms(root)).toEqual(['Vivant', 'Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Paridae'])
  })

  it('un arbre où AUCUN taxon n’a de lignée rend `null`, jamais une racine creuse', () => {
    expect(arbre({ '1': sp('', '', '', '', '', 1) })).toBeNull()
  })
})

describe('cdRef — la map reste keyée par RANG RÉEL, donc les liens de fiche survivent', () => {
  it('un nœud remonté résout son cd_ref par son VRAI rang', () => {
    const root = arbre(
      { '1': sp('Plantae', '', 'Equisetopsida', 'Asparagales', 'Orchidaceae', 1) },
      new Map([['classe:Equisetopsida', 187510], ['regne:Plantae', 3]])
    )!
    expect(trouve(root, 'Equisetopsida')!.cdRef).toBe(187510)
    expect(trouve(root, 'Plantae')!.cdRef).toBe(3)
  })

  it('⛔ une map keyée par la PROFONDEUR ne résoudrait rien — le rang est la clé', () => {
    const root = arbre(
      { '1': sp('Plantae', '', 'Equisetopsida', 'Asparagales', 'Orchidaceae', 1) },
      new Map([['phylum:Equisetopsida', 999]]) // ce que produirait un keying par position
    )!
    expect(trouve(root, 'Equisetopsida')!.cdRef).toBeNull()
  })
})

describe('AC7 — le dépliage consomme la MÊME règle que l’arbre', () => {
  it('les clés d’ancêtres d’une espèce désignent de vrais nœuds de l’arbre', () => {
    const fixture: Fixture = {
      '1': sp('Plantae', '', 'Equisetopsida', 'Asparagales', 'Orchidaceae', 1),
    }
    const root = arbre(fixture)!
    const cles = ancestorKeysOfSpecies(new Map(Object.entries(fixture)), 1)
    expect(cles).toEqual(['regne:Plantae', 'classe:Equisetopsida', 'ordre:Asparagales'])
    // Chaque clé doit correspondre à un nœud RÉELLEMENT présent (sinon dépliage sans effet).
    for (const cle of cles) {
      const [, nom] = cle.split(':')
      expect(trouve(root, nom)).toBeDefined()
    }
  })

  it('AC12 — sur une lignée complète, les clés sont exactement celles d’avant', () => {
    const fixture: Fixture = { '1': sp('Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Paridae', 1) }
    expect(ancestorKeysOfSpecies(new Map(Object.entries(fixture)), 1)).toEqual([
      'regne:Animalia', 'phylum:Chordata', 'classe:Aves', 'ordre:Passeriformes',
    ])
  })
})

describe('AC8 — le routage est INCHANGÉ ; un lien n’est jamais produit vers un rang absent', () => {
  it('les cinq rangs restent routables (la whitelist ne bouge pas)', async () => {
    const { TAXON_RANGS_SUPRA, isTaxonRangSupra } = await import('@/lib/taxonRang')
    expect([...TAXON_RANGS_SUPRA]).toEqual(['regne', 'phylum', 'classe', 'ordre', 'famille'])
    for (const r of TAXON_RANGS_SUPRA) expect(isTaxonRangSupra(r)).toBe(true)
  })

  it('⛔ aucun nœud n’est produit pour un rang absent — donc aucun lien ne peut l’être', () => {
    // La garde est STRUCTURELLE : on ne « retire pas le lien » d'un nœud de phylum, il n'y a
    // pas de nœud de phylum. C'est ce qui rend impossible le 404 qu'un lien vers un rang
    // inexistant produirait (`getTaxonIdentite` vérifie `id_rang`).
    const root = arbre({
      '1': sp('Plantae', '', 'Equisetopsida', 'Asparagales', 'Orchidaceae', 1),
    })!
    const rangs: number[] = []
    const visiter = (n: TaxonDatum) => {
      if (n.level) rangs.push(n.level)
      n.children?.forEach(visiter)
    }
    visiter(root)
    expect(rangs).not.toContain(2) // aucun nœud de rang `phylum`
    expect(rangs).toEqual([1, 3, 4, 5])
  })
})
