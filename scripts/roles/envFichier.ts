// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecture des fichiers d'identifiants des scripts de rôles (story `backlog-sensibilite-6a`, AC7).
 *
 * Deux fichiers, deux comptes, jamais mélangés :
 *   - `.env.local` : le compte de l'application (celui que Next.js lit) ;
 *   - `.env.fabrique.local` : le compte de fabrication (propriétaire des objets, lit la source),
 *     lu seulement sur `--fabrique`. Next.js ne charge jamais ce nom de fichier ; ignoré par git
 *     (`.env*.local`).
 *
 * ⚠️ Pas de `scripts/db.sh` : il plante sur un mot de passe à caractères spéciaux.
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { ClientConfig } from 'pg'

export const RACINE = path.resolve(__dirname, '..', '..')
export const ENV_APPLICATION = '.env.local'
export const ENV_FABRIQUE = '.env.fabrique.local'

export function lireEnv(chemin: string): Record<string, string> {
  if (!existsSync(chemin)) throw new Error(`Fichier d'identifiants absent : ${chemin}.`)
  const out: Record<string, string> = {}
  for (const brute of readFileSync(chemin, 'utf8').split('\n')) {
    const l = brute.trim()
    if (!l || l.startsWith('#')) continue
    const eq = l.indexOf('=')
    if (eq <= 0) continue
    let v = l.slice(eq + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    out[l.slice(0, eq).trim()] = v
  }
  return out
}

/** `--env <fichier>` l'emporte ; sinon `--fabrique` choisit `.env.fabrique.local`, et le défaut est `.env.local`. */
export function fichierEnv(argv: string[]): string {
  const i = argv.indexOf('--env')
  if (i > 0 && argv[i + 1]) return path.resolve(argv[i + 1])
  return path.join(RACINE, argv.includes('--fabrique') ? ENV_FABRIQUE : ENV_APPLICATION)
}

export function configDepuisEnv(env: Record<string, string>): ClientConfig & { schema: string } {
  for (const cle of ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']) {
    if (!env[cle]) throw new Error(`${cle} absent du fichier d'identifiants.`)
  }
  return {
    host: env.DB_HOST,
    port: Number(env.DB_PORT || 5432),
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    schema: env.DB_SCHEMA || 'web',
  }
}
