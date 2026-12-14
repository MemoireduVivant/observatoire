// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * État courant des identifiants de l'admin, côté serveur : version des sessions (ligne
 * `admin_auth`) et empreinte du haché opérateur (variable d'environnement). C'est la source de
 * vérité contre laquelle une session est validée par `sessionAdminValide`.
 */
import { createHash } from 'crypto'
import { getAdminAuthHash } from '@/lib/adminConfig'
import type { EtatSessionsAdmin } from '@/lib/sessionAdminCore'

/**
 * Empreinte courte du haché opérateur, portée par le jeton à la connexion. Changer le haché
 * change l'empreinte, donc révoque les sessions opérateur. `null` sans haché configuré.
 */
export function empreinteHacheOperateur(hache: string | undefined | null): string | null {
  if (!hache) return null
  return createHash('sha256').update(`operateur:${hache}`).digest('hex').slice(0, 16)
}

/**
 * Lit l'état courant. Piège : « aucune ligne » est l'état d'une instance neuve et vaut version 0 ;
 * seule une lecture qui échoue rend `illisible`, que la validation refuse. Sans ligne, le mot de
 * passe est à changer, comme le juge la mise en page de l'admin.
 */
export async function lireEtatSessionsAdmin(): Promise<EtatSessionsAdmin> {
  try {
    const stocke = await getAdminAuthHash()
    return {
      kind: 'lu',
      versionSessions: stocke?.versionSessions ?? 0,
      empreinteOperateur: empreinteHacheOperateur(process.env.OPERATOR_PASSWORD_HASH),
      rotationExigee: stocke === null || stocke.mustChangePassword === true,
    }
  } catch {
    return { kind: 'illisible' }
  }
}
