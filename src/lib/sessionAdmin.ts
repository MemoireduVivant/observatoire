// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de session de l'admin, côté serveur : le seul endroit, avec `src/auth.ts`, qui appelle
 * `auth()`. Une route, une action serveur ou une page de l'admin lit la session par ici.
 * Contrat : rend la session si elle porte un `user` et vaut encore contre l'état lu en base
 * (`sessionAdminValide`), sinon `null`. Base illisible : `null`.
 */
import type { Session } from 'next-auth'
import { auth } from '@/auth'
import { sessionAdminValide } from '@/lib/sessionAdminCore'
import { lireEtatSessionsAdmin } from '@/lib/sessionAdminEtat'

/** Session validée : `user` est garanti présent. */
export type SessionAdmin = Session & Required<Pick<Session, 'user'>>

/**
 * Piège : ne jamais fabriquer de session ici. Un visiteur anonyme du bac à sable reste sans
 * session, et c'est `estSandboxAnonyme` qui lui ouvre la lecture.
 */
export async function sessionAdmin(): Promise<SessionAdmin | null> {
  const session = await auth()
  if (!session?.user) return null
  const etat = await lireEtatSessionsAdmin()
  return sessionAdminValide(session, etat) ? (session as SessionAdmin) : null
}
