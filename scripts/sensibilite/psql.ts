// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le lanceur `psql` des harnais (story `backlog-sensibilite-4`, déplacé ici par la story
 * `backlog-territoires-2` pour servir aussi `scripts/zonage/verificationsRattachement.ts` sans
 * import circulaire ; `harnais_vms.ts` le ré-exporte).
 *
 * Joue un texte SQL par `psql`, sur l'entrée standard, comme le runbook 11 sur une instance. Le
 * mot de passe passe par `PGPASSWORD`, jamais en argument ; `jit` est coupé par `PGOPTIONS`.
 */
import { spawnSync } from 'node:child_process'
import type { ParametresHarnais } from './harnais_fixture'

export interface SortiePsql {
  code: number
  sortie: string
}

export function jouerPsql(p: ParametresHarnais, sql: string, variables: Record<string, string> = {}): SortiePsql {
  const args = ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-h', p.host, '-p', String(p.port), '-U', p.user, '-d', p.database]
  for (const [k, v] of Object.entries(variables)) args.push('-v', `${k}=${v}`)
  args.push('-f', '-')
  const r = spawnSync('psql', args, {
    input: sql,
    encoding: 'utf8',
    env: { ...process.env, PGPASSWORD: p.password, PGOPTIONS: '-c jit=off' },
    maxBuffer: 64 * 1024 * 1024,
  })
  if (r.error) throw r.error
  return { code: r.status ?? 1, sortie: `${r.stdout ?? ''}${r.stderr ?? ''}` }
}
