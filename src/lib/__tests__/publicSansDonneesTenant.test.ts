// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `public/` ne porte aucune donnée ni marque d'un tenant (story `backlog-revue-demo`, AC2, constats
 * B1-U-08 et B1-U-09). Tout fichier de `public/` est servi tel quel, sans middleware de barrière ni
 * handler : `GET /assets/data/*.csv` et `GET /logo_gon.svg` doivent rendre 404 sur toute instance.
 *
 * Le dépôt ne suit non plus aucune extraction de base : `reference-csv/`, qui en portait, est
 * retiré et ne doit pas revenir.
 */
import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const RACINE = path.resolve(__dirname, '../../..')
const PUBLIC = path.join(RACINE, 'public')

function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((nom) => {
    const p = path.join(dir, nom)
    return statSync(p).isDirectory() ? fichiers(p) : [path.relative(PUBLIC, p)]
  })
}

describe('public/ ne sert aucune donnée de tenant', () => {
  it('aucun fichier CSV dans public/', () => {
    expect(fichiers(PUBLIC).filter((f) => /\.csv$/i.test(f))).toEqual([])
  })

  it('le logo d’un tenant n’est plus dans public/', () => {
    expect(existsSync(path.join(PUBLIC, 'logo_gon.svg'))).toBe(false)
  })

  it('aucune extraction de base suivie : reference-csv/ n’existe plus', () => {
    expect(existsSync(path.join(RACINE, 'reference-csv'))).toBe(false)
  })
})
