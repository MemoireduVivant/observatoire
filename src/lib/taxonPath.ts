// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { ActiveNode } from '@/store/slices/types'
import { ligneeRangsRenseignes } from '@/lib/taxonLignee'

export type TaxonPathRang = TaxonRangSupra | 'espece' | 'racine'

export const RACINE_LABEL = 'Vivant'

export interface TaxonPathSegment {
  rang: TaxonPathRang
  nom: string
  cdRef: number | null
  isCurrent: boolean
  /**
   * Segment `espece` seulement : le `nom_vern` TaxRef BRUT de l'espèce, que le fil d'Ariane nomme
   * au rendu (`nomAffichableTaxon`, série `backlog-noms-fr`). Donnée, jamais une valeur : le clic
   * et le chemin portent `nom` (le latin) et `cdRef` (D-N2).
   */
  nomVern?: string | null
}

const SUPRA_LEVELS: ReadonlyArray<{
  rang: TaxonRangSupra
  nameCol: keyof EspeceCatalogue
  cdRefCol: keyof EspeceCatalogue
}> = [
  { rang: 'regne', nameCol: 'regne', cdRefCol: 'cd_ref_regne' },
  { rang: 'phylum', nameCol: 'phylum', cdRefCol: 'cd_ref_phylum' },
  { rang: 'classe', nameCol: 'classe', cdRefCol: 'cd_ref_classe' },
  { rang: 'ordre', nameCol: 'ordre', cdRefCol: 'cd_ref_ordre' },
  { rang: 'famille', nameCol: 'famille', cdRefCol: 'cd_ref_famille' },
]

const RANG_INDEX: Record<TaxonRangSupra, number> = {
  regne: 0,
  phylum: 1,
  classe: 2,
  ordre: 3,
  famille: 4,
}

export function taxonPathFromActiveNode(
  activeNode: ActiveNode | null,
  catalogue: readonly EspeceCatalogue[]
): TaxonPathSegment[] {
  if (!activeNode) return []

  let row: EspeceCatalogue | undefined
  let maxLevel: number

  if (activeNode.rang === 'espece') {
    row = activeNode.espece
    maxLevel = SUPRA_LEVELS.length - 1 // jusqu'à famille
  } else {
    const idx = RANG_INDEX[activeNode.rang]
    const { nameCol } = SUPRA_LEVELS[idx]
    row = catalogue.find((e) => e[nameCol] === activeNode.nom)
    maxLevel = idx
  }

  const segments: TaxonPathSegment[] = [
    { rang: 'racine', nom: RACINE_LABEL, cdRef: null, isCurrent: false },
  ]

  if (row) {
    // ⛔ La chaîne vient du RÉSOLVEUR, source unique (story
    // `backlog-rangs-taxo-compaction-trou-mobile`, AC7). Ce fil sautait déjà les rangs vides,
    // mais par sa propre écriture de la règle — et c'est cette divergence-là qui a permis à
    // l'arbre d'en appliquer une autre pendant des mois, sur la même page.
    const source = Object.fromEntries(
      SUPRA_LEVELS.map(({ rang, nameCol }) => [rang, row![nameCol] as string | null])
    )
    const cdRefCols = new Map(SUPRA_LEVELS.map(({ rang, cdRefCol }) => [rang, cdRefCol]))
    for (const seg of ligneeRangsRenseignes(source)) {
      // Troncature au rang courant : un ancêtre PLUS BAS que la fiche n'est pas un ancêtre.
      if (RANG_INDEX[seg.rang] > maxLevel) continue
      const cdRef = (row[cdRefCols.get(seg.rang)!] as number | null) ?? null
      segments.push({ rang: seg.rang, nom: seg.nom, cdRef, isCurrent: false })
    }
  }

  if (activeNode.rang === 'espece') {
    segments.push({
      rang: 'espece',
      nom: activeNode.nom,
      cdRef: activeNode.cdRef,
      isCurrent: true,
      nomVern: activeNode.espece.nom_vern,
    })
  } else {
    const last = segments[segments.length - 1]
    if (last && last.rang === activeNode.rang && last.nom === activeNode.nom) {
      last.isCurrent = true
      if (last.cdRef == null) last.cdRef = activeNode.cdRef // cd_ref du clic prioritaire sur celui de la ligne catalogue
    } else {
      // Lignée introuvable dans le catalogue → nœud seul (filet de sécurité).
      segments.push({
        rang: activeNode.rang,
        nom: activeNode.nom,
        cdRef: activeNode.cdRef,
        isCurrent: true,
      })
    }
  }

  return segments
}

/**
 * Story `backlog-mobile-1-accueils-deux-cadres` (D8) — le segment qui PRÉCÈDE le nœud courant :
 * la cible du bouton « ‹ parent » du fil replié (accueil espèce, petit gabarit). `null` à la
 * racine (chemin vide) et quand aucun segment non courant ne précède le courant. Aucune règle
 * propre : le chemin est celui de `taxonPathFromActiveNode`, source unique, et le parent d'un
 * règne est la racine « Vivant », dont le clic vide tous les filtres, comme le fil complet.
 */
export function segmentParent(segments: readonly TaxonPathSegment[]): TaxonPathSegment | null {
  const i = segments.findIndex((s) => s.isCurrent)
  return i > 0 ? segments[i - 1] : null
}
