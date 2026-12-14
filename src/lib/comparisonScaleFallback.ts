// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Repli d'échelle du mode comparaison — DÉCISION UNIQUE, pour tout graphique qui consomme
 * `useComparisonScale`.
 *
 * ⚠️ Sans compte, délibérément (story 28-4.2, D5) : la rédaction d'origine nommait « les 9
 * graphiques (+ `BumpStatutsLR`) », et le premier ajout de consommateur l'a rendue fausse
 * sans que rien ne rougisse. La liste qui fait foi est celle de la garde de câblage,
 * `src/lib/__tests__/comparisonScaleFallbackCablage.test.ts`.
 *
 * ⚠️ Module PUR, volontairement HORS de `src/contexts/ComparisonScaleContext.tsx` : ce
 * fichier-là est `'use client'` et porte un provider React, alors que la décision de repli
 * doit rester importable par n'importe quoi, y compris un test unitaire sans React. Même
 * discipline que `betaFlags.ts` vs `betaFeatures.ts`, ou `appModeCore.ts` vs `appMode.ts`.
 *
 * ⚠️ Ce que ce module remplace : TROIS idiomes inlinés qui traitaient l'absence de valeur
 * partagée de trois façons différentes — `… ? sharedMax : 'auto'` (6 sites, dont le Scatter
 * deux fois), `sharedMax ?? localMax` (PhenoLine, Bump), `… ? sharedMax : localMax`
 * (TopEspeces). Aucun n'était un choix : c'était de la sédimentation, et elle se voyait
 * côte à côte sur la page comparaison — un clic, trois rendus.
 *
 * ⚠️ Ne PAS réinliner un quatrième idiome « juste pour ce graphique-là ». Le point de tout
 * ceci est qu'il n'existe qu'un seul endroit où la question est tranchée.
 */

/** Ce qu'une échelle Nivo linéaire accepte comme `max`. */
export type ScaleMax = number | 'auto'

/**
 * Le repli, tranché une fois (story B1, décision D2) :
 *
 * 1. `sharedMax` exploitable ⇒ il gagne. Chemin nominal, de loin le plus fréquent.
 * 2. sinon `localMax > 0` ⇒ **`localMax`**, et surtout PAS `'auto'`. `'auto'` laisse Nivo
 *    recalculer une échelle locale pendant un cycle : l'axe SAUTE puis REVIENT. C'est le
 *    pire mouvement possible en comparaison, parce qu'un axe qui bouge est exactement le
 *    signal « la donnée a changé » — et ici elle n'a pas changé. `localMax` fait partir
 *    l'axe de sa propre donnée et le laisse grandir vers l'échelle commune : un mouvement,
 *    dans un seul sens, une fois.
 * 3. sinon ⇒ `'auto'`. Le seul cas survivant : les **deux colonnes vides**, où il n'y a
 *    plus rien à partager et où Nivo doit bien inventer un domaine. Ce module est le seul
 *    endroit qui en décide.
 *
 * ⚠️ La garde `> 0` sur `sharedMax` est conservée bien que `registryMax` ne rende jamais
 * `0` : le helper doit rester vrai tout seul, sans dépendre d'une propriété de son
 * appelant. Les non-finis (`NaN`, `±Infinity`) sont traités comme absents des deux côtés —
 * un `max: NaN` arrivant jusqu'à d3 donne un cadre vide ou un domaine inversé, sans erreur.
 */
export function resolveScaleMax(sharedMax: number | undefined, localMax: number): ScaleMax {
  if (sharedMax !== undefined && Number.isFinite(sharedMax) && sharedMax > 0) return sharedMax
  if (Number.isFinite(localMax) && localMax > 0) return localMax
  return 'auto'
}

/**
 * Même décision, porte NUMÉRIQUE — pour les échelles qui ne savent pas dire `'auto'`.
 *
 * ⚠️ Premier appelant : l'échelle **log** de `BumpStatutsLR`, dont la
 * présentation reçoit `yMax: number` et calcule `max: yMax * 1.2` sous `min: 0.8`. Y faire
 * transiter `'auto'` donnerait `'auto' * 1.2` = `NaN`, donc `domain([0.8, NaN])` sur un
 * `scaleLog` d3 : cadre vide ou domaine inversé, silencieusement (vérification AC6).
 * Autres appelants : les graduations calculées (`ticksPour`, story
 * `backlog-mobile-6-axes-lisibles`), qui ont besoin du max de l'axe en nombre, plancher `0`.
 *
 * `plancher` appartient à l'APPELANT, pas à ce module : lui seul sait ce que vaut « pas de
 * donnée » sur son axe (pour Bump, le `10` de son propre `useState`). Le module tranche
 * QUI gagne ; il n'invente pas de valeur d'axe pour un graphique qu'il ne connaît pas.
 */
export function resolveScaleMaxNumerique(
  sharedMax: number | undefined,
  localMax: number,
  plancher: number,
): number {
  const resolu = resolveScaleMax(sharedMax, localMax)
  return resolu === 'auto' ? plancher : resolu
}
