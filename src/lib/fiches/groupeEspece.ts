// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Groupe d'une ESPÈCE et de ses sous-espèces, résolu SERVEUR (story
 * `backlog-fiche-espece-perimetre-sous-especes`, D3). Point de passage UNIQUE des routes
 * `src/app/api/especes/[cd_ref]/*` qui honorent `sse=1` (garde de classement
 * `perimetreEspeceCablage.test.ts`).
 *
 * ⛔ Le client n'envoie JAMAIS la liste des `cd_ref` : il envoie `sse=1`, le serveur lit le groupe
 * dans le catalogue (patron `getTerritoireConfig`). Un `cd_refs` reçu ne peut donc pas élargir le
 * périmètre d'une fiche espèce (AC20).
 *
 * ⚠️ SOURCE = `observatoire_especes_catalogue.cd_ref_sp`, la même colonne que `nb_obs_sp` de la
 * carte `/especes` : le total du groupe sur la fiche retombe sur le chiffre de la liste par
 * construction (AC8). Périmètre de règnes du tenant appliqué (règle 14) ; `vm()` (INV-003).
 *
 * ⚠️ Trois cas qui rendent l'espèce SEULE, sans branche dédiée :
 *   - `sse` absent (défaut) : aucune requête ;
 *   - fiche d'une SOUS-ESPÈCE (D9) : aucun taxon n'a `cd_ref_sp` égal au `cd_ref` d'une sous-espèce,
 *     le groupe se réduit à elle-même ;
 *   - catalogue absent (`42P01`, instance `mdv`) ou d'ancien schéma (`42703`) : repli gracieux
 *     (INV-005), jamais un 500 pour un choix facultatif.
 * Un groupe de taille 1 fait émettre aux routes le SQL d'avant la story, à l'octet près.
 */
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { getPerimetreRegnes, sqlFiltreRegne } from '@/lib/perimetreRegnes'
import { getPerimetrePrevisualise } from '@/lib/adminConfigEffective'

/**
 * Sous-espèces observées d'une espèce, depuis le catalogue. `$1` = `cd_ref` de l'espèce, `$2` =
 * règnes du tenant (clause vide sur un périmètre libre ⇒ SQL byte-identique).
 */
export function buildSousEspecesDuGroupeSql(vmCatalogue: string, clauseRegne: string): string {
  return `SELECT c.cd_ref::int AS cd_ref
           FROM ${vmCatalogue} c
          WHERE c.cd_ref_sp = $1
            AND c.cd_ref <> $1${clauseRegne}
          ORDER BY c.cd_ref`
}

/** Sous-espèces observées (catalogue), sans l'espèce elle-même. `[]` en repli gracieux. */
export async function sousEspecesObservees(cdRef: number): Promise<number[]> {
  const filtreRegne = sqlFiltreRegne('c', 2, await getPerimetreRegnes(await getPerimetrePrevisualise()))
  try {
    const r = await pool.query<{ cd_ref: number | string }>(
      buildSousEspecesDuGroupeSql(vm('observatoire_especes_catalogue'), filtreRegne.clause),
      [cdRef, ...filtreRegne.params],
    )
    return r.rows.map((row) => Number(row.cd_ref)).filter((n) => Number.isInteger(n) && n !== cdRef)
  } catch (error) {
    // INV-005 (énoncé canonique: docs/invariants/README.md)
    // @invariant-unchanged:INV-005
    const code = (error as { code?: string } | null)?.code
    if (!code || !PG_UNDEFINED.has(code)) throw error
    console.error(`groupeEspece : catalogue absent ou d'ancien schéma (${code}) : espèce seule`)
    return []
  }
}

/**
 * Groupe de la fiche : `[cdRef]` (espèce seule) ou `[cdRef, …sous-espèces]` quand `sousEspeces`
 * est demandé et qu'il en existe. L'espèce est TOUJOURS en tête.
 */
export async function resolveGroupeEspece(cdRef: number, sousEspeces: boolean): Promise<number[]> {
  if (!sousEspeces) return [cdRef]
  return [cdRef, ...(await sousEspecesObservees(cdRef))]
}

/**
 * Valeur de `$1` d'une requête de périmètre espèce : le `cd_ref` seul (SQL historique) ou le groupe
 * (tableau, pour `cd_ref = ANY($1::int[])`). À passer avec le drapeau `groupe` des builders.
 */
export function parametrePerimetre(groupe: readonly number[]): { param: number | number[]; enGroupe: boolean } {
  return groupe.length > 1 ? { param: [...groupe], enGroupe: true } : { param: groupe[0], enGroupe: false }
}
