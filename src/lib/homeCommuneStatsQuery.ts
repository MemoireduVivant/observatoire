// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vm } from '@/lib/dbSchema'

/**
 * Requête LIVE (fallback) — agrège observatoire_commune (grain fin) au grain
 * `insee`. C'est l'ancien chemin unique de la route /api/communes/stats : full
 * scan ~2 M lignes / 572 Mo à chaque accueil (~1 004 ms EXPLAIN ANALYZE sur une base réelle
 * 2026-07-14). Sert désormais uniquement de repli gracieux quand la VM
 * home_commune_stats est absente (instances mdv non seedées) ou vide.
 *
 * [20-2 / ADR-20-04] nb_esp = COUNT(DISTINCT cd_ref_sp) (repli infra-spécifique →
 * espèce parente ; jamais cd_ref/cd_nom). Sémantique byte-identique à la VM.
 *
 * ⚠️ Ce helper vit hors du fichier route.ts : Next.js 15 interdit d'exporter un
 * symbole non-route depuis un `route.ts` (« is not a valid Route export field »),
 * ce qui cassait `npm run build`.
 */
export function buildHomeCommuneStatsSql(): string {
  return `
    SELECT
      insee,
      MAX(nom_commune)              AS nom,
      SUM(nb_obs)::int              AS nb_obs,
      COUNT(DISTINCT cd_ref_sp)::int AS nb_esp
    FROM ${vm('observatoire_commune')}
    GROUP BY insee
    ORDER BY MAX(nom_commune), insee
  `
}
