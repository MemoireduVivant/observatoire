// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau PUR de la recherche par ancien nom (story `backlog-recherche-anciens-noms`), sans
 * `pool` : importé par la route ET par le hook client. Une seule valeur de seuil, sinon le
 * client interrogerait la route pour une saisie qu'elle refuse (ou l'inverse).
 */
export const ANCIENS_NOMS_Q_MIN = 3

/**
 * Échappe les jokers d'`ILIKE` (`%`, `_`) et le caractère d'échappement lui-même (`\`,
 * l'échappement par défaut de PostgreSQL). L'antislash est traité EN PREMIER, sinon les
 * antislashs ajoutés devant `%` et `_` seraient doublés à leur tour.
 */
export function echapperMotifIlike(q: string): string {
  return q.replace(/\\/g, '\\\\').replace(/[%_]/g, (c) => `\\${c}`)
}

/**
 * Paramètres de la requête : `$1` = sous-chaîne (même sémantique que la recherche directe du
 * client, sert à écarter les espèces qu'elle trouve déjà) ; `$2` / `$3` = l'ancien nom
 * COMMENCE par la saisie, ou l'un de ses mots commence par elle.
 * ⛔ Jamais la sous-chaîne pour l'ancien nom (mesuré sur une base réelle le 2026-09-24) : « Rana »
 * rendait *Acleris centrana*, *Apis veterana*… sous la mention « anciennement », et ces
 * lignes prenaient les 20 places avant *Rana esculenta*.
 */
export function motifsAnciensNoms(q: string): [string, string, string] {
  const e = echapperMotifIlike(q)
  return [`%${e}%`, `${e}%`, `% ${e}%`]
}
