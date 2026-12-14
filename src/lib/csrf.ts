// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Vérifie la présence du header X-Requested-With sur les requêtes POST admin.
 *
 * Stratégie CSRF : X-Requested-With complète SameSite=Lax (défaut NextAuth v5).
 * SameSite=Lax bloque les navigations top-level cross-origin, X-Requested-With
 * bloque les fetch cross-origin et les vieux navigateurs sans support SameSite.
 * Les formulaires HTML natifs ne peuvent pas émettre ce header — seul JS maîtrisé le peut.
 *
 * @returns Response 403 si le header est absent, null si OK (poursuite de la requête)
 */
export function requireCsrfHeader(req: Request): Response | null {
  if (req.headers.get('X-Requested-With') !== 'XMLHttpRequest') {
    return Response.json({ error: 'CSRF check failed' }, { status: 403 })
  }
  return null
}
