// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-7` : ce que montre la sous-partie « Couleurs fixées » de l'écran
 * Couleurs, calculé sur l'arbre des aperçus (story 4) et les réglages du brouillon. Noyau PUR, sans
 * React, importable d'un Client Component.
 *
 *  - une ligne par épingle, dans l'ordre stocké : son ancre (ou `null`, orpheline, D7-4) et sa
 *    couleur **rendue** (D7-3), celle que `colorForNode` peint après la bande de clarté ;
 *  - les paires d'ancres **sœurs** dont l'une est épinglée et dont les couleurs rendues se
 *    ressemblent (D7-5). Le ΔE se mesure sur les couleurs rendues, jamais sur les couleurs saisies :
 *    deux saisies très différentes peuvent se rapprocher une fois ramenées dans la bande.
 *
 * ⛔ Aucune couleur calculée ici : la couleur rendue est celle de `buildPartition` + `colorForNode`,
 * le chemin même des aperçus. Un second calcul dirait à l'admin une couleur que l'arbre ne peint pas.
 */
import type { TaxonDatum } from './buildTaxoTree'
import type { AncreArbre } from './listerAncres'
import { buildPartition, colorForNode, findDatumChain, partitionNodeId } from './partitionLayout'
import type { EpingleArbre, ReglagesArbre } from './reglagesArbre'
import { deltaEOk, hexToOklch } from '@/utils/oklch'

/** D7-5 : sous ce ΔE OkLab, deux grands groupes voisins se ressemblent beaucoup. */
export const SEUIL_RESSEMBLANCE = 0.035

export interface LigneCouleurFixee {
  cdRef: number
  /** La couleur saisie par l'admin. */
  couleur: string
  /**
   * L'ancre épinglée ; `null` : orpheline, introuvable dans l'arbre actuel (D7-4) ; `undefined` :
   * l'arbre n'est pas encore chargé, on n'en sait rien.
   */
  ancre: AncreArbre | null | undefined
  /** La couleur que l'arbre peint ; `null` sans ancre. */
  rendue: string | null
}

export interface EtatCouleursFixees {
  lignes: LigneCouleurFixee[]
  /** Paires `[épinglée, sœur]`, chacune une seule fois, dans l'ordre des lignes. */
  ressemblances: Array<[AncreArbre, AncreArbre]>
  /** Couleur rendue de chaque ancre, par clé (`${rang}:${nom}`). */
  rendues: ReadonlyMap<string, string>
  /** Parent de chaque ancre dans l'arbre, par clé : deux ancres de même parent sont sœurs. */
  parents: ReadonlyMap<string, TaxonDatum | null>
}

/**
 * `ancres` nul : l'arbre des aperçus n'est pas (encore) là. `ancres` vide : l'arbre est lu mais vide (périmètre), toutes les épingles sont orphelines. Les lignes sont rendues
 * sans verdict d'orpheline, jamais toutes déclarées introuvables.
 */
export function couleursFixees(
  arbre: TaxonDatum | null,
  ancres: readonly AncreArbre[] | null,
  ramp: string[],
  reglages: ReglagesArbre,
  epingles: readonly EpingleArbre[],
): EtatCouleursFixees {
  const rendues = new Map<string, string>()
  const parents = new Map<string, TaxonDatum | null>()
  if (!ancres) {
    return {
      lignes: epingles.map((e) => ({ cdRef: e.cd_ref, couleur: e.couleur, ancre: undefined, rendue: null })),
      ressemblances: [],
      rendues,
      parents,
    }
  }

  // L'arbre complet, peint comme l'aperçu « Tout l'arbre » : chaque ancre y est un nœud rendu.
  const cles = new Set(ancres.map((a) => a.cle))
  for (const n of arbre ? buildPartition(arbre, { reglages }) : []) {
    const cle = partitionNodeId(n.coord)
    if (cles.has(cle)) rendues.set(cle, colorForNode(n, ramp, 'fill', reglages))
  }
  for (const a of ancres) {
    const chaine = arbre ? findDatumChain(arbre, a.cle) : null
    parents.set(a.cle, chaine && chaine.length > 1 ? chaine[chaine.length - 2] : null)
  }

  const parCdRef = new Map<number, AncreArbre>()
  for (const a of ancres) if (a.cdRef !== null) parCdRef.set(a.cdRef, a)

  const lignes: LigneCouleurFixee[] = epingles.map((e) => {
    const ancre = parCdRef.get(e.cd_ref) ?? null
    return { cdRef: e.cd_ref, couleur: e.couleur, ancre, rendue: ancre ? (rendues.get(ancre.cle) ?? null) : null }
  })

  const ressemblances: Array<[AncreArbre, AncreArbre]> = []
  const vues = new Set<string>()
  for (const { ancre, rendue } of lignes) {
    if (!ancre || !rendue) continue
    const parent = parents.get(ancre.cle)
    for (const soeur of ancres) {
      if (soeur.cle === ancre.cle || parents.get(soeur.cle) !== parent) continue
      const autre = rendues.get(soeur.cle)
      if (!autre || deltaEOk(hexToOklch(rendue), hexToOklch(autre)) >= SEUIL_RESSEMBLANCE) continue
      const paire = [ancre.cle, soeur.cle].sort().join('|')
      if (vues.has(paire)) continue
      vues.add(paire)
      ressemblances.push([ancre, soeur])
    }
  }
  return { lignes, ressemblances, rendues, parents }
}
