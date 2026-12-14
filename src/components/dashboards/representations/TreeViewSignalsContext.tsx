// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { createContext, useContext } from 'react'
import type { SupraCoord } from './types'

/**
 * Story `backlog-arbre-table-depliage-initial` — **canal du container `/especes` vers l'ÉTAT DE
 * VUE des représentations.** Provider posé par `EspecesPageClient` (desktop ET mobile).
 *
 * Une seule question : *« qu'est-ce que le container demande à l'arbre de MONTRER ? »*
 *  - `selectedSpecies` : révéler la lignée de l'espèce active de la zone 5 (lu par la TABLE) ;
 *  - `resetNonce` : revenir à la position de base, geste « remets tout à zéro » (lu par la TABLE) ;
 *  - `racineVue` / `onZoomNode` : la racine d'où le dessin est regardé, et le geste qui la pose
 *    (story `backlog-especes-vue-derivee-du-filtre-1`, D1). Lus par l'EMPILEMENT, le RAYONNEMENT
 *    et, depuis `backlog-especes-vue-derivee-du-filtre-2`, la COURONNE ; et par la TABLE pour
 *    l'équivalent clavier du double clic (Maj+Entrée, M8).
 *
 * ⚠️ **Les trois autres représentations ignorent ce canal** (Arbre, Mosaïque, Galaxie) :
 * `racineVue` et `onZoomNode` leur restent neutres. Maj+Entrée sous l'une d'elles pose quand même
 * une racine (M5 : le zoom est un état de la PAGE), qu'une représentation qui la lit dessinera au
 * passage (C6 de la story 2).
 *
 * ⚠️ **La racine de zoom n'est PAS dans Zustand, et c'est pour cela qu'elle voyage ici.** Elle vit
 * à la PAGE (un `useState`) parce que `RepresentationHost` remonte la représentation à chaque
 * changement (`key={repr}`) : un état local mourrait à la bascule, alors que le zoom doit survivre
 * au changement de représentation (M5). Et elle n'a rien à faire dans le store global : c'est un
 * état de présentation, contraint par le filtre, jamais une sélection (doctrine P1/INV-A).
 *
 * Le problème qu'il résout : cliquer une card d'espèce pose un `activeNode` de rang `'espece'`.
 * Or `RepresentationProps.activeSelection` est typée `SupraCoord | null` — le contrat 23-1
 * **interdit au compilateur** d'y loger une espèce (3 canaux orthogonaux : filtrer le supra /
 * naviguer vers l'espèce / survoler). La table ne savait donc rien de la sélection, et restait
 * repliée pendant que le fil d'Ariane, lui, descendait jusqu'à la famille.
 *
 * ⭐ **Pourquoi un Context — les trois autres voies sont écartées, nommément :**
 *
 * | Voie | Verdict |
 * |---|---|
 * | Élargir `RepresentationProps` | ⚠️ Compile, mais modifie le contrat des 7 reprs pour les besoins d'une seule — axe INV-B |
 * | Élargir `activeSelection` à `NodeCoord` | ⛔ Détruit l'invariant encodé par le type (« une espèce ne peut pas habiter la sélection ») et rouvre les branches mortes `kind === 'species'` que 23-1 a fermées |
 * | Prop sur `RepresentationHostProps`, forwardée | ⛔ Le host devrait savoir QUI en a besoin ⇒ `if (repr === 'table')` ⇒ viole INV-A |
 * | ✅ **Ce Context** | Zéro modification du contrat, zéro modification du host, INV-A et INV-B intacts |
 *
 * **Précédent exact, mêmes fichiers voisins** : `RadialDepthContext` (26-11, D4) et
 * `ZoomBoundsContext` (26-15) — un contexte présentationnel local, consommé par le seul concerné.
 *
 * ⚠️ **UN SEUL contexte pour les deux signaux, pas deux.** Ils répondent à la même question et
 * voyagent ensemble ; deux providers, c'est quatre balises à câbler (desktop × mobile) et deux
 * gardes à écrire — donc deux occasions d'en oublier une sur un viewport, le piège déjà rencontré
 * ici même pour `ZoomBoundsProvider` et pour le gate « À propos ».
 *
 * ⚠️ **RÉVÉLER N'EST PAS SÉLECTIONNER.** Ce canal ne porte QUE du dépliage : il ne pose aucun
 * `aria-current`, n'émet aucun `onFilterNode` et ne touche pas au cross-filter. Lui faire marquer
 * la ligne famille ferait mentir la table (la sélection, c'est l'espèce — qui n'y figure pas) et
 * divergerait du dendrogramme, qui ne marque rien non plus.
 */
