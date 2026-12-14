// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Année de début par défaut des filtres (`features.default_year_start`), noyau PUR.
 *
 * Story backlog-admin-03 (S3-B2) — les deux pages fiche tirent l'année de la configuration
 * EFFECTIVE qu'elles tiennent déjà de la porte unique (`getAdminConfigForRequest()`), preview
 * compris. L'ancien résolveur `getAnneeDebut()` lisait la base par son propre SQL derrière un
 * cache de module : un `?preview=` n'y arrivait jamais, et il ne fallait pas qu'il y arrive
 * (une valeur prévisualisée dans un cache de module est servie à tous les visiteurs).
 *
 * Fraîcheur sans preview : `getAdminConfigCached`, invalidé par le `revalidateTag('admin-config')`
 * de toute écriture de `features`.
 */

/** Bornes métier, partagées avec le schéma d'écriture (`adminSchemas.ts`). */
export const ANNEE_DEBUT_MIN = 1900
export const ANNEE_DEBUT_MAX = 2100

/** Entier dans les bornes, sinon `null` (aucun défaut : statu quo). */
export function normaliserAnneeDebut(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return null
  return raw >= ANNEE_DEBUT_MIN && raw <= ANNEE_DEBUT_MAX ? raw : null
}
