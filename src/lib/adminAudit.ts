// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { createHmac } from 'crypto'
import pool from '@/lib/db'
import { vm } from './dbSchema'

export type AdminAuditActor = 'operator' | 'admin'

export interface LogAdminAuditInput {
  actor: AdminAuditActor
  action: string
  details?: Record<string, unknown> | null
  ip?: string | null
}

/**
 * Insère une ligne d'audit dans `${DB_SCHEMA}.admin_audit_log`.
 *
 * RGPD : l'IP brute n'est jamais persistée — seul un HMAC-SHA256 (clé
 * AUTH_SECRET) est stocké dans `ip_hash`. Le HMAC rompt la linkabilité
 * cross-sessions (contrairement à SHA-256 nu). Si AUTH_SECRET est absent,
 * ip_hash reste null.
 *
 * Fail-soft : toute erreur DB est consignée via `console.error` sans lever.
 */
export async function logAdminAudit(input: LogAdminAuditInput): Promise<void> {
  const { actor, action, details = null, ip = null } = input
  const secret = process.env.AUTH_SECRET
  const ipHash = (ip && secret)
    ? createHmac('sha256', secret).update(ip).digest('hex')
    : null

  try {
    await pool.query(
      `INSERT INTO ${vm('admin_audit_log')} (actor, action, details, ip_hash)
       VALUES ($1, $2, $3::jsonb, $4)`,
      [actor, action, details === null ? null : JSON.stringify(details), ipHash]
    )
  } catch (e) {
    console.error('[adminAudit] insert failed:', e)
  }
}
