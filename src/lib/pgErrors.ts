// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Codes d'erreur PostgreSQL partagés entre les routes API multi-tenant.
 *
 * `42P01` (undefined_table) et `42703` (undefined_column) — attrapés par les
 * routes qui interrogent des VMs optionnelles (`observatoire_mailles`,
 * `geom_simplified`) pour retourner un payload vide gracieux au lieu de 500,
 * permettant à l'UI de désactiver le toggle mailles sans crasher.
 */
export const PG_UNDEFINED = new Set(['42P01', '42703'])

/** `42883` (undefined_function) : une fonction d'extension absente de la base, `unaccent` par exemple. */
export const PG_UNDEFINED_FUNCTION = '42883'
