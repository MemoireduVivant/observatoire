// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LE MOTIF DE LA FORME NÉGATIVE DE GABARIT — rideau G11(b) de 28-1.4, partagé depuis 28-3.5.
 *
 * ⛔ **Il vit ici parce que DEUX gardes l'emploient**, et qu'une copie de motif est la façon la
 * plus discrète de perdre une garde. Relevé en revue adverse de 28-3.5 : la « sonde de mutation »
 * de l'AC2 avait redéclaré sa propre version, `/\bgabarit\s*!==?\s*'(petit|moyen|large)'/`, qui
 * ne couvrait **qu'une** des trois écritures et exigeait de surcroît que la variable s'appelle
 * `gabarit`. Elle prétendait donc prouver que **le rideau** mord, en exerçant une copie locale
 * plus faible que lui — c'est-à-dire exactement le duplicata de motif que la même story avait
 * interdit ailleurs en créant `motifsHauteurViewport.ts`.
 *
 * ⚠️ **Pourquoi trois formes.** `useGabarit()` est tri-état et rend `null` au SSR et au premier
 * rendu client. Toute écriture négative fait donc monter la variante étroite **sur `null`**,
 * c'est-à-dire sur un poste de bureau, le temps d'une frame — le défaut le plus cher de 28-3.3.
 * Les deux jumelles `Yoda` et `!(x === …)` ont été ajoutées en revue adverse de cette story-là :
 * la première version ne voyait que `!==`.
 *
 * ⚠️ **Ce que le motif ne verra jamais**, et qu'aucune regex ne verra : la branche `else`
 * (`if (g === 'large') return <Large/>; return <Feuille/>`), qui monte la variante étroite sur
 * `null` comme les trois formes ci-dessus. Nommé ici pour que personne ne lise le vert d'une
 * garde qui l'emploie comme une preuve d'absence.
 *
 * ⚠️ **À composer avec `stripComments`** quand on l'applique à un fichier source entier : les
 * commentaires qui NOMMENT la forme interdite pour l'expliquer ne sont pas des violations, et
 * les réécrire pour faire taire la garde serait détruire la mémoire qu'elle protège.
 */
export const MOTIF_GABARIT_NEGATIF = new RegExp(
  [
    String.raw`!==?\s*['"](?:large|petit|moyen)['"]`, // `!==` ET `!=` (égalité lâche)
    String.raw`['"](?:large|petit|moyen)['"]\s*!=`, // Yoda
    String.raw`!\(\s*[\w.$?[\]()]*\s*===?\s*['"](?:large|petit|moyen)['"]\s*\)`, // !(x === 'large') · gabarit-nul-exempt: ce fichier EST le motif du rideau, pas un prédicat de rendu ; la forme interdite y figure en littéral de regex, ce qui la fait mordre sur elle-même.
  ].join('|'),
)
