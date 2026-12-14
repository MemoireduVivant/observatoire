// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-vue-derivee-du-filtre-2` (C4) : **la lecture de compatibilité de
 * `?open=`.** Module PUR : aucun React, aucun DOM, aucun `pool`.
 *
 * De 26-11 à cette story, la Couronne écrivait son dépliage dans l'URL (`?repr=radial&open=
 * Animalia/Insecta`, un `pushState` par dépliage). Des liens de cette forme ont pu circuler. Ils
 * doivent continuer d'ouvrir **quelque chose de juste**, sans que le paramètre survive :
 *  - la page (`EspecesPageClient`) le lit UNE fois, dès que son arbre est construit ;
 *  - s'il désigne un nœud forable, la page pose le filtre ET la racine de zoom (l'invariant de la
 *    story 1 « vue zoomée ⇒ filtre posé » l'exige, l'ancien lien ne filtrait pas) ;
 *  - dans tous les cas, `open=` est retiré de l'adresse par `replaceState`.
 *
 * ⛔ **Plus aucun code n'ÉCRIT `?open=`.** La décision du 2026-09-24 est « aucun
 * paramètre d'URL » pour l'état de vue. Le partage d'une vue filtrée passe par `lienVueEspeces.ts`
 * (lien fabriqué au clic sur « Partager », lu une fois à l'arrivée puis retiré), qui GAGNE sur
 * `open=` quand un lien porte les deux. Ne pas réintroduire d'écriture ici « pour la symétrie ».
 */
import type { SupraCoord } from '@/components/dashboards/representations/types'
import type { TaxonDatum } from './buildTaxoTree'
import { isDrillableNode, nodeCoordOf } from './partitionLayout'
import { trouverParChemin } from './radialTreeAdapter'

/** Nom du paramètre hérité. Aussi retiré par `handleReprChange` (seconde porte de sortie). */
export const OPEN_PARAM = 'open'

/** Lit `?open=` dans une chaîne de recherche. Pur, testable sans DOM. */
export function parseOpenParam(search: string): string | null {
  const v = new URLSearchParams(search).get(OPEN_PARAM)
  // ⚠️ Une chaîne vide n'est pas un chemin : `?open=` seul vaut « rien à ouvrir ».
  // ⚠️ **On rend la valeur TRIMMÉE, pas la brute** (code-review 26-11) : décider la vacuité sur
  // `v.trim()` puis propager `v` rendait `' Animalia'` pour `?open=%20Animalia`, un chemin qui ne
  // résout jamais.
  const propre = v?.trim() ?? ''
  return propre === '' ? null : propre
}

/**
 * Coordonnée du filtre désignée par un chemin hérité, ou `null` : chemin périmé, segment vide,
 * famille (D2 : une famille ne devient jamais racine), « Inconnu » (ni filtrable ni forable),
 * nœud sans enfant. Jamais un throw, jamais une coordonnée qui ferait rendre une vue vide.
 *
 * Résolution segment par segment, par `name`, règne d'abord : c'est le format que 26-11 écrivait.
 */
export function coordDepuisOpenHerite(root: TaxonDatum | null, chemin: string): SupraCoord | null {
  if (!root) return null
  const cible = trouverParChemin(root, chemin)
  if (!cible) return null
  const { node, level } = cible
  if (node.isUnknown === true || !node.children?.length) return null
  if (!isDrillableNode({ isUnknown: false, level })) return null
  return nodeCoordOf(node.name, level)
}

/**
 * L'URL courante sans `open=`. Pur : rend la chaîne, n'écrit rien.
 *
 * ⚠️ **Part de l'URL COMPLÈTE et ne retire QUE ce paramètre** (garantie BAS-1bis, D8, portée
 * jusqu'ici par `serializeOpenParam`) : `preview` y reste présent et UNIQUE. ⛔ Ne jamais
 * reconstruire l'URL depuis une liste blanche de paramètres connus : le preview disparaîtrait de
 * la barre d'adresse, et un doublon `?preview=a&preview=b` est refusé EN BLOC par le middleware.
 */
export function urlSansOpen(href: string): string {
  const url = new URL(href)
  url.searchParams.delete(OPEN_PARAM)
  return url.toString()
}
