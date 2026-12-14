// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Connexion aux bases du calcul de sensibilité (story `backlog-sensibilite-0`).
 *
 * Une base se désigne par un fichier d'environnement et un préfixe : `--cible-env .env.local`
 * lit `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`. Un préfixe autre que `DB_` peut
 * être lu sur une ligne commentée (`# OLD_DB_HOST=…`) : c'est la forme sous laquelle `.env.local`
 * conserve une ancienne base. Le préfixe `DB_` ne lit jamais une ligne commentée.
 *
 * ⚠️ N'utilise pas `scripts/db.sh` (plante sur un mot de passe à caractères spéciaux).
 */
import { readFileSync } from 'node:fs'
import { Client } from 'pg'

export interface Base {
  host: string
  port: number
  database: string
  user: string
  password: string
}

export function lireBase(fichier: string, prefixe = 'DB_'): Base {
  const valeurs: Record<string, string> = {}
  const commentaireAccepte = prefixe !== 'DB_'
  for (const brute of readFileSync(fichier, 'utf8').split('\n')) {
    let ligne = brute.trim()
    if (ligne.startsWith('#')) {
      if (!commentaireAccepte) continue
      ligne = ligne.replace(/^#\s*/, '')
    }
    if (!ligne.startsWith(prefixe)) continue
    const eq = ligne.indexOf('=')
    if (eq <= 0) continue
    let v = ligne.slice(eq + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    valeurs[ligne.slice(prefixe.length, eq).trim()] = v
  }
  const manquantes = ['HOST', 'PORT', 'NAME', 'USER', 'PASSWORD'].filter((k) => !valeurs[k])
  if (manquantes.length) throw new Error(`${fichier} : ${manquantes.map((k) => prefixe + k).join(', ')} absent(s).`)
  return {
    host: valeurs.HOST,
    port: Number(valeurs.PORT),
    database: valeurs.NAME,
    user: valeurs.USER,
    password: valeurs.PASSWORD,
  }
}

/** Connexion avec `jit = off` (bitcode PostGIS cassé sur la base de démo) et sans délai de requête. */
export async function connecter(base: Base): Promise<Client> {
  const client = new Client({ ...base, connectionTimeoutMillis: 20000 })
  await client.connect()
  await client.query('SET jit = off')
  await client.query('SET statement_timeout = 0')
  return client
}

export function argument(nom: string, defaut?: string): string | undefined {
  const i = process.argv.indexOf(nom)
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : defaut
}
