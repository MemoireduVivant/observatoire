// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story prep-postEpic10-3 (option C « éventail tronqué »)
 * — cœur **pur** de la troncature du niveau FAMILLE de l'arbre du vivant `/especes`.
 *
 * Problème : une grosse ordre (Coleoptera, Lepidoptera… ≈ 130–200 familles) déploierait
 * des centaines de nœuds SVG d'un coup → gel du navigateur. On garde l'éventail (lisibilité
 * du pattern « clic = éventail des enfants ») mais on ne rend que les `cap` familles les
 * plus observées, plus un nœud agrégat « … +X autres ». Les familles de la **lignée** du
 * focus (ex. la famille cliquée, même rare) sont **toujours** conservées via `keep`.
 *
 * Isolé ici (sans React/DOM) pour être déterministe et testé, réutilisable par une future page `/arbre` plein écran (ex-Epic 11, dissous 2026-06-05).
 */

export interface FanChild {
  name: string
  level?: number
  value?: number
}

export interface TruncatedFan<T> {
  /** Top `cap` enfants (par `value` décroissant) + tout enfant forcé par `keep`. */
  kept: T[]
  /** Nombre d'enfants repliés dans l'agrégat « … +X autres » (0 ⇒ pas d'agrégat). */
  restCount: number
  /** Somme des `value` des enfants repliés (alimente la `value` du nœud agrégat). */
  restValue: number
}

/**
 * Garde les `cap` enfants de plus forte `value`, plus tout enfant satisfaisant `keep`
 * (lignée du focus → jamais tronquée). Les enfants restants sont agrégés (`restCount`,
 * `restValue`). Si `children.length <= cap`, renvoie tout sans agrégat. Pur (testé).
 *
 * Tri stable-insensible : on copie avant `sort` (pas de mutation de l'entrée).
 */
export function truncateFan<T extends FanChild>(
  children: readonly T[],
  cap: number,
  keep: (child: T) => boolean = () => false
): TruncatedFan<T> {
  if (cap < 0) cap = 0
  if (children.length <= cap) {
    return { kept: [...children], restCount: 0, restValue: 0 }
  }
  const sorted = [...children].sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
  const kept: T[] = []
  let restCount = 0
  let restValue = 0
  for (const child of sorted) {
    if (kept.length < cap || keep(child)) {
      kept.push(child)
    } else {
      restCount += 1
      restValue += child.value ?? 0
    }
  }
  return { kept, restCount, restValue }
}
