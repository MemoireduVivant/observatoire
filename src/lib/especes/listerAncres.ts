// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-4` (D4-2) : la liste des **ancres de couleur** d'un arbre, les
 * « grands groupes » que l'admin choisit pour voir l'intérieur d'une branche. Réutilisée par les
 * stories 6 et 7 (épingles : `epinglesOrphelines`).
 *
 * ⛔ **Aucune règle d'ancre ici** : une ancre est ce que `buildAncres` indexe, c'est-à-dire un nœud
 * dont l'index de teinte est ≥ 0 et celui du parent `-1`. Recopier la règle (« premier nœud de
 * `level ≥ CLASSE_LEVEL` ») ferait diverger la liste de ce que l'arbre peint le jour où la règle
 * bouge, sans aucun test rouge.
 *
 * Noyau PUR : sans React, importable d'un Client Component.
 */
import type { TaxonDatum } from './buildTaxoTree'
import { buildAncres, nodeCoordOf, partitionNodeId } from './partitionLayout'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import { RANG_LIBELLE, type TaxonRangSupra } from '@/lib/taxonRang'

export interface AncreArbre {
  /** `${rang}:${lbNom}`, la clé de re-root de `buildPartition` (`rootId`). */
  cle: string
  cdRef: number | null
  /** Nom latin (`lb_nom`), jamais traduit. */
  nom: string
  /** Nom français (`nomAffichableTaxon`), `null` sans traduction. */
  nomVern: string | null
  rang: TaxonRangSupra
  /** Espèces de la branche : la `value` de l'arbre agrégé. */
  nbEspeces: number
}

/**
 * Les ancres d'un arbre **agrégé** (`computeAggregates`), par richesse décroissante puis nom
 * latin (`localeCompare 'fr'`) : la première est le choix par défaut (D4-3). Une ancre sans
 * espèce, ou qui agrège un rang non renseigné, n'est pas un grand groupe à montrer : écartée.
 */
export function listerAncres(arbre: TaxonDatum | null): AncreArbre[] {
  if (!arbre) return []
  const { classeOf } = buildAncres(arbre)
  const out: AncreArbre[] = []
  const visiter = (node: TaxonDatum, depth: number, indexParent: number) => {
    const index = classeOf.get(node) ?? -1
    if (index >= 0 && indexParent < 0) {
      // Même repli `level ?? depth` que `buildAncres` et `buildPartition`.
      const coord = nodeCoordOf(node.name, node.level ?? depth)
      const nbEspeces = node.value ?? 0
      if (coord && !node.isUnknown && nbEspeces > 0) {
        const nom = nomAffichableTaxon({ rang: coord.rang, latin: node.name })
        out.push({
          cle: partitionNodeId(coord),
          cdRef: node.cdRef ?? null,
          nom: node.name,
          nomVern: nom.nature === 'fr' ? nom.principal : null,
          rang: coord.rang,
          nbEspeces,
        })
      }
      // Sous une ancre, aucune autre ancre (`buildAncres`) : inutile de descendre.
      return
    }
    node.children?.forEach((c) => visiter(c, depth + 1, index))
  }
  visiter(arbre, 0, -1)
  return out.sort((a, b) => b.nbEspeces - a.nbEspeces || a.nom.localeCompare(b.nom, 'fr'))
}

/**
 * Story `backlog-arbre-couleurs-6` (D6-2) : les épingles **orphelines**, celles dont le `cd_ref` n'est
 * l'ancre d'aucun grand groupe de `ancres` (`listerAncres`), dans l'ordre stocké. Une orpheline n'a
 * aucun effet de rendu ; elle est conservée en base et signalée à l'écran, jamais purgée : elle
 * redevient active quand le groupe revient (données, `perimetre_regnes`).
 */
export function epinglesOrphelines(epingles: ReadonlyMap<number, string>, ancres: readonly AncreArbre[]): number[] {
  const presentes = new Set(ancres.map((a) => a.cdRef))
  return [...epingles.keys()].filter((cdRef) => !presentes.has(cdRef))
}

/** Le nom d'une ancre dans une phrase : le français, le latin à défaut (« Amphibiens »). */
export function nomAncre(ancre: AncreArbre): string {
  return ancre.nomVern ?? ancre.nom
}

/** Le libellé d'une ancre dans une liste : « Amphibiens · classe », le latin à défaut de français. */
export function libelleAncre(ancre: AncreArbre): string {
  return `${nomAncre(ancre)} · ${RANG_LIBELLE[ancre.rang].toLowerCase()}`
}

/** Les ancres dans l'ordre d'une liste à parcourir : alphabétique français du nom affiché. */
export function ancresParNom(ancres: readonly AncreArbre[]): AncreArbre[] {
  return [...ancres].sort((a, b) =>
    (a.nomVern ?? a.nom).localeCompare(b.nomVern ?? b.nom, 'fr', { sensitivity: 'base' }),
  )
}
