// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * État gardé en mémoire pour tout le processus serveur : pool de connexions, caches à durée de vie.
 * Une variable de module ne suffit pas : le compilateur de Next fabrique plusieurs copies d'un
 * même module dans un processus (routes API d'un côté, pages et actions serveur de l'autre), et
 * une invalidation faite dans une copie n'atteindrait pas l'autre.
 * Détail et preuve : docs/data-loading.md, « État de processus ».
 */
const REGISTRE = Symbol.for('observatoire.etatProcessus')

type Porteur = { [REGISTRE]?: Map<string, unknown> }

/**
 * Rend l'état rangé sous `cle`, créé au premier appel du processus.
 * Une clé par module, jamais réutilisée : deux modules sous la même clé partageraient leur état.
 */
export function etatProcessus<T>(cle: string, creer: () => T): T {
  const porteur = globalThis as Porteur
  const registre = (porteur[REGISTRE] ??= new Map<string, unknown>())
  if (!registre.has(cle)) registre.set(cle, creer())
  return registre.get(cle) as T
}

/**
 * Oublie tout l'état du processus. Réservé aux tests : une copie de module déjà chargée garde
 * l'état qu'elle a reçu, seule une copie rechargée ensuite en reçoit un neuf.
 */
export function viderEtatProcessus(): void {
  ;(globalThis as Porteur)[REGISTRE]?.clear()
}
