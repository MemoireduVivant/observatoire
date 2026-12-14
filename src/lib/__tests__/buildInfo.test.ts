// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-22 (AC1, AC3, D10) : le wrapper serveur branche le noyau sur le disque.
 * Dossier temporaire : ni le `package.json` ni le `.next/` du projet n'entrent dans le test.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getBuildInfo } from '../buildInfo'

const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
const VARIABLES = ['APP_COMMIT_SHA', 'APP_BUILD_DATE', 'NEXT_DIST_DIR'] as const
let racine: string
let sauvegarde: Partial<Record<(typeof VARIABLES)[number], string>>

beforeEach(() => {
  racine = mkdtempSync(join(tmpdir(), 'build-info-lecture-'))
  sauvegarde = {}
  for (const v of VARIABLES) {
    sauvegarde[v] = process.env[v]
    delete process.env[v]
  }
})
afterEach(() => {
  rmSync(racine, { recursive: true, force: true })
  for (const v of VARIABLES) {
    if (sauvegarde[v] === undefined) delete process.env[v]
    else process.env[v] = sauvegarde[v]
  }
})

function buildId(dossier: string, quand: Date) {
  mkdirSync(join(racine, dossier), { recursive: true })
  const f = join(racine, dossier, 'BUILD_ID')
  writeFileSync(f, 'abc')
  utimesSync(f, quand, quand)
}

describe('getBuildInfo : lectures sur disque', () => {
  it('rien sur disque, aucune variable : rien', () => {
    expect(getBuildInfo(racine)).toEqual({ sha: null, version: null, date: null })
  })

  it('archive sans git : SemVer de `package.json` et mtime de `.next/BUILD_ID`', () => {
    writeFileSync(join(racine, 'package.json'), JSON.stringify({ version: '0.1.0' }))
    buildId('.next', new Date('2026-10-02T08:00:00.000Z'))
    expect(getBuildInfo(racine)).toEqual({ sha: null, version: '0.1.0', date: '2026-10-02T08:00:00.000Z' })
  })

  it('le mtime suit `NEXT_DIST_DIR`', () => {
    buildId('.next', new Date('2026-01-01T00:00:00.000Z'))
    buildId('.next-bas', new Date('2026-10-02T08:00:00.000Z'))
    process.env.NEXT_DIST_DIR = '.next-bas'
    expect(getBuildInfo(racine).date).toBe('2026-10-02T08:00:00.000Z')
  })

  it('`build-info.json` écrit par `build:prod` donne le SHA et la date', () => {
    writeFileSync(join(racine, 'build-info.json'), JSON.stringify({ sha: SHA, date: '2026-10-02T10:00:00.000Z' }))
    writeFileSync(join(racine, 'package.json'), JSON.stringify({ version: '0.1.0' }))
    expect(getBuildInfo(racine)).toEqual({ sha: SHA, version: null, date: '2026-10-02T10:00:00.000Z' })
  })

  it('`APP_COMMIT_SHA` et `APP_BUILD_DATE` gagnent sur le fichier', () => {
    writeFileSync(join(racine, 'build-info.json'), JSON.stringify({ sha: '0'.repeat(40), date: '2026-01-01T00:00:00Z' }))
    process.env.APP_COMMIT_SHA = SHA
    process.env.APP_BUILD_DATE = '2026-10-02'
    expect(getBuildInfo(racine)).toEqual({ sha: SHA, version: null, date: '2026-10-02T00:00:00.000Z' })
  })

  it('un `build-info.json` corrompu ne casse rien', () => {
    writeFileSync(join(racine, 'build-info.json'), '{ pas du json')
    writeFileSync(join(racine, 'package.json'), JSON.stringify({ version: '0.1.0' }))
    expect(getBuildInfo(racine).version).toBe('0.1.0')
  })
})
