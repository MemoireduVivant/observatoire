// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Mapping mutualisé `config admin → SortableItem[]` (story
 * backlog-admin-parite-personnaliser-icone-titre, D15) — module PUR, client-safe.
 *
 * Les deux mondes (`stats_config` territoire, `visu_config` fiche) ont des BACKENDS et des
 * FORMES non transposables (D12 : `enabled` n'a pas de sens en fiche, `min_rang` pas en
 * territoire) — ils ne sont donc pas fusionnés. Mais ils partagent une règle, et une seule :
 *
 *     DÉCORATION : override admin  >  défaut du registre du monde  >  vide
 *
 * C'est exactement là que naissent les divergences silencieuses entre mondes — une cascade
 * recopiée à deux endroits dérive à la première correction faite d'un seul côté, et l'échec
 * est MUET (l'écran affiche un défaut au lieu d'un override, rien ne casse). Elle vit donc
 * ici, une seule fois, et chaque monde se contente de fournir sa `Map` de défauts.
 *
 * ⚠️ `label` retombe en `??` (nullish) et NON en `||` (falsy) : côté territoire, un `label`
 * explicitement vidé et enregistré est une valeur de l'admin, pas une absence — la remplacer
 * par le titre du registre changerait le comportement existant. Côté fiche, l'absence est
 * représentée par la CLÉ MANQUANTE dans `visu_config.label` (le writer n'y persiste jamais
 * de chaîne vide), si bien que « vider le champ = revenir au défaut » reste vrai.
 */
import type { SortableItem } from '@/components/admin/SortableToggleList'

/**
 * Un item de l'écran Graphiques **sans `order`** (story `backlog-sommaire-14a`) : l'ordre vient du
 * monde résolu de `layout_config`, posé à l'affichage seulement. Un `order` porté par l'item
 * partirait au lot avec lui, et l'écran n'écrit plus jamais `order`.
 */
export type ItemGraphique = Omit<SortableItem, 'order'>

/** Décoration DÉFAUT d'une clé, telle que la déclare le registre de son monde. */
export interface DecorationDefault {
  /** Nom d'icône Lucide du registre (`STATS_REGISTRY.icon` / `FicheVisuEntry.icon`). */
  icon?: string
  /** Titre du registre (`STATS_REGISTRY.title` / `ficheVisuRegistryLabel`). */
  title?: string
}

/** Ce qu'une entrée de config doit exposer pour être décorable. Le reste est world-specific. */
export interface DecorableEntry {
  key: string
  label?: string
  icone?: string
  titre_alt?: string
}

/**
 * Projette des entrées de config en `SortableItem[]`.
 *
 * @param entries  entrées ORDONNÉES de la config du monde
 * @param defaults `key → {icon, title}` du registre de ce monde
 * @param extras   champs propres au monde (`enabled`, disponibilité, seuil de rang…),
 *                 fournis par l'appelant : c'est la partie qui n'est PAS mutualisable (D12)
 */
export function toSortableItems<E extends DecorableEntry>(
  entries: E[],
  defaults: Map<string, DecorationDefault>,
  extras: (
    entry: E,
    index: number,
  ) => Omit<ItemGraphique, 'key' | 'label' | 'icone' | 'titre_alt' | 'defaultIconKey' | 'defaultTitle'>,
): ItemGraphique[] {
  return entries.map((entry, index) => {
    const def = defaults.get(entry.key)
    return {
      ...extras(entry, index),
      key: entry.key,
      label: entry.label ?? def?.title ?? entry.key,
      icone: entry.icone,
      titre_alt: entry.titre_alt,
      defaultIconKey: def?.icon,
      defaultTitle: def?.title,
    }
  })
}
