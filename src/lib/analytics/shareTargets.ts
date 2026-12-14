// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Univers FERMÉ des cibles de `share_click` (story analytics-2, AC3). **Noyau pur** —
 * zéro dépendance, consommable par les Client Components de la modale Partager.
 *
 * Deux raisons d'exister plutôt que des chaînes littérales aux 7 call-sites :
 *   1. une faute de frappe (`'linkedIn'`) produirait une ligne de plus en base, silencieuse,
 *      et un compteur qui se scinde en deux dans le rollup d'analytics-3 ;
 *   2. le test-garde anti-PII a besoin d'un univers à énumérer pour prouver qu'AUCUNE autre
 *      valeur ne sort de la modale.
 *
 * 🔴 **Un `target` est un mot de cette liste, JAMAIS une URL.** L'URL enrichie de partage
 * (`enrichedUrl`) porte `?meta=` = du texte libre rédigé par l'utilisateur + l'UUID d'une
 * image uploadée : c'est le seul vrai gisement de PII de la chaîne analytics, et il est à
 * une variable de distance du payload. Ajouter une cible ici est gratuit ; y faire passer
 * une URL est une fuite.
 */

/** Les cibles émises par la modale Partager (territoire et fiche). */
export const SHARE_CLICK_TARGETS_MODALE = [
  /** Copie du lien depuis l'Étage 0 de l'onglet « Partager » — le parcours à 90 %. */
  'lien',
  'email',
  'twitter',
  'linkedin',
  'facebook',
  /** Copie du snippet HTML d'intégration (« Autres façons de partager »). */
  'integrer',
  /** Activation du toggle « Mode présentation » (jamais sa désactivation). */
  'presenter',
] as const

export const SHARE_CLICK_TARGETS = [
  ...SHARE_CLICK_TARGETS_MODALE,
  /** Bouton « Partager cette vue » de `/especes` (hors modale, story `backlog-especes-partage-vue-filtree`). */
  'vue_especes',
] as const

export type ShareClickTarget = (typeof SHARE_CLICK_TARGETS)[number]
