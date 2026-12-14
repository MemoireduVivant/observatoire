// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Valide un `cd_ref` reçu en path param d'une route `/api/especes/[cd_ref]/*`.
 *
 * Story 8-1 (architecture §4.2). Le Server Component `page.tsx` valide déjà
 * `cd_ref` avant d'appeler `notFound()` — ce helper est la défense en
 * profondeur côté API : un curl direct sur `/api/especes/abc/identite` doit
 * répondre 400 plutôt que crasher dans la requête SQL paramétrée.
 *
 * Borne haute 9 999 999 = safety margin au-delà de la plus haute valeur
 * réellement observée en TaxRef (~700k entrées). Permet aussi de borner les
 * réponses au cas où Next.js livrerait un tableau (`string[]`) sur un path
 * malformé.
 */
export function parseCdRef(raw: string | string[] | undefined): number | null {
  if (typeof raw !== 'string') return null
  const n = Number(raw)
  if (!Number.isInteger(n) || n <= 0 || n > 9_999_999) return null
  return n
}
