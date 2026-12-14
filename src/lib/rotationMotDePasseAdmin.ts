// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Rotation du mot de passe admin : le prédicat que partagent l'action de connexion et le layout
 * `/admin`. Piège : la connexion doit viser elle-même la page de rotation. Si elle vise `/admin`,
 * le layout redirige pendant une navigation sans rechargement ; Next garde ce layout tel quel et
 * la page de rotation reste vide jusqu'au rechargement.
 */
export const CHEMIN_ROTATION = '/admin/change-password'

/** Vrai sur une base où `admin_auth` n'a jamais été écrite, ou après une remise à zéro. */
export function doitChangerMotDePasse(stored: { mustChangePassword: boolean } | null): boolean {
  return stored === null || stored.mustChangePassword === true
}

/** La page où envoyer l'admin juste connecté : la rotation d'abord, sinon la page demandée. */
export function destinationApresConnexion(
  stored: { mustChangePassword: boolean } | null,
  demandee: string,
): string {
  return doitChangerMotDePasse(stored) ? CHEMIN_ROTATION : demandee
}
