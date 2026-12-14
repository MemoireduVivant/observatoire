// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Badge des robots pour la barrière d'accès d'une instance privée
 * (story backlog-acces-instance-privee-1, D8 et AC8).
 *
 * Les scripts qui appellent l'API d'une instance (concordance, goldens) montrent
 * `Authorization: Bearer <SITE_ACCESS_SERVICE_TOKEN>`. Le badge ne dépend pas de la version du
 * mot de passe : le changer ne casse aucun robot.
 *
 * ⛔ Piège 4 : le badge ne s'écrit nulle part, ni dans un message d'erreur, ni dans un rapport.
 */

/** Message unique, cité par AC8 : un 401 de la barrière n'est jamais un écart de golden. */
export const MESSAGE_BARRIERE = "barrière d'accès active : poser SITE_ACCESS_SERVICE_TOKEN"

/** En-têtes à ajouter à une requête vers l'instance (vide sans badge). */
export function entetesBadge(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const badge = env.SITE_ACCESS_SERVICE_TOKEN
  return badge ? { authorization: `Bearer ${badge}` } : {}
}

/** Le 401 vient-il de la barrière ? Lit un CLONE, la réponse reste lisible. */
export async function estRefusBarriere(r: Response): Promise<boolean> {
  if (r.status !== 401) return false
  try {
    const corps = (await r.clone().json()) as { error?: unknown } | null
    return corps?.error === 'site_access_required' || corps?.error === 'site_access_stale'
  } catch {
    return false
  }
}
