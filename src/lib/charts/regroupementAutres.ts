// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Pliage « Autres » d'un camembert (story `backlog-vue-tableau-4`, D4-3). Il vivait dans
 * `PieGroupesPresentation` : il en sort pour que la Vue tableau plie comme le graphique (D-VT1,
 * mêmes regroupements). La présentation l'appelle pour dessiner ; `projeterTable` l'appelle quand le
 * contexte porte `regroupementAutres` (donnée du descripteur, jamais une branche par clé de stat).
 *
 * Module PUR.
 */

/** Seuil du camembert des groupes : une part sous 2 % du total rejoint « Autres ». */
export const SEUIL_AUTRES = 0.02

/** Identifiant (et libellé) de la marque composite. */
export const ID_AUTRES = 'Autres'

export interface Regroupable {
  id: string
  value: number
  label?: string
}

/** La marque composite : la somme de ses membres, qu'elle garde pour la table (ancêtres). */
export interface MarqueAutres<T> {
  id: typeof ID_AUTRES
  label: typeof ID_AUTRES
  value: number
  regroupe: true
  membres: T[]
}

/**
 * Plie les marques dont la part du total est sous `seuil` en une marque « Autres », poussée en
 * dernier ; l'ordre des autres marques est conservé. Total nul : aucune marque. Des membres tous
 * nuls ne dessinent pas de secteur : pas de marque « Autres » (comportement du graphique).
 */
export function regrouperAutres<T extends Regroupable>(data: readonly T[], seuil: number): Array<T | MarqueAutres<T>> {
  const total = data.reduce((s, d) => s + d.value, 0)
  if (total === 0) return []
  const gardees: Array<T | MarqueAutres<T>> = []
  const membres: T[] = []
  for (const d of data) {
    if (d.value / total < seuil) membres.push(d)
    else gardees.push(d)
  }
  const somme = membres.reduce((s, d) => s + d.value, 0)
  if (somme > 0) gardees.push({ id: ID_AUTRES, label: ID_AUTRES, value: somme, regroupe: true, membres })
  return gardees
}
