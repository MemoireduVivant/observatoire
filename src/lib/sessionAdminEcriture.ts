// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Écritures de la ligne `admin_auth` : le passage obligé de tout changement du mot de passe admin
 * et de la révocation des sessions. Chaque écriture augmente `versionSessions`, ce qui refuse les
 * sessions émises avant elle (`sessionAdminValide`).
 */
import type { PoolClient } from 'pg'
import pool from '@/lib/db'
import { getAdminAuthHash, saveAdminSection } from '@/lib/adminConfig'

type ResultatEcriture = Awaited<ReturnType<typeof saveAdminSection>>
type Courant = Awaited<ReturnType<typeof getAdminAuthHash>>
/** `aucun-mot-de-passe` : la ligne n'a jamais été écrite, il n'y a rien à révoquer. */
type Refus = { success: false; error: string; code: 'lecture' | 'aucun-mot-de-passe' }

const LECTURE_IMPOSSIBLE: Refus = {
  success: false,
  error: 'La version des sessions n’a pas pu être lue. Réessayez.',
  code: 'lecture',
}

/**
 * Lit la ligne sous verrou, puis écrit dans la même transaction. Piège : lue hors verrou, deux
 * écritures simultanées partiraient de la même ligne, et l'une réécrirait le haché que l'autre
 * vient de remplacer. Lecture en échec : rien n'est écrit, la version ne recule jamais.
 */
async function sousVerrou(ecrire: (courant: Courant, client: PoolClient) => Promise<ResultatEcriture | Refus>): Promise<ResultatEcriture | Refus> {
  let client: PoolClient
  try {
    client = await pool.connect()
  } catch (e) {
    console.error('[sessionAdminEcriture] connexion à la base impossible:', e)
    return LECTURE_IMPOSSIBLE
  }
  try {
    await client.query('BEGIN')
    let courant: Courant
    try {
      courant = await getAdminAuthHash(client, { verrou: true })
    } catch (e) {
      console.error('[sessionAdminEcriture] lecture de admin_auth impossible:', e)
      await client.query('ROLLBACK')
      return LECTURE_IMPOSSIBLE
    }
    const resultat = await ecrire(courant, client)
    await client.query(resultat.success ? 'COMMIT' : 'ROLLBACK')
    return resultat
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw e
  } finally {
    client.release()
  }
}

/** Pose un nouveau haché et révoque les sessions admin en cours, auteur compris. */
export async function ecrireMotDePasseAdmin(o: {
  hash: string
  mustChangePassword: boolean
}): Promise<ResultatEcriture | Refus> {
  return sousVerrou((courant, client) =>
    saveAdminSection(
      'admin_auth',
      { hash: o.hash, mustChangePassword: o.mustChangePassword, versionSessions: (courant?.versionSessions ?? 0) + 1 },
      client,
    ),
  )
}

/** Révoque toutes les sessions admin sans changer le mot de passe. Sans ligne : rien à révoquer. */
export async function revoquerSessionsAdmin(): Promise<ResultatEcriture | Refus> {
  return sousVerrou(async (courant, client) => {
    if (!courant) return { success: false, error: 'Aucun mot de passe enregistré.', code: 'aucun-mot-de-passe' }
    return saveAdminSection(
      'admin_auth',
      { hash: courant.hash, mustChangePassword: courant.mustChangePassword, versionSessions: courant.versionSessions + 1 },
      client,
    )
  })
}
