// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Valeur de l'en-tête `Content-Security-Policy` (directive `frame-ancestors`) des pages
 * `/embed/*` (Epic 19, ADR-19-10, amendé par la story `backlog-embed-sites-autorises`).
 *
 * Mécanisme : c'est le **middleware** (runtime Node) qui pose l'en-tête, en lisant
 * `admin_config['embed_config']` (`lireEmbedConfigMiddleware`). Un Server Component ne peut
 * pas poser d'en-tête de réponse en App Router, et `frame-ancestors` est ignoré dans une CSP
 * `<meta>` : la « réémission par un Server Component embed » prévue par l'ADR était impossible.
 *
 * ⚠️ Aucun `frame-ancestors` statique ailleurs (`next.config.js`, `netlify.toml`) : un
 * navigateur applique toutes les CSP reçues, et un `'self'` statique annulerait la liste.
 *
 * Fonction pure : la sérialisation (et la revalidation de chaque entrée) vit dans le noyau
 * `embedConfigCore.ts`.
 */
import { serialiserFrameAncestors } from './embedConfigCore'

/** Valeur par défaut, **fermée** : seul ce site peut encadrer ses /embed/*. */
export const DEFAULT_EMBED_FRAME_ANCESTORS = "frame-ancestors 'self'"

/**
 * Valeur de l'en-tête pour une liste d'origines (celle de `embed_config.frame_ancestors`).
 * Sans liste : le défaut fermé. Délègue à `serialiserFrameAncestors` (AC4).
 */
export function resolveEmbedFrameAncestors(frameAncestors: readonly unknown[] = []): string {
  return serialiserFrameAncestors(frameAncestors)
}
