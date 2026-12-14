// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LE RANG DU DÉGRADÉ DES STATISTIQUES AFFICHÉES (story `backlog-sommaire-17`, consensus 5) : calculé
 * UNE fois, sur la liste des cases cochées du chipset dans l'ordre affiché, et lu par le chipset, le
 * sommaire flottant, le menu de la page, l'arbre du bandeau latéral et la page. Sans lui, une même
 * statistique aurait une couleur par surface.
 *
 * ⛔ **Aucune formule ici** : la rampe est `chipColorAt`, source unique déjà lue par les pastilles de
 * filtre. Ce module ne fait que poser l'index et le total. Module feuille : ni React, ni store.
 */
import { chipColorAt } from '@/lib/filterChipColor'

/** La place d'une statistique dans le dégradé : `index` à partir de 0, sur `total` affichées. */
export interface RangDegrade {
  readonly index: number
  readonly total: number
}

/**
 * Le rang de chaque clé de `ordre`. Une clé répétée garde sa première place et ne compte qu'une fois
 * dans `total`.
 */
export function rangsDuDegrade(ordre: readonly string[]): ReadonlyMap<string, RangDegrade> {
  const distinctes = [...new Set(ordre)]
  return new Map(distinctes.map((cle, index) => [cle, { index, total: distinctes.length }]))
}

/**
 * Le fond d'une case cochée ou d'une pilule enfoncée. Sans rang (une pilule enfoncée absente de la
 * liste, ce qui ne doit pas arriver) : le milieu du dégradé.
 */
export function fondDuRang(rang: RangDegrade | undefined): string {
  return rang ? chipColorAt(rang.index, rang.total) : chipColorAt(0, 1)
}
