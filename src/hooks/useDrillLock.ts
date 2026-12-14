// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Point de passage UNIQUE de la vue figée (`?lock=1`) pour les dashboards qui portent un
 * drill-stack LOCAL — c'est-à-dire un `useState` de navigation parallèle au store.
 *
 * ## Pourquoi ce hook existe
 * La garde de la vue figée vit dans le store (`filtersSlice.ts` : `applyFilterEvent`,
 * `setTaxoFocus`, `setLineageFocus`, `applyYearRangeEvent` retournent `{}` quand
 * `isViewLocked`). Elle n'attrape donc que ce qui passe PAR le store.
 *
 * Sur 13 dashboards qui exposent `onDrillChange`, 11 dérivent leur drill des FILTRES via
 * `useDrillBack` : le filtre étant refusé en vue figée, leur drill est gardé par construction.
 * Les deux exceptions — `TreeTaxonomique` (`drillPath`) et `TreemapTaxonomique` (`drillStack`)
 * — maintiennent leur navigation en état local, invisible du store : leur clic re-rootait la
 * visualisation malgré le verrou, et comme le bouton « ← retour » est masqué en vue figée
 * (`ZoneDashboards.tsx`), le visiteur descendait sans pouvoir remonter.
 *
 * ## ⚠️ La garde va sur le GESTE, jamais sur l'écriture d'état
 * Consommer ce hook signifie : sortir en tête du **handler de clic**. Il ne faut SURTOUT PAS
 * envelopper `setDrillPath`/`setDrillStack` eux-mêmes, ni le setter derrière un wrapper gardé.
 * Ces setters portent aussi des écritures DÉRIVÉES qui doivent rester actives en vue figée :
 *
 *   - auto-drill quand les filtres réduisent l'arbre à une chaîne linéaire ;
 *   - reset quand le nœud drillé disparaît d'un changement de filtres ;
 *   - reset au changement de territoire.
 *
 * Ce sont précisément elles qui RENDENT la vue que l'auteur du lien a figée. Les neutraliser
 * ferait s'ouvrir un lien figé sur *Lepidoptera* à l'arbre entier — sans erreur, sans trace :
 * une vue partagée qui ne tient plus sa promesse.
 *
 * ## Portée
 * Territoire uniquement. `setIsViewLocked` n'a qu'un call-site (`TerritoirePageClient`) : le
 * monde `/especes` n'est jamais verrouillé, et le `isEspeceMode` de `TreeTaxonomique` n'est
 * donc pas concerné (le hook y vaut `false` en permanence, sans effet).
 *
 * ## Verrou
 * `drillLock.garde.test.ts` interdit qu'un dashboard déclare un drill local sans passer par
 * ici. Valve d'exemption : commentaire `drill-lock-exempt: <raison>` — portée **FICHIER**,
 * pas ligne (la faute est une propriété du fichier : « ce fichier déclare un drill local sans
 * consulter la garde »). ⚠️ Conséquence à connaître avant de poser une valve : elle exempte le
 * fichier ENTIER, y compris un drill local ajouté plus tard dedans. Préférer corriger.
 */

import { useAppStore } from '../store/useAppStore'

/**
 * @returns `true` quand la vue est figée — le geste de drill doit alors être inerte.
 */
export function useDrillLock(): boolean {
  // Sélecteur fin (pattern `useChartInteractions`) : le hook ne dépend que du verrou, et n'a
  // donc aucune raison de s'abonner au store entier.
  // ⚠️ N'y voir AUCUN gain de rendu aujourd'hui : les deux consommateurs appellent par ailleurs
  // `useAppStore()` SANS sélecteur, donc ils re-rendent déjà sur tout. Ce hook ajoute une
  // seconde souscription, il n'en retire pas une. Le jour où on optimisera ces composants, le
  // travail reste entier — ne pas lire cette ligne comme « c'est déjà fait ».
  return useAppStore(s => s.isViewLocked)
}
