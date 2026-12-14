// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import pool from './db'
import { vm } from './dbSchema'
import type { StatInfoOverride, StatInfoOverridesByWorld, StatInfoWorld } from './statInfoTypes'

/** Slices vides des deux mondes — fallback gracieux (table/colonne absente). */
function emptyByWorld(): StatInfoOverridesByWorld {
  return { territoire: {}, fiche: {} }
}

/**
 * Charge les overrides de cadre info DEPUIS la DB, indexés par `(world, stat_key)`
 * (story 19-15, AC10). Lit la colonne `world` (schéma `(world, stat_key)`) et range
 * chaque ligne dans la slice de son monde. Une valeur `world` inattendue retombe sur
 * `'territoire'` (défense en profondeur — le CHECK SQL la rejette de toute façon).
 *
 * Fallback gracieux : toute erreur DB (table absente `42P01`, colonne `world` absente
 * sur une base non encore migrée `42703`, etc.) → slices vides des deux mondes. Le
 * resolver retombe alors sur les défauts registry — aucun écran d'erreur.
 */
export async function getStatInfoOverrides(): Promise<StatInfoOverridesByWorld> {
  try {
    const { rows } = await pool.query(
      `SELECT world, stat_key, abscisse, ordonnee, methode, interet FROM ${vm('stat_info_overrides')}`
    )
    const result = emptyByWorld()
    for (const r of rows) {
      const world: StatInfoWorld = r.world === 'fiche' ? 'fiche' : 'territoire'
      const o: StatInfoOverride = {}
      if (r.abscisse) o.abscisse = r.abscisse
      if (r.ordonnee) o.ordonnee = r.ordonnee
      if (r.methode)  o.methode  = r.methode
      if (r.interet)  o.interet  = r.interet
      if (Object.keys(o).length > 0) result[world][r.stat_key as string] = o
    }
    return result
  } catch {
    return emptyByWorld()
  }
}
