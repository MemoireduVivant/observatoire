// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de volume territoire — story `backlog-fix-pnr-points-calendar-500` (A5).
 *
 * ╔══════════════════════════════════════════════════════════════════════════════════════╗
 * ║ CE QUE CE MODULE EXISTE POUR EMPÊCHER, ET QUI EST MESURÉ.                            ║
 * ╚══════════════════════════════════════════════════════════════════════════════════════╝
 *
 * `/api/territoires/points` et `/api/territoires/calendar` lisent les observations en direct
 * (la couche de diffusion depuis la série `backlog-sensibilite`), jamais une VM. Les chiffres
 * ci-dessous ont été mesurés quand elles lisaient la source. Sur le PNR Baie de Somme (`pnr`/`FR8000057`), elles apparient
 * **519 188 observations** pour n'en afficher que 25 000. Mesuré le 2026-09-13 sur la base
 * réelle (`mesures/2026-09-13-pnr/releve.md`) :
 *
 *   • plan chaud (tout en `shared_buffers`) …… ~4 500 ms
 *   • plan froid (325 783 lectures disque) …… **94 872 ms**
 *
 * Le `statement_timeout` de l'instance vaut 1 min : en production, les deux routes ont
 * rendu **`500` après 60 s**, le 11 puis le 12 septembre 2026.
 *
 * ⛔ **Aucune réécriture de requête ne change cet ordre de grandeur**, et les trois
 * hypothèses naturelles ont été mesurées puis écartées, une par une :
 *   1. « il manque une limite » — elle existe (`MAX_POINTS = 25000`) ;
 *   2. « c'est le tri avant le `LIMIT` » — c'est un `top-N heapsort` de 8 Mo, ~5 s sur 95 ;
 *   3. « les statistiques sont périmées » — elles le sont, et les rafraîchir serait PIRE
 *      (voir l'avertissement JIT dans `src/lib/db.ts`, et le relevé).
 *
 * ⇒ Seule une décision prise **avant** la requête peut tenir la promesse. C'est ce module.
 *
 * Le motif n'est pas neuf dans ce dépôt : `TERRITOIRES_TOO_LARGE_THRESHOLD`
 * (`src/lib/fiches/territoiresQuery.ts`) et `DONNEES_TROP_VOLUMINEUSES_THRESHOLD`
 * (`src/lib/ficheThresholds.ts`) décident déjà de la même façon, sur un chiffre déjà calculé.
 */
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import {
  decideDepuisNbObs,
  TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD,
  type DecisionVolumeTerritoire,
} from '@/lib/territoireVolumeCore'

// Ré-export de confort pour les routes, qui ont besoin du seuil (journal) et du contrat.
// ⛔ Le noyau reste la SOURCE : rien n'est redéfini ici.
export {
  TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD,
  decideDepuisNbObs,
  marqueurDegrade,
  entetesDegrade,
} from '@/lib/territoireVolumeCore'
export type {
  DecisionVolumeTerritoire,
  DegradeTerritoire,
  RaisonDegradation,
} from '@/lib/territoireVolumeCore'

/**
 * Lit `nb_obs` de la zone dans `territoire_stats_summary`, en **lecture indexée** sur
 * l'index unique `idx_territoire_stats_summary_type_code`, jamais un balayage des
 * observations. Une garde qui coûterait cher ne serait pas une garde.
 *
 * Rend `null` quand la question n'a **pas de réponse**, et les deux cas comptent :
 *
 *  1. **La VM est absente** (`42P01`/`42703` — instance `mdv` partielle). ⚠️ Ce site est
 *     une EXCEPTION ASSUMÉE à la lecture littérale d'INV-005, qui range
 *     `territoire_stats_summary` parmi ses **2 exceptions nommées** servies en « 500
 *     bruyant » : cette lecture-ci n'est pas un payload, c'est un **avis facultatif**.
 *     Un tenant sans la VM doit être servi **exactement comme avant la story** ; le faire
 *     échouer en 500 ferait tomber deux routes qui fonctionnaient chez lui.
 *
 *  2. **La zone n'a aucune ligne.** « Aucune ligne » ne veut **jamais** dire « zéro
 *     observation » : la zone peut manquer à la VM sans manquer aux données. Cas réel :
 *     les mailles en étaient exclues jusqu'à la story `backlog-choropleth-mailles-sans-filtre`
 *     (2026-10-11), et une instance pas encore rebasculée ne les porte toujours pas.
 *     Confondre les deux ferait décider faux sur un type entier, en silence.
 *
 *  3. **La base n'a pas répondu du tout** : échec d'acquisition d'un client (`max: 5`,
 *     `connectionTimeoutMillis`), connexion morte, tunnel coupé. Ces erreurs n'ont **aucun
 *     `code` PostgreSQL** — le serveur n'a rien dit. ⚠️ C'est le cas le PLUS probable sous
 *     la charge même que la story traite : deux routes qui tiennent chacune un client jusqu'à
 *     20 s mettent la requête de garde en file derrière elles. Les relancer ferait tomber en
 *     `500` deux routes qui, avant cette story, ne lisaient jamais cette VM — la garde
 *     fabriquerait la panne qu'elle existe pour supprimer. ⚠️ **Journalisé, jamais muet** :
 *     un avis qu'on n'obtient plus doit se voir dans les logs, sinon la garde meurt en silence.
 *     Relevé en revue adverse le 2026-09-13.
 *
 * ⛔ Une erreur PORTANT un code PostgreSQL hors `PG_UNDEFINED` est **relancée** : le serveur
 * a répondu, et ce qu'il a répondu est un vrai bug (syntaxe, type, permission). Un vrai bug
 * ne se masque pas derrière un repli. La distinction est donc « le serveur a-t-il parlé ? »,
 * pas « l'erreur est-elle grave ? ».
 */
export async function getTerritoireNbObs(type: string, code: string): Promise<number | null> {
  let rows: Array<{ nb_obs: unknown }>
  try {
    // INV-003 (énoncé canonique: docs/invariants/README.md)
    const result = await pool.query<{ nb_obs: unknown }>(
      `SELECT nb_obs FROM ${vm('territoire_stats_summary')}
        WHERE area_type = $1 AND code = $2
        LIMIT 1`,
      [type, code],
    )
    rows = result.rows
  } catch (error) {
    const code_pg = (error as { code?: string } | null)?.code
    // Cas 1 : la VM n'existe pas sur ce tenant.
    if (code_pg && PG_UNDEFINED.has(code_pg)) return null
    // Cas 3 : le serveur n'a rien dit (pas de `code`) ⇒ pas d'avis, mais on le NOMME.
    if (!code_pg) {
      console.error(
        `[territoireVolume] avis de volume indisponible — type=${type} code=${code} : ` +
        `la base n'a pas répondu (aucun code PostgreSQL). Service comme avant la story.`,
        error,
      )
      return null
    }
    throw error
  }

  const brut = rows[0]?.nb_obs
  if (brut === null || brut === undefined) return null
  // ⚠️ node-pg rend un `bigint` en `string`. Comparer la chaîne au seuil serait faux
  // par accident ('509447' < '300000' est FAUX, mais '4000000' < '300000' est VRAI) :
  // la garde deviendrait aléatoire selon le premier caractère.
  const n = Number(brut)
  return Number.isFinite(n) ? n : null
}

/**
 * Décide si la zone doit être servie en mode dégradé honnête : lit le chiffre (indexé), puis
 * délègue le verdict au noyau pur `decideDepuisNbObs`.
 */
export async function decideVolumeTerritoire(
  type: string,
  code: string,
): Promise<DecisionVolumeTerritoire> {
  return decideDepuisNbObs(await getTerritoireNbObs(type, code))
}
