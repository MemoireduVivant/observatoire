// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-22 (AC4) : `scripts/write-build-info.mjs`, appelé en tête de `build:prod`.
 *
 * ⛔ Le build ne casse JAMAIS à cause de lui : sans `.git` (archive, contexte de build sans
 * dépôt), sans binaire `git`, ou avec une sortie inattendue, il n'écrit rien et sort en 0.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { ecrireBuildInfo } from '../write-build-info.mjs'

const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
const MAINTENANT = new Date('2026-10-02T10:00:00.000Z')

let racine: string
let lignes: string[]
const journal = (l: string) => { lignes.push(l) }

beforeEach(() => {
  racine = mkdtempSync(join(tmpdir(), 'build-info-'))
  lignes = []
})
afterEach(() => rmSync(racine, { recursive: true, force: true }))

const fichier = () => join(racine, 'build-info.json')

describe('AC4 : écriture de `build-info.json`', () => {
  it('`.git` présent : écrit le SHA complet et la date ISO à la racine', () => {
    const code = ecrireBuildInfo({ racine, executerGit: () => `${SHA}\n`, maintenant: () => MAINTENANT, journal })
    expect(code).toBe(0)
    expect(JSON.parse(readFileSync(fichier(), 'utf8'))).toEqual({ sha: SHA, date: '2026-10-02T10:00:00.000Z' })
    expect(lignes.length).toBeLessThanOrEqual(1)
  })

  it('`.git` absent (git sort en erreur) : n’écrit rien, code 0, une ligne d’information au plus', () => {
    const code = ecrireBuildInfo({
      racine,
      executerGit: () => { throw Object.assign(new Error('fatal: not a git repository'), { status: 128 }) },
      maintenant: () => MAINTENANT,
      journal,
    })
    expect(code).toBe(0)
    expect(existsSync(fichier())).toBe(false)
    expect(lignes.length).toBeLessThanOrEqual(1)
  })

  it('binaire `git` absent (ENOENT) : n’écrit rien, code 0', () => {
    const code = ecrireBuildInfo({
      racine,
      executerGit: () => { throw Object.assign(new Error('spawn git ENOENT'), { code: 'ENOENT' }) },
      maintenant: () => MAINTENANT,
      journal,
    })
    expect(code).toBe(0)
    expect(existsSync(fichier())).toBe(false)
    expect(lignes.length).toBeLessThanOrEqual(1)
  })

  it('sortie de git inattendue : n’écrit rien, code 0', () => {
    expect(ecrireBuildInfo({ racine, executerGit: () => 'pas un sha', maintenant: () => MAINTENANT, journal })).toBe(0)
    expect(existsSync(fichier())).toBe(false)
  })

  it('un `build-info.json` d’un build précédent est retiré quand git échoue : un SHA périmé serait un mensonge', () => {
    writeFileSync(fichier(), JSON.stringify({ sha: SHA, date: '2026-01-01T00:00:00.000Z' }))
    ecrireBuildInfo({ racine, executerGit: () => { throw new Error('x') }, maintenant: () => MAINTENANT, journal })
    expect(existsSync(fichier())).toBe(false)
  })

  it('une écriture impossible ne casse pas le build', () => {
    const code = ecrireBuildInfo({
      racine: join(racine, 'dossier', 'inexistant'),
      executerGit: () => SHA,
      maintenant: () => MAINTENANT,
      journal,
    })
    expect(code).toBe(0)
  })
})

describe('AC4 : le script lancé pour de vrai', () => {
  const script = resolve(__dirname, '..', 'write-build-info.mjs')

  it('hors dépôt git, sort en 0 sans rien écrire', () => {
    // `GIT_CEILING_DIRECTORIES` empêche git de remonter jusqu'au dépôt du projet.
    execFileSync(process.execPath, [script], {
      cwd: racine,
      env: { ...process.env, GIT_CEILING_DIRECTORIES: tmpdir(), GIT_DIR: join(racine, '.git-absent') },
      stdio: 'pipe',
    })
    expect(existsSync(fichier())).toBe(false)
  })

  it('`npm run build` n’est pas modifié, `build:prod` appelle le script avant la purge des logs et le build', () => {
    const pkg = JSON.parse(readFileSync(resolve(__dirname, '..', '..', 'package.json'), 'utf8'))
    expect(pkg.scripts.build).toBe('next build')
    // Les gardes de `backlog-next-middleware-corps-lourd` (patch-package, test du middleware) passent
    // devant : ce qui compte est que le SHA soit écrit avant la purge des logs et le build.
    const etapes: string[] = pkg.scripts['build:prod'].split(' && ')
    const ecriture = etapes.indexOf('node scripts/write-build-info.mjs')
    expect(ecriture).toBeGreaterThanOrEqual(0)
    expect(ecriture).toBeLessThan(etapes.indexOf('node scripts/remove-debug-logs.js'))
    expect(ecriture).toBeLessThan(etapes.indexOf('next build'))
  })

  it('`build-info.json` est ignoré par git', () => {
    const gitignore = readFileSync(resolve(__dirname, '..', '..', '.gitignore'), 'utf8')
    expect(gitignore.split('\n').map((l) => l.trim())).toContain('/build-info.json')
  })
})
