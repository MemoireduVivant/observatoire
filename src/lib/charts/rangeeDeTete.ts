// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les cases de la RANGÉE DE TÊTE du chipset « Statistiques » groupé (story `backlog-sommaire-11a`,
 * AC5) : les bandeaux de chiffres clés, jamais rangés dans un groupe titré.
 *
 * Elle vivait dans `sections.ts` (`CLES_HORS_SOMMAIRE`) ; elle en sort avec la rangée de tête, pour
 * que le chipset ne lise plus ce module, réduit à une proposition de départ. `sections.ts` la
 * réutilise pour sa proposition, sans la recopier.
 *
 * ⛔ **Ce sont des cases bien réelles** : `kpiCards` est une entrée pleine de `STATS_REGISTRY`,
 * `fiche.kpi` est `userToggleable`. Les filtrer ferait disparaître le seul contrôle du visiteur sur
 * le bandeau, sans qu'aucun test ne rougisse.
 */
export const CLES_RANGEE_DE_TETE: ReadonlySet<string> = new Set<string>(['kpiCards', 'fiche.kpi'])