export interface TreeViewSignals {
  /** `cd_ref` de l'espèce active (zone 5), ou `null` si la sélection courante n'est pas une espèce. */
  selectedSpecies: number | null
  /**
   * Compteur d'ÉPOQUE du geste « remets tout à zéro » (poubelle du header arbre **et** segment
   * racine « Vivant » du fil d'Ariane — `handleClearAll` est leur source unique). Toute valeur
   * DIFFÉRENTE de la précédente ramène la table à sa position de base.
   *
   * ⚠️ **Un compteur, pas un booléen ni une inférence sur « tout est redevenu `null` ».** Le
   * booléen exigerait un accusé de réception (qui le remet à `false` ? le container ne sait pas
   * quand la table a lu). Et l'inférence attraperait aussi le **toggle-off** d'un nœud — re-cliquer
   * la ligne active émet `null` — donc replierait tout l'arbre sur un geste ordinaire que
   * personne n'a demandé. Le reset est un geste VISÉ : il s'annonce, il ne se devine pas.
   */
  resetNonce: number
  /**
   * Racine EFFECTIVE de la vue (`racineEffective`, `src/lib/especes/vueArbre.ts`), `null` = vue
   * globale. Déjà contrainte par le filtre : une valeur non nulle implique un filtre posé sur ce
   * taxon ou l'un de ses descendants. Le consommateur l'applique telle quelle, il ne la re-dérive
   * jamais.
   */
  racineVue: SupraCoord | null
  /**
   * Geste « sélectionne ET explore » (double clic d'un nœud forable, Maj+Entrée dans la table) :
   * pose le filtre sur `coord` et la racine de zoom sur lui. Jamais un toggle (M3).
   */
  onZoomNode: (coord: SupraCoord) => void
}

/** No-op GELÉ de module (identité stable, même leçon que la constante ci-dessous). */
const AUCUN_ZOOM = (): void => {}

/**
 * ⚠️ Constante GELÉE de module, jamais un littéral inline en position de défaut : un objet recréé
 * à chaque rendu changerait l'identité de `value` et re-rendrait le consommateur pour rien (leçon
 * `AUCUN_MAX_ZOOM`, `EspecesPageClient`).
 */
export const AUCUN_SIGNAL_VUE: TreeViewSignals = Object.freeze({
  selectedSpecies: null,
  resetNonce: 0,
  racineVue: null,
  onZoomNode: AUCUN_ZOOM,
})

const TreeViewSignalsContext = createContext<TreeViewSignals>(AUCUN_SIGNAL_VUE)

export function TreeViewSignalsProvider({
  signals,
  children,
}: {
  signals: TreeViewSignals
  children: React.ReactNode
}) {
  return <TreeViewSignalsContext.Provider value={signals}>{children}</TreeViewSignalsContext.Provider>
}

/**
 * Signaux d'état de vue. Hors provider (montage isolé d'une repr, tests d'intégration `/especes`
 * rendus sans provider) ⇒ `AUCUN_SIGNAL_VUE` — jamais un throw, et le comportement est exactement
 * celui d'avant ce canal.
 */
export function useTreeViewSignals(): TreeViewSignals {
  return useContext(TreeViewSignalsContext)
}
