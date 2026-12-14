// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 14-11 (AC1/AC7) — classement des échecs de CHARGEMENT NATIF `better-sqlite3`.
 *
 * `better-sqlite3` est mocké pour faire throw `new Database()` (simule un décalage ABI
 * `NODE_MODULE_VERSION`, un `dlopen` raté, ou un module absent). On vérifie que
 * `openSqlite`/`buildGpkg`/`buildMaillesGpkg` reclassent ces cas en
 * `GpkgNativeUnavailableError` — et qu'un throw NON-natif n'est PAS reclassé
 * (garde-fou anti sur-capture).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('better-sqlite3', () => ({ default: vi.fn() }))

import Database from 'better-sqlite3'
import {
  openSqlite,
  buildGpkg,
  buildMaillesGpkg,
  GpkgNativeUnavailableError,
  type GpkgTerritoireRow,
  type GpkgEspeceRow,
  type GpkgMailleRow,
  type GpkgTaxonIdentite,
} from '../gpkgBuilder'

const mockDatabase = vi.mocked(Database)

const territoire: GpkgTerritoireRow = {
  code_zone: '80021', nom_zone: 'Abbeville', geom_wkb: Buffer.from([1, 2, 3]),
  nb_obs: 10, nb_especes: 5, an_obs_min: 2000, an_obs_max: 2026,
}
const especes: GpkgEspeceRow[] = []
const mailles: GpkgMailleRow[] = []
const identite: GpkgTaxonIdentite = { cd_ref: '60630', nom_valide: 'Lutra lutra', nom_vern: null }

beforeEach(() => {
  mockDatabase.mockReset()
})

describe('openSqlite / buildGpkg / buildMaillesGpkg — classement natif (Story 14-11)', () => {
  // ⚠️ `function`, jamais une fonction fléchée : `new Database()` appelle l'implémentation
  // simulée comme un CONSTRUCTEUR, et depuis vitest 4 une fléchée y lève « is not a
  // constructor » (guide de migration de vitest 4) : un `TypeError` qui remplaçait l'erreur
  // native simulée ici, et faisait rougir chaque cas (mesuré le 2026-11-26, vitest 5.1.2).
  const nativeCases: Array<[string, () => never]> = [
    ['NODE_MODULE_VERSION (ABI décalé)', function (): never {
      throw new Error(
        "The module '.../better_sqlite3.node' was compiled against a different Node.js " +
        'version using NODE_MODULE_VERSION 147. This version of Node.js requires ' +
        'NODE_MODULE_VERSION 127.'
      )
    }],
    ['ERR_DLOPEN_FAILED', function (): never {
      throw Object.assign(new Error('Error relocating .../better_sqlite3.node'), { code: 'ERR_DLOPEN_FAILED' })
    }],
    ['MODULE_NOT_FOUND', function (): never {
      throw Object.assign(new Error("Cannot find module 'better-sqlite3'"), { code: 'MODULE_NOT_FOUND' })
    }],
  ]

  for (const [label, thrower] of nativeCases) {
    it(`openSqlite reclasse ${label} en GpkgNativeUnavailableError`, async () => {
      mockDatabase.mockImplementation(thrower as never)
      await expect(openSqlite(':memory:')).rejects.toBeInstanceOf(GpkgNativeUnavailableError)
    })

    it(`buildGpkg rejette GpkgNativeUnavailableError sur ${label}`, async () => {
      mockDatabase.mockImplementation(thrower as never)
      await expect(buildGpkg(territoire, especes, '19-07-2026')).rejects.toBeInstanceOf(GpkgNativeUnavailableError)
    })

    it(`buildMaillesGpkg rejette GpkgNativeUnavailableError sur ${label}`, async () => {
      mockDatabase.mockImplementation(thrower as never)
      await expect(buildMaillesGpkg(mailles, identite, '19-07-2026')).rejects.toBeInstanceOf(GpkgNativeUnavailableError)
    })
  }

  it('la cause native d\'origine est portée par GpkgNativeUnavailableError.cause', async () => {
    const original = new Error('NODE_MODULE_VERSION 147')
    mockDatabase.mockImplementation(function () { throw original })
    await expect(openSqlite(':memory:')).rejects.toMatchObject({ cause: original })
  })

  it('un throw NON-natif n\'est PAS reclassé (anti sur-capture) — propagé tel quel', async () => {
    const nonNative = new Error('disk full while opening tmp file')
    mockDatabase.mockImplementation(function () { throw nonNative })
    // `.toBe(nonNative)` prouve l'identité ⇒ ni wrapping ni reclassement natif.
    await expect(openSqlite(':memory:')).rejects.toBe(nonNative)
    await expect(buildGpkg(territoire, especes, '19-07-2026')).rejects.toBe(nonNative)
    await expect(buildMaillesGpkg(mailles, identite, '19-07-2026')).rejects.toBe(nonNative)
  })
})
