// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecture serveur de `choropleth_style`, avec le SHIM de la table legacy : story
 * `backlog-admin-05-bas-choropleth-style-cle` (AC4). Doc : `docs/admin-config/choropleth-style.md`.
 *
 * ⛔ **Server-only** (`pool`). Le noyau pur, que les Client Components importent, est
 * `choroplethStyle.ts` (méta-patron 2).
 *
 * ## La cascade, et pourquoi elle est ici
 *
 * 1. la clé est présente (en base, ou portée par un `?preview=`) ⇒ **elle fait foi** ;
 * 2. elle est absente ⇒ la table `choropleth_config` est lue et traduite dans la forme de la clé
 *    (patron `share_menu` → `share_config`) ;
 * 3. la table manque (`42P01`) ⇒ rien, et le résolveur rend le défaut de chaque analyse.
 *
 * ⛔ **Jamais d'écriture dans la table** : le shim meurt de lui-même à la première écriture de la
 * clé par `/admin/carte`, puis la table se supprime instance par instance (story future, d'après
 * `docs/instances/parc.yaml`), une fois la clé présente et vérifiée.
 */
import pool from './db'
import { vm } from './dbSchema'
import { styleStockeDepuisLignes, type LigneChoroplethConfig } from './choroplethStyle'

/**
 * Ce que le shim a lu : la valeur STOCKÉE effective, à passer à `resolveChoroplethStyle`, et
 * `illisible` quand la table n'a PAS pu être lue alors qu'elle existe.
 *
 * ⚠️ `illisible` n'est pas un détail de journal : une instance non migrée dont la lecture échoue
 * rend les défauts, indiscernables d'une instance vierge. `/admin/carte` les afficherait, et son
 * premier « Enregistrer les rampes » les graverait dans la clé, qui masque la table pour de bon.
 * La route le sert donc au client, et ne laisse pas un cache public garder ces défauts.
 */
export type LectureStyle = { stocke: unknown; illisible: boolean }

/**
 * `cle` est `config.choropleth_style` tel que le rend la porte (`getAdminConfigForRequest`) :
 * `undefined` quand la clé est absente, puisque `getAdminConfig` la `delete` au merge.
 *
 * ⚠️ **Ne throw jamais.** Cette lecture est faite par `/api/choropleth-ui`, qui sert aussi la
 * policy de filtre et la composition du panneau « Couches » : un 500 ici éteindrait tout le
 * panneau pour une couleur. Une table présente mais non migrée (colonne absente, `42703`) est
 * journalisée, retombe sur les défauts et se dit `illisible` ; la table absente (`42P01`) est
 * l'état normal d'une instance sans style, pas une panne.
 */
export async function lireStyleStocke(cle: unknown): Promise<LectureStyle> {
  if (cle !== undefined) return { stocke: cle, illisible: false }
  try {
    const { rows } = await pool.query<LigneChoroplethConfig>(
      `SELECT metric, color_start, color_end, ramp, fill_opacity, outline_color_light, outline_color_dark
       FROM ${vm('choropleth_config')} ORDER BY metric`,
    )
    return { stocke: styleStockeDepuisLignes(rows), illisible: false }
  } catch (e) {
    if ((e as { code?: string }).code === '42P01') return { stocke: undefined, illisible: false }
    console.error('[choroplethStyle] lecture de la table legacy choropleth_config impossible :', e)
    return { stocke: undefined, illisible: true }
  }
}
