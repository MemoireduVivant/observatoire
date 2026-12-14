// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use server'

import { randomBytes } from 'crypto'
import bcrypt from 'bcryptjs'
import { headers } from 'next/headers'
import { revalidateTag } from 'next/cache'
import { sessionAdmin } from '@/lib/sessionAdmin'
import { ecrireMotDePasseAdmin } from '@/lib/sessionAdminEcriture'
import { logAdminAudit } from '@/lib/adminAudit'

export type GenerateTempPasswordResult =
  | { success: true; tempPassword: string }
  | { success: false; error: string }

const TEMP_PASSWORD_LENGTH = 16

/**
 * Génère un mot de passe admin temporaire utilisable une seule fois.
 * - Réservé aux sessions opérateur (`isOperator: true`).
 * - Le mdp en clair n'est retourné qu'une fois dans la réponse Server Action.
 *   Seul le hash bcrypt est persisté (clé `admin_auth` avec `mustChangePassword: true`).
 * - Audit log : ligne `actor='operator', action='reset_admin_password'` ajoutée.
 */
export async function generateTempPassword(): Promise<GenerateTempPasswordResult> {
  const session = await sessionAdmin()
  if (!session?.user?.isOperator) {
    return { success: false, error: 'Forbidden : opérateur requis' }
  }

  // 32 bytes source (256 bits) → base64 → strip non-alphanumériques → slice 16.
  // 32 bytes garantissent ≥16 chars après strip sans boucle (probabilité échec < 10^-15).
  // Entropie source : 256 bits >> 96 bits spécifiés.
  const tempPassword = randomBytes(32)
    .toString('base64')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, TEMP_PASSWORD_LENGTH)

  const hash = await bcrypt.hash(tempPassword, 12)
  // Passage obligé des écritures du mot de passe : il révoque les sessions admin en cours.
  const saveResult = await ecrireMotDePasseAdmin({ hash, mustChangePassword: true })

  if (!saveResult.success) {
    return { success: false, error: saveResult.error }
  }

  // Audit log — fail-soft, n'invalide pas l'opération si le log échoue.
  // x-forwarded-for : fiable uniquement derrière un proxy de confiance qui
  // contrôle ce header (Netlify CDN en prod, nginx sur Coolify). On prend le
  // premier élément (IP client vue par le proxy). x-real-ip est le fallback
  // standard pour nginx.
  const headersList = await headers()
  const forwardedFor = headersList.get('x-forwarded-for')
  const ip = forwardedFor?.split(',')[0]?.trim() || headersList.get('x-real-ip') || null
  try {
    await logAdminAudit({
      actor: 'operator',
      action: 'reset_admin_password',
      ip,
    })
  } catch {
    // logAdminAudit est déjà fail-soft ; ce garde garantit que revalidateTag
    // s'exécute même si une future modification retire le try/catch interne.
  }

  // Invalider le cache admin pour que la nouvelle session admin client lise
  // immédiatement le nouveau hash + mustChangePassword=true.
  revalidateTag('admin-config', { expire: 0 })

  return { success: true, tempPassword }
}
