// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-4-partage` (BAS-4) — **maison PURE de la liste des clés que
 * le schéma preview accepte et que l'aiguillage retire.**
 *
 * ⛔ **Un module NEUF plutôt qu'une seconde déclaration.** La liste vivait dans
 * `adminConfigEffective.ts`, qui importe `adminConfig` — donc `pool`. Or BAS-4 en a besoin dans
 * le **producteur de liens**, consommé par un Client Component : l'importer de là aurait fait
 * entrer le pool PostgreSQL dans le bundle navigateur. La recopier aurait fait ce que
 * `CLES_PREVISUALISABLES` existe précisément pour empêcher — une liste de plus, la première à
 * diverger, et sa divergence est MUETTE dans les deux sens (soit le producteur émet une clé que
 * l'aiguillage jette et le visiteur s'entend dire que son réglage voyage, soit il retire une clé
 * que l'aiguillage accepterait).
 *
 * ⇒ Une seule déclaration, ici, sans aucun import. `adminConfigEffective.ts` la **ré-exporte**,
 * de sorte qu'aucun call-site existant ne bouge.
 *
 * ⚠️ Ce module ne dit PAS « les clés que le preview peut porter » — c'est
 * `CLES_PREVISUALISABLES` (`adminSchemas.ts`), et les deux périmètres diffèrent EXPRÈS :
 * `site_access` est dans le schéma (qui est `.strict()`, l'en retirer ferait rejeter EN BLOC
 * tout lien historique la portant) et retirée ici (elle ouvrirait un observatoire protégé par
 * mot de passe). Deux portes, deux périmètres, celle-ci est la plus étroite.
 */
export const CLES_JAMAIS_PREVISUALISABLES = ['site_access'] as const
