// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Verrou consultatif des DONNÉES (D-C0-6, AC9). Story `backlog-concordance-0-harnais`.
 *
 * ⛔ SOURCE UNIQUE DE LA CLÉ. Trois lecteurs :
 *   · `scripts/concordance/run.ts`  : `pg_try_advisory_lock`, n'attend JAMAIS ;
 *   · `scripts/refresh_all_web_mv.sql` : `pg_advisory_lock`, attend ;
 *   · `scripts/add_indexes.sql`        : `pg_advisory_lock`, attend ;
 *   · `scripts/sensibilite/couche_diffusion.sql` : `pg_advisory_xact_lock` dans
 *     `sensi.construire_couche`, attend (story backlog-sensibilite-3) ;
 *   · `scripts/zonage/zonage.sql` : `pg_advisory_xact_lock` dans `zonage.publier`, attend (story
 *     backlog-territoires-1 ; même transaction que la couche, le verrou y est déjà pris), et dans
 *     `zonage.verifier_rattachement`, en tête de la même transaction (story backlog-territoires-2),
 *     et dans `zonage.declarer_emprise` et `zonage.retirer_emprise` (story backlog-territoires-3) ;
 *   · `scripts/zonage/calculer_liens.sql` : `pg_advisory_lock` de session, attend, tenu toute la
 *     passe de rattachement (story backlog-territoires-2) ;
 *   · `scripts/zonage/declarer_emprise.sql` : `pg_advisory_lock` de session, attend, tenu toute la
 *     déclaration ou le retrait de l'emprise (story backlog-territoires-3).
 *
 * ⚠️ Les scripts SQL portent une COPIE littérale de la valeur, et c'est un choix : sur les
 * instances ils sont passés par l'entrée standard (runbook 11, `postgres` ne lit pas `/root`),
 * donc un `\ir` vers un fichier commun s'y résoudrait par rapport au répertoire courant et
 * arrêterait le refresh (`ON_ERROR_STOP`). La copie est tenue égale à cette constante par
 * `__tests__/verrou.test.ts` : une divergence rougit la CI, elle ne passe jamais en silence.
 *
 * Pourquoi la sonde prend le verrou en `try` : une paire qui mesure pendant un refresh rend un
 * rouge transitoire, et un contrôle qui bloque en attendant son tour finit par être tué.
 * Verrou non obtenu ⇒ INDÉTERMINÉ, jamais une attente, jamais un rouge.
 */
export const CLE_VERROU_DONNEES = 7202609290

/** Les scripts qui ATTENDENT le verrou (chemins relatifs à la racine du dépôt). */
export const SCRIPTS_QUI_ATTENDENT = [
  'scripts/refresh_all_web_mv.sql',
  'scripts/add_indexes.sql',
  'scripts/sensibilite/couche_diffusion.sql',
  'scripts/zonage/zonage.sql',
  'scripts/zonage/calculer_liens.sql',
  'scripts/zonage/declarer_emprise.sql',
] as const
