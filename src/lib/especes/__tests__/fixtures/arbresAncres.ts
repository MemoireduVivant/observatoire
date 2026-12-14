// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fixtures des ancres de couleur (série `backlog-arbre-couleurs`), partagées par les stories 2 et 4.
 *
 * ⚠️ La fixture synthétique `representations/__tests__/fixtures/arbreVivantSynthetique.ts` donne une
 * classe `Reptilia` à Squamata et ne reproduit PAS le défaut des ancres sans classe.
 */
import { buildTaxoTree, computeAggregates, type TaxonDatum } from '../../buildTaxoTree'
import type { TaxoSpecies } from '@/components/dashboards/representations/types'

export function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: '', phylum: '', classe: '', ordre: '', famille: '', ...o }
}

/** L'arbre agrégé d'une liste d'espèces, comme `/especes` le construit. */
export function arbre(especes: Array<[string, TaxoSpecies]>): TaxonDatum {
  const root = buildTaxoTree(new Map(especes), new Set(especes.map(([k]) => k)))!
  computeAggregates(root)
  return root
}

/** Herpéto (mesurée au navigateur le 2026-10-26) : Amphibia est une classe, Squamata n'en a pas. */
export const HERPETO: Array<[string, TaxoSpecies]> = [
  ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae', cdRefSp: 1 })],
  ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Urodela', famille: 'Salamandridae', cdRefSp: 2 })],
  ['3', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Lacertidae', cdRefSp: 3 })],
  ['4', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Colubridae', cdRefSp: 4 })],
]

/** Les cinq ancres sans classe de la fixture façon base réelle, avec leur embranchement. */
export const ANCRES_SANS_CLASSE: ReadonlyArray<{ phylum: string; ordre: string }> = [
  { phylum: 'Chordata', ordre: 'Squamata' },
  { phylum: 'Chordata', ordre: 'Chelonii' },
  { phylum: 'Platyhelminthes', ordre: 'Tricladida' },
  { phylum: 'Nematoda', ordre: 'Rhabditida' },
  { phylum: 'Annelida', ordre: 'Haplotaxida' },
]

/**
 * Façon base réelle, au compte de la base : **32 classes et 5 ancres sans classe**. La classe `k` (et
 * l'ancre sans classe `k`) porte `k + 1` espèces : aucune égalité de richesse, l'ordre attendu se
 * lit sur la fixture.
 */
export function baseReelleLike(): { especes: Array<[string, TaxoSpecies]>; classes: string[] } {
  const reelles = ['Aves', 'Insecta', 'Mammalia', 'Amphibia', 'Actinopterygii', 'Arachnida', 'Gastropoda', 'Magnoliopsida']
  const classes = Array.from({ length: 32 }, (_, k) => reelles[k] ?? `Classe${String(k).padStart(2, '0')}`)
  const phylums = ['Chordata', 'Arthropoda', 'Mollusca', 'Tracheophyta']
  const especes: Array<[string, TaxoSpecies]> = []
  let id = 1
  const ajouter = (o: Partial<TaxoSpecies>, n: number) => {
    for (let i = 0; i < n; i++, id++) {
      especes.push([String(id), sp({ regne: 'Animalia', famille: `${o.ordre}-fam${i}`, ...o, cdRefSp: id })])
    }
  }
  classes.forEach((classe, k) => ajouter({ phylum: phylums[k % phylums.length], classe, ordre: `${classe}-ord` }, k + 1))
  ANCRES_SANS_CLASSE.forEach(({ phylum, ordre }, k) => ajouter({ phylum, ordre }, k + 1))
  return { especes, classes }
}
