// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **Surface d'accueil** d'un bloc de fiche — `'fiche'` (la page routée) ou `'cadre'` (le
 * « cadre 2 » de `/especes?repr=table`). Story `backlog-cadre-statuts-b`.
 *
 * ⚠️ **Pourquoi un module partagé plutôt qu'un couple type/helper recopié dans chaque bloc.**
 * Le mécanisme du variant a exactement UN piège, et il est déjà documenté sur son premier
 * porteur (`EspeceKpiCards`, `classesFor`) : `TABLE[variant].xxx` **nu** lève un
 * `TypeError: Cannot read properties of undefined` pour toute valeur hors union — appelant JS
 * non typé, prop sérialisée, variant retiré d'un côté seulement. C'est le seul chemin qui
 * CRASHE au lieu de dégrader, et les blocs concernés sont montés par des pages de production.
 * Recopier le repli dans chaque bloc, c'est parier que la copie n°3 y pensera aussi.
 *
 * ⛔ **`'fiche'` est le DÉFAUT, et il est le rendu HISTORIQUE, à la classe près.** Les pages
 * `/espece/[cd_ref]` et `/taxon/[rang]/[id]` ne passent jamais cette prop : leur rendu ne doit
 * pas bouger d'un pixel. Un défaut basculé par mégarde repeindrait deux pages de production
 * sans qu'aucun test de libellé ne rougisse — d'où la garde par COMPARAISON DE HTML
 * (`BlocsStatuts.variant.test.tsx`, clone d'`EspeceKpiCards.variant.test.tsx`).
 *
 * ⚠️ **Type SÉPARÉ de `KpiVariant`, malgré une union identique.** Les deux unions ont le même
 * contenu aujourd'hui et n'ont aucune raison de bouger ensemble : le jour où les cartes KPI
 * gagnent une troisième surface (un embed, une impression), rien ne dit que les blocs statuts
 * la gagnent aussi. Les fusionner ferait de chaque ajout d'un côté une obligation de l'autre.
 */
export type BlocVariant = 'fiche' | 'cadre'

/**
 * Résout la ligne de table d'un variant, **avec repli sur `'fiche'`** (cf. docblock).
 *
 * Générique parce que chaque bloc décrit sa propre peinture : la table n'a pas la même forme
 * chez `BlocStatutsEspece` (une card, un titre) et chez `BlocRepartitionLr` (une card, un
 * titre, une rangée d'en-tête, une clé de section). Ce qui est partagé, c'est le REPLI.
 */
export function variantStyles<T>(table: Record<BlocVariant, T>, variant: BlocVariant): T {
  // ⛔ **`table[variant] ?? table.fiche` NE SUFFIT PAS, et son échec est muet** (relevé en revue
  // adverse le 2026-08-06, mutation exécutée). `??` ne rattrape que `null`/`undefined` : pour
  // `'constructor'`, `'toString'`, `'valueOf'`, `'hasOwnProperty'`, `'__proto__'` — c'est-à-dire
  // exactement le genre de chaîne que produit un appelant JS non typé ou une prop désérialisée —
  // la table remonte la chaîne de PROTOTYPES et rend une valeur TRUTHY, donc le repli est sauté.
  // Le bloc rendait alors une card sans classe et sans titre : pas un crash, mais pas non plus le
  // rendu historique que ce module existe pour garantir. On teste donc la propriété PROPRE.
  return Object.prototype.hasOwnProperty.call(table, variant) ? table[variant] : table.fiche
}
