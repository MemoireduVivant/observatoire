// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Validité d'une session de l'admin, noyau pur : aucun import Node, aucune lecture de base.
 * Une session ne vaut que si elle porte un `user`, la marque courante de l'identifiant qui l'a
 * émise (numéro de version des sessions pour l'admin, empreinte du haché pour l'opérateur) et une
 * heure de connexion de moins de douze heures.
 * Changer le mot de passe ou le haché change la marque, donc révoque les sessions en cours.
 */

/**
 * Durée d'une session, en secondes, comptée depuis la connexion. Piège : NextAuth repousse
 * l'échéance du jeton à chaque lecture de session ; seule l'heure de connexion, posée une fois,
 * borne une session active.
 */
export const DUREE_SESSION_ADMIN_S = 12 * 60 * 60

/** Avance d'horloge tolérée entre le processus qui a émis le jeton et celui qui le lit. */
const AVANCE_TOLEREE_S = 60

/**
 * État courant des identifiants, lu côté serveur. `illisible` : la lecture a échoué.
 * `rotationExigee` : le mot de passe admin doit être changé avant toute autre action (aucun mot
 * de passe enregistré, ou mot de passe temporaire posé par l'opérateur).
 */
export type EtatSessionsAdmin =
  | { kind: 'lu'; versionSessions: number; empreinteOperateur: string | null; rotationExigee?: boolean }
  | { kind: 'illisible' }

function estObjet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === 'object' && valeur !== null
}

/** Vrai si l'heure de connexion, en secondes, est plausible et date de moins d'une session. */
function connexionRecente(connecteA: unknown, maintenantMs: number): boolean {
  if (typeof connecteA !== 'number' || !Number.isFinite(connecteA)) return false
  const maintenantS = maintenantMs / 1000
  return connecteA <= maintenantS + AVANCE_TOLEREE_S && maintenantS - connecteA <= DUREE_SESSION_ADMIN_S
}

/**
 * Vrai si la session vaut encore. État illisible : refus, jamais d'ouverture par défaut.
 * Piège : une session sans version ou sans heure de connexion (jeton d'avant ce contrôle) est
 * refusée, et une session opérateur ne vaut jamais par la version des sessions admin.
 */
export function sessionAdminValide(session: unknown, etat: EtatSessionsAdmin, maintenantMs: number = Date.now()): boolean {
  if (!estObjet(session) || !estObjet(session.user)) return false
  if (etat.kind !== 'lu') return false
  const user = session.user
  if (!connexionRecente(user.connecteA, maintenantMs)) return false

  if (user.isOperator === true) {
    const empreinte = user.empreinteOperateur
    return typeof empreinte === 'string' && empreinte !== '' && empreinte === etat.empreinteOperateur
  }

  const version = user.versionSessions
  return typeof version === 'number' && Number.isInteger(version) && version >= 0 && version === etat.versionSessions
}

/**
 * Vrai si cette session doit d'abord changer le mot de passe admin. L'opérateur n'y est pas
 * soumis : il remet le mot de passe, il ne le porte pas.
 */
export function rotationExigee(session: unknown, etat: EtatSessionsAdmin): boolean {
  if (etat.kind !== 'lu' || etat.rotationExigee !== true) return false
  return !(estObjet(session) && estObjet(session.user) && session.user.isOperator === true)
}
